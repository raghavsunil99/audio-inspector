/**
 * Sonos adapter: SSDP discovery, UPnP SOAP on port 1400.
 *  - DeviceProperties.GetZoneInfo      -> HTAudioIn (current TV input format)
 *  - ZoneGroupTopology.GetZoneGroupState -> home theatre speakers (sub, surrounds)
 *  - RenderingControl.GetEQ             -> night sound, speech enhancement, sub/surround on
 *  - RenderingControl Set*              -> sound controls, sent only when the user changes one
 */
import type { SonosControlKey, SonosDevice, Speaker, SpeakerRole } from './types'
import { now, sleep, type Transport } from './transport'

export const SONOS_CONTROL_KEYS: SonosControlKey[] = [
  'volume', 'muted', 'bass', 'treble', 'loudness', 'nightMode', 'speechEnhancement',
  'subEnabled', 'subGain', 'surroundEnabled', 'surroundLevel', 'heightLevel',
]

const HT_MODELS = /\b(Arc|Beam|Ray|Playbar|Playbase|Amp)\b/i

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  return m ? m[1] : null
}

function unescapeXml(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of s.matchAll(/(\w+)="([^"]*)"/g)) out[m[1]] = m[2]
  return out
}

const ipOf = (url: string | undefined | null) => (url ? url.match(/\/\/([\d.]+)/)?.[1] ?? null : null)

export interface Description {
  ip: string
  uuid: string | null
  model: string | null
  room: string | null
  software: string | null
}

export async function describe(t: Transport, ip: string): Promise<Description> {
  const r = await t.http({ url: `http://${ip}:1400/xml/device_description.xml`, timeoutMs: 4000 })
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
  return {
    ip,
    uuid: tag(r.body, 'UDN')?.replace('uuid:', '') ?? null,
    model: tag(r.body, 'modelName'),
    room: tag(r.body, 'roomName'),
    software: tag(r.body, 'displayVersion') ?? tag(r.body, 'softwareVersion'),
  }
}

async function soap(t: Transport, ip: string, path: string, service: string, action: string, args: Record<string, string | number> = {}): Promise<string> {
  const argXml = Object.entries(args).map(([k, v]) => `<${k}>${v}</${k}>`).join('')
  const body = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${service}">${argXml}</u:${action}></s:Body></s:Envelope>`
  const r = await t.http({
    url: `http://${ip}:1400${path}`,
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${service}#${action}"` },
    body,
    timeoutMs: 4000,
  })
  if (r.status !== 200) throw new Error(`${action}: HTTP ${r.status}`)
  return r.body
}

export async function discover(t: Transport): Promise<{ ip: string; name: string; model: string; soundbar: boolean }[]> {
  const replies = await t.ssdp('urn:schemas-upnp-org:device:ZonePlayer:1', 3000)
  const ips = [...new Set(replies.map((r) => ipOf(r.headers.location) ?? r.ip))]
  const found = await Promise.all(ips.map((ip) => describe(t, ip).catch(() => null)))
  return found
    .filter((d): d is Description => !!d)
    .map((d) => ({ ip: d.ip, name: d.room ?? d.ip, model: d.model ?? 'Sonos', soundbar: HT_MODELS.test(d.model ?? '') }))
    .sort((a, b) => Number(b.soundbar) - Number(a.soundbar) || a.name.localeCompare(b.name))
}

function roleOf(codes: string[]): [SpeakerRole, string] {
  if (codes.includes('LF') || codes.includes('RF')) return ['soundbar', 'Front (soundbar)']
  if (codes.includes('SW')) return ['sub', 'Subwoofer']
  if (codes.includes('LR')) return ['surround-left', 'Left surround']
  if (codes.includes('RR')) return ['surround-right', 'Right surround']
  return ['other', codes.join(', ') || 'Unknown']
}

const ROLE_ORDER: SpeakerRole[] = ['soundbar', 'sub', 'surround-left', 'surround-right', 'other']

export class SonosMonitor {
  manualIp: string | null = null
  interval = 1.5
  state: Partial<SonosDevice> = { status: 'searching', system: [], sound: {}, extras: {}, error: null }

  private dev: Description | null = null
  private fails = 0
  private extrasAt = 0
  private running = false
  private generation = 0
  private models = new Map<string, string | null>()

  private t: Transport
  private onUpdate: (s: Partial<SonosDevice>) => void

  constructor(t: Transport, onUpdate: (s: Partial<SonosDevice>) => void) {
    this.t = t
    this.onUpdate = onUpdate
  }

  start() {
    if (this.running) return
    this.running = true
    void this.loop(this.generation)
  }

