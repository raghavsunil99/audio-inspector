/**
 * LG webOS adapter: SSDP discovery + SSAP over secure WebSocket (port 3001).
 *
 * Pairing uses an unsigned manifest with pairingType PROMPT. The signed manifest that
 * open-source libraries share is rejected by current C4 firmware
 * ("403 Pairing rejected: blacklisted certificate detected").
 * State is read through queries and subscriptions. Control commands (launch app, switch
 * input, remote buttons, power, screen) are sent only when the user presses a control.
 */
import type { DynamicRange, LgAction, LgApp, LgDevice, LgInput } from './types'
import { now, sleep, withTimeout, type Transport, type WsConn } from './transport'

const PERMISSIONS = [
  'READ_APP_STATUS', 'READ_RUNNING_APPS', 'READ_POWER_STATE', 'READ_INPUT_DEVICE_LIST',
  'READ_CURRENT_CHANNEL', 'READ_NETWORK_STATE', 'READ_TV_CURRENT_TIME',
  'READ_INSTALLED_APPS', 'READ_SETTINGS', 'CONTROL_AUDIO', 'CONTROL_POWER',
  // controls
  'LAUNCH', 'CLOSE', 'CONTROL_INPUT_TV', 'CONTROL_INPUT_MEDIA_PLAYBACK', 'CONTROL_INPUT_JOYSTICK',
  'CONTROL_MOUSE_AND_KEYBOARD', 'CONTROL_INPUT_TEXT', 'CONTROL_TV_SCREEN', 'CONTROL_DISPLAY',
]

export const PICTURE_KEYS = ['pictureMode', 'backlight', 'brightness', 'contrast', 'color', 'sharpness', 'peakBrightness', 'energySaving']

export const LG_ACTIONS: LgAction[] = ['launch', 'input', 'button', 'powerOff', 'powerOn', 'screenOff', 'screenOn', 'openPicture', 'closeSettings']
export const LG_BUTTONS = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'BACK', 'HOME', 'PLAY', 'PAUSE', 'STOP', 'REWIND', 'FASTFORWARD', 'INFO']

export const APP_NAMES: Record<string, string> = {
  netflix: 'Netflix',
  amazon: 'Prime Video',
  'com.apple.appletv': 'Apple TV',
  'youtube.leanback.v4': 'YouTube',
  hotstar: 'JioHotstar',
  'in.startv.hotstar': 'JioHotstar',
  'com.disney.disneyplus-prod': 'Disney+',
  'spotify-beehive': 'Spotify',
  'com.webos.app.discovery': 'LG Home',
  'com.webos.app.home': 'LG Home',
  'com.webos.app.livetv': 'Live TV',
  'com.webos.app.hdmi1': 'HDMI 1',
  'com.webos.app.hdmi2': 'HDMI 2',
  'com.webos.app.hdmi3': 'HDMI 3',
  'com.webos.app.hdmi4': 'HDMI 4',
}

const SOUND_OUTPUTS: Record<string, string> = {
  external_arc: 'HDMI (e)ARC',
  tv_speaker: 'TV speakers',
  external_optical: 'Optical',
  bt_soundbar: 'Bluetooth',
  headphone: 'Headphones',
  tv_external_speaker: 'TV + external',
}

/**
 * LG keeps separate picture-mode sets per signal type: SDR ("cinema", "filmMaker"…),
 * HDR10/HLG ("hdrCinema", "hdrFilmMaker"…) and Dolby Vision ("dolbyHdrCinema"…).
 * "hdrEffect" is an SDR mode despite its name. This is an inference from the TV's
 * own state, not a reading of the video signal.
 */
export function dynamicRangeFromPictureMode(mode: string | null): DynamicRange | null {
  if (!mode) return null
  if (/^dolby/i.test(mode)) return 'Dolby Vision'
  if (/^hdr/i.test(mode) && mode !== 'hdrEffect') return 'HDR'
  return 'SDR'
}

export async function discover(t: Transport): Promise<{ ip: string; server: string | null }[]> {
  const replies = await t.ssdp('urn:lge-com:service:webos-second-screen:1', 3000)
  const seen = new Map<string, { ip: string; server: string | null }>()
  for (const r of replies) if (!seen.has(r.ip)) seen.set(r.ip, { ip: r.ip, server: r.headers.server ?? null })
  return [...seen.values()]
}

