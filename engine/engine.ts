/**
 * Engine: owns the device monitors, config and snapshot stream.
 * Hosted by the Mac server (Node) and by the Android app (in the WebView).
 */
import { StreamRateMonitor } from './devmode'
import { Hub } from './hub'
import * as lg from './lg'
import * as sonos from './sonos'
import * as assistant from './assistant'
import { AutomationRunner, defaultAutomations, mergeAutomations, sanitizeAutomations, type AutomationDeps, type RunnerState, type SoundValues } from './automations'
import type { Automations, Config, DiscoverResult, LgAction, Settings, SleepAction, SleepTimer, Snapshot, SonosControlKey } from './types'
import type { BinaryResponse } from './transport'
import type { ConfigStore, Transport } from './transport'

export const DEFAULT_CONFIG: Config = {
  sonos_ip: null,
  lg_ip: null,
  lg_client_key: null,
  lg_macs: [],
  automations: defaultAutomations('mac'),
  poll_interval: 1.5,
  lg_enabled: true,
}

export class Engine {
  private cfg: Config = { ...DEFAULT_CONFIG }
  private hub: Hub
  private sonos: sonos.SonosMonitor
  private lg: lg.LgMonitor
  private listeners = new Set<(s: Snapshot) => void>()
  private lastSent = ''
  private scheduled = false

  private t: Transport
  private store: ConfigStore
  private host: 'mac' | 'phone'
  private auto: AutomationRunner
  private autoDeps: AutomationDeps
  private autoTimer: ReturnType<typeof setInterval> | null = null
  private sonosWasUp = false
  private rate: StreamRateMonitor

  constructor(t: Transport, store: ConfigStore, host: 'mac' | 'phone') {
    this.t = t
    this.store = store
    this.host = host
    this.cfg = { ...DEFAULT_CONFIG, automations: defaultAutomations(host) }
    this.hub = new Hub(host)
    this.autoDeps = {
      now: () => new Date(),
      values: () => this.soundValues(),
      apply: (key, value) => this.sonos.control(key, value),
      onLog: () => this.emit(),
      onState: (st) => { this.cfg.automation_state = st; void this.store.save(this.cfg) },
      title: (id) => this.hub.lg.apps?.find((a) => a.id === id)?.title,
    }
    this.auto = new AutomationRunner(this.cfg.automations, this.autoDeps)
    this.sonos = new sonos.SonosMonitor(t, (s) => {
      this.hub.setSonos(s)
      const up = s.status === 'connected'
      if (up && !this.sonosWasUp) void this.auto.flush() // run anything that waited for the soundbar
      this.sonosWasUp = up
      this.emit()
    })
    this.rate = new StreamRateMonitor(t, () => { this.hub.streamRate = this.rate.state; this.emit() })
    this.lg = new lg.LgMonitor(t, (s) => {
      this.hub.setLg(s)
      const on = s.status === 'connected' && !/standby|suspend|power off/i.test(s.power ?? '')
      this.rate.setIp(on ? s.ip ?? this.lg.ip : null)
      this.rate.setContext(`${s.appId ?? ''}|${s.mediaId ?? ''}`, on && s.playState === 'playing')
      this.hub.streamRate = this.rate.state
      // Screen off / screensaver keep the app; only lost connection or standby counts as leaving.
      const off = s.status !== 'connected' || /standby|suspend|power off/i.test(s.power ?? '')
      this.auto.setApp(off ? null : s.appId ?? null)
      this.emit()
    }, (ip, key) => {
      this.cfg.lg_ip = ip
      this.cfg.lg_client_key = key
      void this.store.save(this.cfg)
    })
    this.lg.onMacs = (macs) => {
      if (macs.join() === this.cfg.lg_macs.join()) return
      this.cfg.lg_macs = macs
      void this.store.save(this.cfg)
    }
  }

  private soundValues(): SoundValues | null {
    const s = this.hub.sonos
    if (s.status !== 'connected') return null
    const x = s.extras ?? {}, v = s.sound ?? {}
    return {
      volume: v.volume ?? null,
      nightMode: x.nightMode ?? null, speechEnhancement: x.speechEnhancement ?? null,
      subEnabled: x.subEnabled ?? null, surroundEnabled: x.surroundEnabled ?? null,
      loudness: v.loudness ?? null, subGain: v.subGain ?? null, surroundLevel: v.surroundLevel ?? null,
      heightLevel: v.heightLevel ?? null, bass: v.bass ?? null, treble: v.treble ?? null,
    }
  }