  restart(manualIp: string | null) {
    this.manualIp = manualIp
    this.dev = null
    this.generation++
    this.running = false
    this.state = { ...this.state, status: 'searching', error: null }
    this.onUpdate(this.state)
    this.start()
  }

  private async locate(): Promise<boolean> {
    if (this.manualIp) {
      this.dev = await describe(this.t, this.manualIp)
      return true
    }
    const bar = (await discover(this.t)).find((d) => d.soundbar)
    if (!bar) return false
    this.dev = await describe(this.t, bar.ip)
    return true
  }

  private rc(action: string, args: Record<string, string | number> = {}) {
    return soap(this.t, this.dev!.ip, '/MediaRenderer/RenderingControl/Control',
      'urn:schemas-upnp-org:service:RenderingControl:1', action, { InstanceID: 0, ...args })
  }

  /** Numeric read; null when this model doesn't support or report it. */
  private async num(action: string, args: Record<string, string | number>, field: string): Promise<number | null> {
    try {
      const v = tag(await this.rc(action, args), field)
      const n = v === null ? NaN : Number(v)
      return Number.isNaN(n) ? null : n
    } catch {
      return null
    }
  }

  private eqNum(type: string) {
    return this.num('GetEQ', { EQType: type }, 'CurrentValue')
  }

  private async eq(type: string): Promise<boolean | null> {
    const v = await this.eqNum(type)
    return v === null ? null : v !== 0
  }