type Handler = (payload: Record<string, unknown>) => void

export class SsapClient {
  private ws: WsConn | null = null
  private seq = 0
  private pending = new Map<string, { resolve: (p: Record<string, unknown>) => void; reject: (e: Error) => void }>()
  private subs = new Map<string, Handler>()
  private registered: ((key: string) => void) | null = null
  private regFail: ((e: Error) => void) | null = null
  connected = false
  onClose: (reason: string) => void = () => {}

  private t: Transport
  private host: string
  clientKey: string | null

  constructor(t: Transport, host: string, clientKey: string | null) {
    this.t = t
    this.host = host
    this.clientKey = clientKey
  }

  async connect(pairTimeoutMs: number): Promise<string> {
    this.ws = await this.t.websocket(`wss://${this.host}:3001`, 5000)
    this.ws.onMessage((text) => this.handle(text))
    this.ws.onClose((reason) => {
      this.connected = false
      for (const p of this.pending.values()) p.reject(new Error('connection closed'))
      this.pending.clear()
      this.regFail?.(new Error(`connection closed: ${reason}`))
      this.onClose(reason)
    })
    const payload: Record<string, unknown> = {
      forcePairing: false,
      pairingType: 'PROMPT',
      manifest: {
        manifestVersion: 1,
        appVersion: '1.0',
        appId: 'com.local.audioinspector',
        vendorId: 'local',
        localizedAppNames: { '': 'Audio Inspector' },
        permissions: PERMISSIONS,
      },
    }
    if (this.clientKey) payload['client-key'] = this.clientKey
    const done = new Promise<string>((resolve, reject) => { this.registered = resolve; this.regFail = reject })
    this.ws.send(JSON.stringify({ type: 'register', id: 'register_0', payload }))
    try {
      const key = await withTimeout(done, pairTimeoutMs, 'Pairing (accept the prompt on the TV)')
      this.clientKey = key
      this.connected = true
      return key
    } catch (e) {
      this.close()
      throw e
    } finally {
      this.registered = this.regFail = null
    }
  }

  private handle(text: string) {
    let msg: { type?: string; id?: string; payload?: Record<string, unknown>; error?: string }
    try { msg = JSON.parse(text) } catch { return }
    const { type, id = '', payload = {} } = msg
    if (id === 'register_0') {
      if (type === 'registered') this.registered?.(String(payload['client-key']))
      else if (type === 'error') this.regFail?.(new Error(msg.error ?? 'registration error'))
      return
    }
    const sub = this.subs.get(id)
    if (sub && type === 'response') sub(payload)
    const p = this.pending.get(id)
    if (p) {
      this.pending.delete(id)
      if (type === 'error') p.reject(new Error(msg.error ?? 'request error'))
      else p.resolve(payload)
    }
  }

  request(uri: string, payload?: Record<string, unknown>, timeoutMs = 5000): Promise<Record<string, unknown>> {
    if (!this.ws || !this.connected) return Promise.reject(new Error('not connected'))
    const id = `req_${++this.seq}`
    const p = new Promise<Record<string, unknown>>((resolve, reject) => this.pending.set(id, { resolve, reject }))
    this.ws.send(JSON.stringify({ type: 'request', id, uri, ...(payload ? { payload } : {}) }))
    return withTimeout(p, timeoutMs, uri)
  }

  subscribe(uri: string, cb: Handler, payload?: Record<string, unknown>) {
    if (!this.ws || !this.connected) throw new Error('not connected')
    const id = `sub_${++this.seq}`
    this.subs.set(id, cb)
    this.ws.send(JSON.stringify({ type: 'subscribe', id, uri, ...(payload ? { payload } : {}) }))
  }

  close() {
    this.connected = false
    this.subs.clear()
    try { this.ws?.close() } catch { /* already closed */ }
    this.ws = null
  }
}

export class LgMonitor {
  ip: string | null = null
  clientKey: string | null = null
  enabled = true
  state: Partial<LgDevice> = { status: 'idle', paired: false, apps: [], inputs: [], canPowerOn: false }
  macs: string[] = []
  onMacs: (macs: string[]) => void = () => {}
  private pointer: WsConn | null = null