  async start() {
    const loaded = await this.store.load()
    this.cfg = { ...DEFAULT_CONFIG, ...loaded, automations: mergeAutomations(loaded.automations, this.host) }
    // Rebuild the runner with what it remembered before the restart.
    this.auto = new AutomationRunner(this.cfg.automations, this.autoDeps, (loaded.automation_state ?? null) as Partial<RunnerState> | null)
    void this.auto.tick()
    if (this.cfg.sleep_timer) this.resumeSleep()
    if (this.autoTimer) clearInterval(this.autoTimer)
    this.autoTimer = setInterval(() => void this.auto.tick(), 30_000)
    this.sonos.manualIp = this.cfg.sonos_ip
    this.sonos.interval = this.cfg.poll_interval
    this.sonos.start()
    this.lg.configure(this.cfg.lg_ip, this.cfg.lg_client_key, this.cfg.lg_enabled, this.cfg.lg_macs)
    this.lg.start()
  }

  /** Coalesce bursts of adapter updates into one snapshot per tick. */
  private emit() {
    if (this.scheduled) return
    this.scheduled = true
    setTimeout(() => {
      this.scheduled = false
      const snap = this.snapshot()
      const { serverTime: _ignored, ...rest } = snap
      const key = JSON.stringify(rest)
      if (key === this.lastSent) return
      this.lastSent = key
      for (const l of this.listeners) l(snap)
    }, 50)
  }

  subscribe(cb: (s: Snapshot) => void): () => void {
    this.listeners.add(cb)
    cb(this.snapshot())
    return () => this.listeners.delete(cb)
  }

  snapshot(): Snapshot {
    return {
      ...this.hub.snapshot(),
      automation: { enabled: this.cfg.automations.enabled, log: this.auto.entries, volumes: this.auto.learnedVolumes },
      sleep: this.cfg.sleep_timer ?? null,
      statsWatchUntil: this.watch?.until ?? null,
    }
  }

  automations(): Automations {
    return this.cfg.automations
  }

  async saveAutomations(input: unknown): Promise<Automations> {
    this.cfg.automations = sanitizeAutomations(input)
    await this.store.save(this.cfg)
    this.auto.configure(this.cfg.automations)
    this.emit()
    return this.cfg.automations
  }

  // ---- Gemini assistant ---------------------------------------------------------
  private assistantDeps(): assistant.AssistantDeps {
    return {
      key: () => this.cfg.gemini_key ?? null,
      model: () => this.cfg.gemini_model || assistant.DEFAULT_GEMINI_MODEL,
      fetch: (...a) => fetch(...a),
      state: () => this.snapshot(),
      controlSonos: (k, v) => this.sonos.control(k, v),
      controlLg: (a, id) => this.lg.control(a, id),
      startSleep: (m, a, f) => this.startSleep(m, a, f),
      cancelSleep: () => this.cancelSleep(),
      automations: () => this.cfg.automations,
      saveAutomations: (a) => this.saveAutomations(a),
    }
  }

  async ask(history: assistant.ChatTurn[]): Promise<assistant.AssistantReply> {
    if (!Array.isArray(history)) throw new Error('history required')
    const reply = await assistant.ask(this.assistantDeps(), history)
    for (const a of reply.actions) this.auto.addNote(`Assistant: ${a}`)
    return reply
  }

  /** Screenshot the TV and read the stats overlay with Gemini. */
  async readStatsFromTv(): Promise<assistant.ScreenStats> {
    const shot = await this.lg.capture()
    const stats = await assistant.readStats(this.assistantDeps(), shot, 'image/jpeg', 'screen')
    this.hub.setScreenStats(stats)
    this.emit()
    return stats
  }

  // Re-read every 30 s while the overlay is up. Stops after 30 min, when the app changes,
  // or after 3 readings in a row find no stats (overlay closed), to limit Gemini calls.
  private watch: { until: number; appId: string | null; misses: number; timer: ReturnType<typeof setInterval> } | null = null

  startStatsWatch(): void {
    this.stopStatsWatch(false)
    const appId = this.hub.lg.appId ?? null
    const timer = setInterval(() => void this.watchTick(), 30_000)
    this.watch = { until: Date.now() / 1000 + 1800, appId, misses: 0, timer }
    this.emit()
    void this.watchTick()
  }

  stopStatsWatch(emit = true): void {
    if (this.watch) clearInterval(this.watch.timer)
    this.watch = null
    if (emit) this.emit()
  }

  private watchBusy = false
  private async watchTick() {
    const w = this.watch
    if (!w || this.watchBusy) return
    if (Date.now() / 1000 > w.until || (this.hub.lg.appId ?? null) !== w.appId) {
      this.stopStatsWatch()
      return
    }
    this.watchBusy = true
    try {
      await this.readStatsFromTv()
      w.misses = 0
    } catch (e) {
      w.misses++
      if (w.misses >= 3) {
        this.auto.addNote(`Stopped reading TV stats: ${(e as Error).message}`)
        this.stopStatsWatch()
      }
    } finally {
      this.watchBusy = false
    }
  }