  /**
   * Change one sound setting. Only ever called from a user action in the UI.
   * Values are clamped to the ranges Sonos accepts.
   */
  async control(key: SonosControlKey, value: number | boolean): Promise<void> {
    if (!this.dev || this.state.status !== 'connected') throw new Error('Sonos is not connected')
    const int = (lo: number, hi: number) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${key} needs a number`)
      return Math.max(lo, Math.min(hi, Math.round(value)))
    }
    const bit = () => {
      if (typeof value !== 'boolean') throw new Error(`${key} needs true or false`)
      return value ? 1 : 0
    }
    const setEq = (type: string, v: number) => this.rc('SetEQ', { EQType: type, DesiredValue: v })
    let n: number
    switch (key) {
      case 'volume': n = int(0, 100); await this.rc('SetVolume', { Channel: 'Master', DesiredVolume: n }); break
      case 'muted': n = bit(); await this.rc('SetMute', { Channel: 'Master', DesiredMute: n }); break
      case 'bass': n = int(-10, 10); await this.rc('SetBass', { DesiredBass: n }); break
      case 'treble': n = int(-10, 10); await this.rc('SetTreble', { DesiredTreble: n }); break
      case 'loudness': n = bit(); await this.rc('SetLoudness', { Channel: 'Master', DesiredLoudness: n }); break
      case 'nightMode': n = bit(); await setEq('NightMode', n); break
      case 'speechEnhancement': n = bit(); await setEq('DialogLevel', n); break
      case 'subEnabled': n = bit(); await setEq('SubEnable', n); break
      case 'subGain': n = int(-15, 15); await setEq('SubGain', n); break
      case 'surroundEnabled': n = bit(); await setEq('SurroundEnable', n); break
      case 'surroundLevel': n = int(-15, 15); await setEq('SurroundLevel', n); break
      case 'heightLevel': n = int(-10, 10); await setEq('HeightChannelLevel', n); break
      default: throw new Error(`Unknown control: ${String(key)}`)
    }
    // Show the accepted value at once; the next poll confirms it from the device.
    const isExtra = key === 'nightMode' || key === 'speechEnhancement' || key === 'subEnabled' || key === 'surroundEnabled'
    const applied = typeof value === 'boolean' ? n === 1 : n
    this.state = isExtra
      ? { ...this.state, extras: { ...this.state.extras, [key]: applied } }
      : { ...this.state, sound: { ...this.state.sound, [key]: applied } }
    this.extrasAt = 0
    this.onUpdate(this.state)
  }

  private async topology(): Promise<Speaker[]> {
    const x = await soap(this.t, this.dev!.ip, '/ZoneGroupTopology/Control',
      'urn:schemas-upnp-org:service:ZoneGroupTopology:1', 'GetZoneGroupState')
    const state = unescapeXml(tag(x, 'ZoneGroupState') ?? '')
    const me = this.dev!.uuid
    let map = ''
    const locations = new Map<string, string | null>()
    for (const m of state.matchAll(/<(ZoneGroupMember|Satellite) ([^>]*)/g)) {
      const a = attrs(m[2])
      locations.set(a.UUID, ipOf(a.Location))
      if (m[1] === 'ZoneGroupMember' && a.UUID === me && a.HTSatChanMapSet) map = a.HTSatChanMapSet
    }
    if (!map) {
      return [{ uuid: me ?? '', ip: this.dev!.ip, model: this.dev!.model, role: 'soundbar', roleLabel: 'Front (soundbar)', channels: [] }]
    }
    const speakers: Speaker[] = []
    for (const part of map.split(';')) {
      const [uuid, codes = ''] = part.split(':')
      const channels = codes.split(',').filter(Boolean)
      const ip = uuid === me ? this.dev!.ip : locations.get(uuid) ?? null
      if (!this.models.has(uuid) && ip) {
        this.models.set(uuid, uuid === me ? this.dev!.model : await describe(this.t, ip).then((d) => d.model).catch(() => null))
      }
      const [role, roleLabel] = roleOf(channels)
      speakers.push({ uuid, ip, model: this.models.get(uuid) ?? null, role, roleLabel, channels })
    }
    return speakers.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
  }

  private async read(withExtras: boolean) {
    const zi = await soap(this.t, this.dev!.ip, '/DeviceProperties/Control',
      'urn:schemas-upnp-org:service:DeviceProperties:1', 'GetZoneInfo')
    const code = Number(tag(zi, 'HTAudioIn') ?? NaN)
    const patch: Partial<SonosDevice> = {
      htAudioIn: Number.isNaN(code) ? null : code,
      software: tag(zi, 'DisplaySoftwareVersion') ?? tag(zi, 'SoftwareVersion'),
    }
    // Volume and mute change often (TV remote), so they are read on every poll.
    const [volume, mute] = await Promise.all([
      this.num('GetVolume', { Channel: 'Master' }, 'CurrentVolume'),
      this.num('GetMute', { Channel: 'Master' }, 'CurrentMute'),
    ])
    patch.sound = { ...this.state.sound, volume, muted: mute === null ? null : mute !== 0 }
    if (withExtras || !this.state.name) {
      const d = await describe(this.t, this.dev!.ip)
      this.dev = d
      patch.name = d.room
      patch.model = d.model
      const [nightMode, speechEnhancement, subEnabled, surroundEnabled, system] = await Promise.all([
        this.eq('NightMode'), this.eq('DialogLevel'), this.eq('SubEnable'), this.eq('SurroundEnable'),
        this.topology().catch(() => this.state.system ?? []),
      ])
      patch.extras = { nightMode, speechEnhancement, subEnabled, surroundEnabled }
      patch.system = system
      const [bass, treble, loud, subGain, surroundLevel, heightLevel] = await Promise.all([
        this.num('GetBass', {}, 'CurrentBass'), this.num('GetTreble', {}, 'CurrentTreble'),
        this.num('GetLoudness', { Channel: 'Master' }, 'CurrentLoudness'),
        this.eqNum('SubGain'), this.eqNum('SurroundLevel'), this.eqNum('HeightChannelLevel'),
      ])
      patch.sound = { ...patch.sound, bass, treble, loudness: loud === null ? null : loud !== 0, subGain, surroundLevel, heightLevel }
    }
    return patch
  }

  private async loop(gen: number) {
    let backoff = 2000
    while (this.running && gen === this.generation) {
      try {
        if (!this.dev) {
          this.state = { ...this.state, status: 'searching' }
          this.onUpdate(this.state)
          if (!(await this.locate())) {
            this.state = { ...this.state, status: 'not-found', error: 'No Sonos soundbar found on the network' }
            this.onUpdate(this.state)
            await sleep(Math.min(backoff, 30000))
            backoff *= 2
            continue
          }
          backoff = 2000
        }
        const t = now()
        const withExtras = t - this.extrasAt > 10
        const patch = await this.read(withExtras)
        if (gen !== this.generation) return
        if (withExtras) this.extrasAt = t
        this.fails = 0
        this.state = { ...this.state, ...patch, status: 'connected', ip: this.dev!.ip, lastSeen: t, error: null }
        this.onUpdate(this.state)
        await sleep(this.interval * 1000)
      } catch (e) {
        if (gen !== this.generation) return
        this.fails++
        if (this.fails >= 2) {
          const where = this.dev?.ip ?? this.manualIp ?? 'the soundbar'
          this.state = { ...this.state, status: 'disconnected', error: `No response from ${where} (${(e as Error).message}). Retrying.` }
          this.onUpdate(this.state)
        }
        if (this.fails >= 4 && !this.manualIp) this.dev = null // IP may have changed: rediscover
        await sleep(Math.min(2000 * this.fails, 15000))
      }
    }
  }
}