  private client: SsapClient | null = null
  private generation = 0

  private t: Transport
  private onUpdate: (s: Partial<LgDevice>) => void
  private onKey: (ip: string, key: string | null) => void

  constructor(t: Transport, onUpdate: (s: Partial<LgDevice>) => void, onKey: (ip: string, key: string | null) => void) {
    this.t = t
    this.onUpdate = onUpdate
    this.onKey = onKey
  }

  configure(ip: string | null, key: string | null, enabled: boolean, macs: string[] = this.macs) {
    this.ip = ip
    this.clientKey = key
    this.enabled = enabled
    this.macs = macs
    this.state = { ...this.state, paired: !!key, canPowerOn: macs.length > 0 }
  }

  private set(patch: Partial<LgDevice>, touch = false) {
    this.state = { ...this.state, ...patch, ...(touch ? { lastSeen: now() } : {}) }
    this.onUpdate(this.state)
  }

  start() {
    const gen = ++this.generation
    if (this.enabled) void this.loop(gen)
    else this.set({ status: 'idle', error: 'Disabled in settings' })
  }

  restart() {
    this.dropPointer()
    this.client?.close()
    this.client = null
    this.set({ status: 'idle', error: null })
    this.start()
  }

  async pair(ip: string): Promise<void> {
    this.generation++ // stop the running loop
    this.client?.close()
    this.set({ status: 'pairing', ip, error: null })
    const c = new SsapClient(this.t, ip, null)
    try {
      const key = await c.connect(90000)
      this.ip = ip
      this.clientKey = key
      this.onKey(ip, key)
      this.state.paired = true
    } catch (e) {
      this.set({ status: 'error', error: `Pairing failed: ${(e as Error).message}` })
      if (this.clientKey) this.start() // keep using the previous pairing
      throw e
    } finally {
      c.close()
    }
    this.restart()
  }

  private dropPointer() {
    try { this.pointer?.close() } catch { /* already closed */ }
    this.pointer = null
  }

  /** Remote-control key press, over the TV's input socket (opened on first use). */
  private async button(c: SsapClient, name: string) {
    if (!this.pointer) {
      const r = await c.request('ssap://com.webos.service.networkinput/getPointerInputSocket')
      if (typeof r.socketPath !== 'string') throw new Error('TV did not open a remote-control socket')
      const p = await this.t.websocket(r.socketPath, 5000)
      p.onClose(() => { if (this.pointer === p) this.pointer = null })
      this.pointer = p
    }
    this.pointer.send(`type:button\nname:${name}\n\n`)
  }

  /** User-initiated TV command. Ids are checked against what the TV itself listed. */
  async control(action: LgAction, id?: string): Promise<void> {
    if (action === 'powerOn') {
      if (!this.macs.length) throw new Error('The TV’s network address isn’t known yet. Connect once while the TV is on.')
      const targets = ['255.255.255.255']
      if (this.ip) targets.push(this.ip.replace(/\.\d+$/, '.255'))
      for (const mac of this.macs) {
        const hex = 'ff'.repeat(6) + mac.replace(/[^0-9a-f]/gi, '').toLowerCase().repeat(16)
        await this.t.udpBroadcast(hex, 9, targets)
      }
      return
    }
    const c = this.client
    if (!c || !c.connected) throw new Error('The TV is not connected')
    try {
      switch (action) {
        case 'launch':
          if (!this.state.apps?.some((a) => a.id === id)) throw new Error('Unknown app')
          await c.request('ssap://system.launcher/launch', { id })
          break
        case 'input':
          if (!this.state.inputs?.some((i) => i.id === id)) throw new Error('Unknown input')
          await c.request('ssap://tv/switchInput', { inputId: id })
          break
        case 'button':
          if (!id || !LG_BUTTONS.includes(id)) throw new Error('Unknown button')
          await this.button(c, id)
          break
        case 'powerOff': await c.request('ssap://system/turnOff'); break
        // The TV's own Settings app, opened at its Picture page (brightness, picture mode…).
        // Supported launch command; changes are then made in the TV's menu with the remote keys.
        case 'openPicture': await c.request('ssap://system.launcher/launch', { id: 'com.palm.app.settings', params: { target: 'picture' } }); break
        case 'closeSettings': await c.request('ssap://system.launcher/close', { id: 'com.palm.app.settings' }); break
        case 'screenOff': await c.request('ssap://com.webos.service.tvpower/power/turnOffScreen', { standbyMode: 'active' }); break
        case 'screenOn': await c.request('ssap://com.webos.service.tvpower/power/turnOnScreen', { standbyMode: 'active' }); break
        default: throw new Error(`Unknown action: ${String(action)}`)
      }
    } catch (e) {
      if (/401|insufficient|denied/i.test((e as Error).message)) {
        throw new Error('The TV refused this command. Re-pair in Settings to allow controls.')
      }
      throw e
    }
  }