  async readStats(base64: string, mimeType: string): Promise<assistant.ScreenStats> {
    const stats = await assistant.readStats(this.assistantDeps(), base64, mimeType)
    this.hub.setScreenStats(stats)
    this.emit()
    return stats
  }

  clearStats() {
    this.hub.setScreenStats(null)
    this.emit()
  }

  geminiModels(): Promise<string[]> {
    return assistant.listModels(this.assistantDeps())
  }

  forgetVolume(appId: string) {
    this.auto.forgetVolume(appId)
    this.emit()
  }

  // ---- Sleep timer --------------------------------------------------------------
  private sleepLoop: ReturnType<typeof setInterval> | null = null
  private fadeFrom: number | null = null // volume before the fade started
  private sleepBusy = false

  private saveSleep(t: SleepTimer | null) {
    this.cfg.sleep_timer = t
    void this.store.save(this.cfg)
    this.emit()
  }

  startSleep(minutes: number, action: SleepAction, fade: boolean): SleepTimer {
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 480) throw new Error('Minutes must be 1–480')
    if (action !== 'tv-off' && action !== 'screen-off') throw new Error('Unknown action')
    this.endFade(false)
    // Fade only makes sense when the TV turns off: with screen-off the sound keeps playing.
    const t: SleepTimer = { endsAt: Date.now() / 1000 + Math.round(minutes) * 60, minutes: Math.round(minutes), action, fade: !!fade && action === 'tv-off' }
    this.saveSleep(t)
    this.auto.addNote(`Sleep timer set: ${t.action === 'tv-off' ? 'TV off' : 'screen off'} in ${t.minutes} min`)
    this.resumeSleep()
    return t
  }

  extendSleep(minutes: number): SleepTimer {
    const t = this.cfg.sleep_timer
    if (!t) throw new Error('No sleep timer running')
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240) throw new Error('Minutes must be 1–240')
    this.endFade(true)
    const next = { ...t, endsAt: t.endsAt + Math.round(minutes) * 60 }
    this.saveSleep(next)
    return next
  }

  cancelSleep() {
    if (!this.cfg.sleep_timer) return
    this.endFade(true)
    this.saveSleep(null)
    this.auto.addNote('Sleep timer cancelled')
  }

  /** Put the volume back if a fade was in progress. */
  private endFade(restore: boolean) {
    const from = this.fadeFrom
    this.fadeFrom = null
    if (restore && from !== null) void this.sonos.control('volume', from).catch(() => {})
  }

  private resumeSleep() {
    if (this.sleepLoop) return
    this.sleepLoop = setInterval(() => void this.sleepTick(), 2000)
    void this.sleepTick()
  }

  private async sleepTick() {
    const t = this.cfg.sleep_timer
    if (!t) {
      if (this.sleepLoop) clearInterval(this.sleepLoop)
      this.sleepLoop = null
      return
    }
    if (this.sleepBusy) return
    this.sleepBusy = true
    try {
      const left = t.endsAt - Date.now() / 1000
      if (left < -120) {
        // The app wasn't running when the timer ended: don't act minutes late.
        this.saveSleep(null)
        this.auto.addNote('Sleep timer expired while the app was closed; nothing was turned off')
        return
      }
      const vol = this.hub.sonos.status === 'connected' ? this.hub.sonos.sound?.volume : null
      if (t.fade && left <= 30 && left > 0 && typeof vol === 'number') {
        if (this.fadeFrom === null) this.fadeFrom = vol
        const target = Math.floor((this.fadeFrom * left) / 30)
        if (vol > target) await this.sonos.control('volume', target).catch(() => {})
      }
      if (left > 0) return
      const from = this.fadeFrom
      this.fadeFrom = null
      this.saveSleep(null)
      try {
        await this.lg.control(t.action === 'tv-off' ? 'powerOff' : 'screenOff')
        this.auto.addNote(`Sleep timer: ${t.action === 'tv-off' ? 'TV turned off' : 'screen turned off'}`)
        // TV is off: put the soundbar back to its normal volume for next time.
        if (from !== null) setTimeout(() => void this.sonos.control('volume', from).catch(() => {}), 4000)
      } catch (e) {
        // The TV may still be playing: leave the volume faded rather than turning it back up.
        this.auto.addNote(`Sleep timer couldn’t reach the TV: ${(e as Error).message}${from !== null ? `. Volume left at the faded level (was ${from})` : ''}`)
      }
    } finally {
      this.sleepBusy = false
    }
  }

  /** "Apply now" for the preset of the app currently on the TV. */
  applyPresetNow(appId: string): void {
    if (!this.cfg.automations.enabled) throw new Error('Automations are off on this device')
    if (!this.cfg.automations.presets.some((p) => p.appId === appId && p.enabled)) throw new Error('No active preset for this app')
    if (!this.auto.applyNow(appId)) throw new Error('That app isn’t on the TV right now')
  }

  settings(): Settings {
    const c = this.cfg
    return {
      sonos_ip: c.sonos_ip, lg_ip: c.lg_ip, poll_interval: c.poll_interval, lg_enabled: c.lg_enabled, lg_paired: !!c.lg_client_key,
      gemini_has_key: !!c.gemini_key, gemini_model: c.gemini_model || assistant.DEFAULT_GEMINI_MODEL,
    }
  }

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const before = { ...this.cfg }
    if (patch.poll_interval !== undefined && patch.poll_interval !== null) {
      this.cfg.poll_interval = Math.max(0.5, Math.min(10, Number(patch.poll_interval)))
    }
    if (patch.sonos_ip !== undefined) this.cfg.sonos_ip = patch.sonos_ip || null
    if (patch.lg_ip !== undefined) this.cfg.lg_ip = patch.lg_ip || null
    if (patch.lg_enabled !== undefined) this.cfg.lg_enabled = !!patch.lg_enabled
    if (patch.gemini_key !== undefined) {
      const k = typeof patch.gemini_key === 'string' ? patch.gemini_key.trim() : ''
      // Gemini keys come in more than one format (e.g. "AIza…" and newer dotted "AQ.…" keys).
      if (k && !/^[\w.-]{20,300}$/.test(k)) throw new Error('That doesn’t look like a Gemini API key')
      this.cfg.gemini_key = k || null
    }
    if (typeof patch.gemini_model === 'string') {
      if (!/^[\w.-]{3,80}$/.test(patch.gemini_model)) throw new Error('Invalid model name')
      this.cfg.gemini_model = patch.gemini_model
    }
    await this.store.save(this.cfg)
    this.sonos.interval = this.cfg.poll_interval
    if (this.cfg.sonos_ip !== before.sonos_ip) this.sonos.restart(this.cfg.sonos_ip)
    if (this.cfg.lg_ip !== before.lg_ip || this.cfg.lg_enabled !== before.lg_enabled) {
      this.lg.configure(this.cfg.lg_ip, this.cfg.lg_client_key, this.cfg.lg_enabled)
      this.lg.restart()
    }
    return this.settings()
  }

  async discover(): Promise<DiscoverResult> {
    const [s, l] = await Promise.all([sonos.discover(this.t).catch(() => []), lg.discover(this.t).catch(() => [])])
    return { sonos: s, lg: l }
  }

  /** User-initiated change of one Sonos sound setting. */
  controlSonos(key: SonosControlKey, value: number | boolean): Promise<void> {
    return this.sonos.control(key, value)
  }

  /** User-initiated TV command. */
  controlLg(action: LgAction, id?: string): Promise<void> {
    return this.lg.control(action, id)
  }

  private icons = new Map<string, BinaryResponse>()

  /** App icon served by the TV. Only the paired TV's own resource URLs are fetched. */
  async lgIcon(url: string): Promise<BinaryResponse> {
    const ip = this.lg.ip
    if (!ip || !url.startsWith(`https://${ip}:3001/resources/`)) throw new Error('Not a TV icon')
    const hit = this.icons.get(url)
    if (hit) return hit
    const raw = await this.t.binary(url, 5000)
    // The TV sends no content type, so identify the image from its first bytes.
    const b = raw.base64
    const type = b.startsWith('iVBOR') ? 'image/png' : b.startsWith('/9j/') ? 'image/jpeg'
      : b.startsWith('R0lG') ? 'image/gif' : b.startsWith('UklGR') ? 'image/webp' : null
    if (raw.status !== 200 || !type) throw new Error('Icon unavailable')
    const res = { ...raw, contentType: type }
    if (this.icons.size > 200) this.icons.clear()
    this.icons.set(url, res)
    return res
  }

  async pairLg(ip: string): Promise<Settings> {
    await this.lg.pair(ip)
    return this.settings()
  }

  async forgetLg(): Promise<Settings> {
    this.cfg.lg_client_key = null
    await this.store.save(this.cfg)
    this.lg.configure(this.cfg.lg_ip, null, this.cfg.lg_enabled)
    this.lg.restart()
    return this.settings()
  }
}