  /** Screenshot of what the TV is showing (960×540 JPEG, base64). Supported SSAP command. */
  async capture(): Promise<string> {
    const c = this.client
    if (!c || !c.connected) throw new Error('The TV is not connected')
    const r = await c.request('ssap://tv/executeOneShot', {}, 10000)
    const uri = r.imageUri
    if (typeof uri !== 'string' || !uri.startsWith(`https://${this.ip}:3001/`)) throw new Error('The TV did not return a screenshot')
    const img = await this.t.binary(uri, 10000)
    if (img.status !== 200 || !img.base64.startsWith('/9j/')) throw new Error('Screenshot unavailable')
    return img.base64
  }

  /** Apps, inputs and network address: read once per connection. */
  private async loadCatalog(c: SsapClient) {
    const [lp, ext, net] = await Promise.all([
      c.request('ssap://com.webos.applicationManager/listLaunchPoints').catch(() => null),
      c.request('ssap://tv/getExternalInputList').catch(() => null),
      c.request('ssap://com.webos.service.connectionmanager/getinfo').catch(() => null),
    ])
    const patch: Partial<LgDevice> = {}
    if (lp && Array.isArray(lp.launchPoints)) {
      patch.apps = (lp.launchPoints as Record<string, unknown>[])
        .filter((a) => typeof a.id === 'string' && a.hidden !== true)
        .map((a): LgApp => ({
          id: a.id as string,
          title: typeof a.title === 'string' && a.title ? a.title : APP_NAMES[a.id as string] ?? (a.id as string),
          icon: (typeof a.largeIcon === 'string' && a.largeIcon.startsWith('https://') && a.largeIcon)
            || (typeof a.icon === 'string' && a.icon.startsWith('https://') && a.icon) || null,
        }))
    }
    if (ext && Array.isArray(ext.devices)) {
      patch.inputs = (ext.devices as Record<string, unknown>[])
        .filter((d) => typeof d.id === 'string')
        .map((d): LgInput => ({
          id: d.id as string,
          label: typeof d.label === 'string' && d.label ? d.label : (d.id as string),
          appId: typeof d.appId === 'string' ? d.appId : null,
          connected: d.connected === true,
        }))
    }
    if (net) {
      const macs = ['wifiInfo', 'wiredInfo']
        .map((k) => (net[k] as Record<string, unknown> | undefined)?.macAddress)
        .filter((m): m is string => typeof m === 'string' && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(m))
      if (macs.length) {
        this.macs = macs
        this.onMacs(macs)
        patch.canPowerOn = true
      }
    }
    if (this.state.appId && patch.apps) {
      const hit = patch.apps.find((a) => a.id === this.state.appId)
      if (hit && !APP_NAMES[hit.id]) patch.appName = hit.title
    }
    this.set(patch)
  }

  private sound(so: unknown) {
    if (typeof so === 'string' && so) this.set({ soundOutput: so, soundOutputLabel: SOUND_OUTPUTS[so] ?? so }, true)
  }

  private async loop(gen: number) {
    let backoff = 3000
    let fails = 0
    while (gen === this.generation) {
      try {
        if (!this.clientKey) {
          this.set({ status: 'unpaired', error: null })
          return
        }
        if (!this.ip) {
          const tvs = await discover(this.t)
          if (!tvs.length) {
            this.set({ status: 'not-found', error: 'No LG webOS TV found' })
            await sleep(Math.min(backoff, 60000))
            backoff *= 2
            continue
          }
          this.ip = tvs[0].ip
        }
        this.set({ status: 'connecting', ip: this.ip })
        const c = new SsapClient(this.t, this.ip, this.clientKey)
        this.client = c
        const closed = new Promise<void>((resolve) => { c.onClose = () => resolve() })
        await c.connect(10000)
        if (gen !== this.generation) { c.close(); return }
        const info = await c.request('ssap://system/getSystemInfo')
        this.set({ model: (info.modelName as string) ?? null, status: 'connected', error: null }, true)

        c.subscribe('ssap://audio/getSoundOutput', (p) => this.sound(p.soundOutput))
        c.subscribe('ssap://audio/getVolume', (p) => {
          const vs = (p.volumeStatus ?? p) as Record<string, unknown>
          if ('volume' in vs) this.set({ volume: vs.volume as number, muted: (vs.muteStatus as boolean) ?? null }, true)
          this.sound(vs.soundOutput)
        })
        c.subscribe('ssap://com.webos.applicationManager/getForegroundAppInfo', (p) => {
          if (typeof p.appId === 'string') {
            const title = this.state.apps?.find((a) => a.id === p.appId)?.title
            this.set({ appId: p.appId || null, appName: APP_NAMES[p.appId] ?? title ?? (p.appId || null) }, true)
          }
        })
        c.subscribe('ssap://com.webos.service.tvpower/power/getPowerState', (p) => {
          if (typeof p.state === 'string') this.set({ power: p.state }, true)
        })
        c.subscribe('ssap://com.webos.media/getForegroundAppInfo', (p) => {
          const list = p.foregroundAppInfo
          if (!Array.isArray(list)) return
          const cur = (list as Record<string, unknown>[]).find((m) => m.appId === this.state.appId) ?? list[0]
          this.set({
            playState: cur && typeof cur.playState === 'string' ? cur.playState : null,
            mediaId: cur && typeof cur.mediaId === 'string' ? cur.mediaId : null,
          }, true)
        })
        c.subscribe('ssap://settings/getSystemSettings', (p) => {
          const s = p.settings as Record<string, unknown> | undefined
          if (!s) return
          const picture: Record<string, string> = { ...(this.state.picture ?? {}) }
          for (const [k, v] of Object.entries(s)) if (typeof v === 'string' || typeof v === 'number') picture[k] = String(v)
          this.set({ picture, ...(typeof s.pictureMode === 'string' ? { pictureMode: s.pictureMode } : {}) }, true)
        }, { category: 'picture', keys: PICTURE_KEYS })

        const tune = (p: Record<string, unknown>) => {
          const s = p.settings as Record<string, unknown> | undefined
          if (!s) return
          const next: Record<string, string> = { ...(this.state.tune ?? {}) }
          for (const [k, v] of Object.entries(s)) if (typeof v === 'string') next[k] = v
          this.set({ tune: next }, true)
        }
        c.subscribe('ssap://settings/getSystemSettings', tune, { category: 'option', keys: ['quickStartMode', 'livePlus'] })
        c.subscribe('ssap://settings/getSystemSettings', tune, { category: 'general', keys: ['homeAutoLaunch', 'homePromotion'] })

        void this.loadCatalog(c).catch(() => {})

        backoff = 3000
        fails = 0
        if (c.connected) await closed
        throw new Error('connection closed')
      } catch (e) {
        if (gen !== this.generation) return
        this.dropPointer()
        this.client?.close()
        this.client = null
        // TV off / standby closes the socket: a normal state
        this.set({ status: 'disconnected', error: (e as Error).message, power: null, playState: null, mediaId: null })
        fails++
        if (fails % 3 === 0) {
          // DHCP may have moved the TV. Standby TVs don't answer SSDP, so only switch
          // when a TV answers at a different address.
          const tvs = await discover(this.t).catch(() => [])
          if (tvs.length && tvs.every((tv) => tv.ip !== this.ip)) {
            this.ip = tvs[0].ip
            this.onKey(this.ip, this.clientKey)
          }
        }
        await sleep(Math.min(backoff, 30000))
        backoff = Math.min(backoff * 2, 30000)
      }
    }
  }
}
