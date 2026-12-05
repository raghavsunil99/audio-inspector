/**
 * Automations: per-app sound presets and a night-sound schedule.
 *
 * Pure decision logic: the clock, the soundbar's current values and the apply function
 * are passed in, so this can be tested with fakes (see server/test-automations.ts).
 *
 * Rules
 *  - Mute is never automated. Volume only through levelling (off by default, capped).
 *  - Volume levelling: the volume you last used in an app is restored when you return to it,
 *    never above the cap you set.
 *  - Presets apply when the TV's foreground app actually changes, never on a reconnect
 *    to the same app, so manual changes are not undone.
 *  - When you leave preset apps, settings are restored to what they were before the first
 *    preset, but only where the value is still the one the preset set (manual changes win).
 *  - The schedule acts when the time crosses into or out of the window, so a manual change
 *    inside the window is left alone until the next crossing. Sleeping through a boundary
 *    still triggers on the next check.
 *  - If the soundbar is offline, the action waits and runs when it reconnects.
 */
import type { AutomationLogEntry, Automations, NightSchedule, Preset, PresetKey } from './types'

export const PRESET_KEYS: PresetKey[] = [
  'speechEnhancement', 'loudness', 'subEnabled', 'subGain',
  'surroundEnabled', 'surroundLevel', 'heightLevel', 'bass', 'treble',
]

export const PRESET_RANGES: Partial<Record<PresetKey, [number, number]>> = {
  subGain: [-15, 15], surroundLevel: [-15, 15], heightLevel: [-10, 10], bass: [-10, 10], treble: [-10, 10],
}

export const PRESET_LABELS: Record<PresetKey, string> = {
  speechEnhancement: 'Speech enhancement', loudness: 'Loudness', subEnabled: 'Sub',
  subGain: 'Sub level', surroundEnabled: 'Surrounds', surroundLevel: 'Surround level',
  heightLevel: 'Height level', bass: 'Bass', treble: 'Treble',
}

export function defaultAutomations(host: 'mac' | 'phone'): Automations {
  return {
    enabled: host === 'mac',
    restoreOnLeave: true,
    presets: [],
    night: { enabled: false, start: '23:00', end: '07:00' },
    volume: { enabled: false, max: 40 },
  }
}

/** Merge stored data over defaults, field by field (stored configs may be partial). */
export function mergeAutomations(stored: unknown, host: 'mac' | 'phone'): Automations {
  const d = defaultAutomations(host)
  try {
    return sanitizeAutomations(stored && typeof stored === 'object' ? { ...d, ...(stored as object) } : d)
  } catch {
    return d
  }
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** Validate and clamp user input. Throws on anything malformed. */
export function sanitizeAutomations(input: unknown): Automations {
  if (!input || typeof input !== 'object') throw new Error('automations must be an object')
  const a = input as Record<string, unknown>
  const nightIn = (a.night ?? {}) as Record<string, unknown>
  const night: NightSchedule = {
    enabled: nightIn.enabled === true,
    start: typeof nightIn.start === 'string' ? nightIn.start : '23:00',
    end: typeof nightIn.end === 'string' ? nightIn.end : '07:00',
  }
  if (!HHMM.test(night.start) || !HHMM.test(night.end)) throw new Error('Times must be HH:MM')
  if (night.start === night.end) throw new Error('Start and end times must differ')

  const presetsIn = Array.isArray(a.presets) ? a.presets : []
  const seen = new Set<string>()
  const presets: Preset[] = []
  for (const p of presetsIn.slice(0, 50)) {
    if (!p || typeof p !== 'object') throw new Error('Invalid preset')
    const q = p as Record<string, unknown>
    if (typeof q.appId !== 'string' || !/^[\w.\-:]{1,120}$/.test(q.appId)) throw new Error('Invalid app id')
    if (seen.has(q.appId)) throw new Error(`Two presets for ${q.appId}`)
    seen.add(q.appId)
    const settings: Preset['settings'] = {}
    const s = (q.settings ?? {}) as Record<string, unknown>
    for (const k of Object.keys(s)) {
      if (!PRESET_KEYS.includes(k as PresetKey)) throw new Error(`Unknown setting: ${k}`)
      const key = k as PresetKey
      const range = PRESET_RANGES[key]
      if (range) {
        const n = Number(s[k])
        if (!Number.isFinite(n)) throw new Error(`${k} needs a number`)
        settings[key] = Math.max(range[0], Math.min(range[1], Math.round(n)))
      } else {
        if (typeof s[k] !== 'boolean') throw new Error(`${k} needs true or false`)
        settings[key] = s[k] as boolean
      }
    }
    presets.push({
      appId: q.appId,
      title: typeof q.title === 'string' ? q.title.slice(0, 80) : q.appId,
      enabled: q.enabled !== false,
      settings,
    })
  }
  const volIn = (a.volume ?? {}) as Record<string, unknown>
  const max = Number(volIn.max ?? 40)
  if (!Number.isFinite(max)) throw new Error('Volume cap needs a number')
  const volume = { enabled: volIn.enabled === true, max: Math.max(5, Math.min(100, Math.round(max))) }
  return { enabled: a.enabled === true, restoreOnLeave: a.restoreOnLeave !== false, presets, night, volume }
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** Is local time `d` inside [start, end)? The window may cross midnight. */
export function inWindow(d: Date, start: string, end: string): boolean {
  const m = d.getHours() * 60 + d.getMinutes()
  const s = minutes(start), e = minutes(end)
  return s < e ? m >= s && m < e : m >= s || m < e
}

export type SoundValues = Partial<Record<PresetKey | 'nightMode' | 'volume', number | boolean | null>>
export type AutoKey = PresetKey | 'nightMode' | 'volume'

/** Runner memory that must survive a restart (saved with the config). */
export interface RunnerState {
  app: string | null
  baseline: SoundValues | null
  applied: SoundValues
  lastInWindow: boolean | null
  volumes: Record<string, number>
}

export interface AutomationDeps {
  now(): Date
  /** Current soundbar values, or null when the soundbar is not connected. */
  values(): SoundValues | null
  apply(key: AutoKey, value: number | boolean): Promise<void>
  onLog(log: AutomationLogEntry[]): void
  /** Persist runner memory; called whenever it changes. */
  onState?(s: RunnerState): void
  /** Display name for an app id */
  title?(appId: string): string | undefined
}

/** Launcher screens you pass through between apps: never learn or restore a volume for these. */
const LAUNCHERS = new Set(['com.webos.app.discovery', 'com.webos.app.home', 'com.webos.app.homeconnect'])

/** How long the TV must be gone (off / unreachable) before that counts as leaving the app. */
const LEAVE_AFTER_MS = 60_000

export class AutomationRunner {
  private cfg: Automations
  private deps: AutomationDeps

  private app: string | null = null          // effective foreground app (null = TV off)
  private goneSince: number | null = null    // TV disappeared; becomes app=null after LEAVE_AFTER_MS
  private pendingApp = false
  private baseline: SoundValues | null = null // values before the first preset applied
  private applied: SoundValues = {}           // what presets set, for the restore check
  private lastInWindow: boolean | null = null
  private pendingNight: boolean | null = null
  private busy = false
  private log: AutomationLogEntry[] = []
  private volumes: Record<string, number> = {} // last volume used per app
  private restored = false                     // first app report after a restart: don't learn from it

  constructor(cfg: Automations, deps: AutomationDeps, saved?: Partial<RunnerState> | null) {
    this.cfg = cfg
    this.deps = deps
    if (saved) {
      this.app = typeof saved.app === 'string' ? saved.app : null
      this.baseline = saved.baseline && typeof saved.baseline === 'object' ? saved.baseline : null
      this.applied = saved.applied && typeof saved.applied === 'object' ? saved.applied : {}
      this.lastInWindow = typeof saved.lastInWindow === 'boolean' ? saved.lastInWindow : null
      if (saved.volumes && typeof saved.volumes === 'object') {
        for (const [k, v] of Object.entries(saved.volumes)) if (typeof v === 'number') this.volumes[k] = v
      }
      this.restored = true
    }
  }

  private lastSaved = ''
  private persist() {
    const s: RunnerState = { app: this.app, baseline: this.baseline, applied: this.applied, lastInWindow: this.lastInWindow, volumes: this.volumes }
    const key = JSON.stringify(s)
    if (key === this.lastSaved) return
    this.lastSaved = key
    this.deps.onState?.(s)
  }

  get entries() { return this.log }
  get learnedVolumes() { return this.volumes }

  forgetVolume(appId: string) {
    delete this.volumes[appId]
    this.persist()
  }

  addNote(text: string) { this.note(text) }

  /** Remember the volume used in the app we are leaving. */
  private learn(leaving: string | null) {
    if (!leaving || LAUNCHERS.has(leaving) || !this.cfg.enabled || !this.cfg.volume.enabled) return
    if (this.restored) { this.restored = false; return }
    const v = this.deps.values()?.volume
    if (typeof v === 'number') this.volumes[leaving] = v
  }

  configure(next: Automations) {
    const prev = this.cfg
    this.cfg = next
    if (JSON.stringify(prev.night) !== JSON.stringify(next.night) || (!prev.enabled && next.enabled)) {
      this.lastInWindow = null // re-evaluate: apply once if now inside the window
    }
    const before = JSON.stringify(prev.presets.find((p) => p.appId === this.app))
    const after = JSON.stringify(next.presets.find((p) => p.appId === this.app))
    if (this.app && (before !== after || (!prev.enabled && next.enabled))) this.pendingApp = true
    void this.tick()
  }

  private note(text: string) {
    this.log = [{ at: this.deps.now().getTime() / 1000, text }, ...this.log].slice(0, 30)
    this.deps.onLog(this.log)
  }

  /** TV foreground app as reported now (null when the TV is off or unreachable). */
  setApp(appId: string | null) {
    if (appId === null) {
      if (this.app !== null && this.goneSince === null) this.goneSince = this.deps.now().getTime()
      return // becomes a real "left" only after LEAVE_AFTER_MS (checked in tick)
    }
    this.goneSince = null
    if (appId === this.app) { this.restored = false; return } // reconnect to the same app: do nothing
    this.learn(this.app)
    this.app = appId
    this.pendingApp = true
    void this.flush()
  }

  /** Force the current app's preset now (the "Apply now" button). */
  applyNow(appId: string): boolean {
    if (appId !== this.app) return false
    this.pendingApp = true
    void this.flush()
    return true
  }

  /** Called every ~30 s and whenever the soundbar reconnects. */
  async tick() {
    const now = this.deps.now()
    if (this.goneSince !== null && now.getTime() - this.goneSince >= LEAVE_AFTER_MS && this.app !== null) {
      this.learn(this.app)
      this.app = null
      this.goneSince = null
      this.pendingApp = true
    }
    const n = this.cfg.night
    if (this.cfg.enabled && n.enabled) {
      const inside = inWindow(now, n.start, n.end)
      if (this.lastInWindow === null) {
        if (inside) this.pendingNight = true // startup / schedule saved inside the window
      } else if (inside !== this.lastInWindow) {
        this.pendingNight = inside
      }
      this.lastInWindow = inside
    } else {
      this.lastInWindow = null
      this.pendingNight = null
    }
    await this.flush()
  }

  async flush() {
    if (this.busy) return
    if (!this.cfg.enabled) { this.pendingApp = false; this.pendingNight = null; this.persist(); return }
    const vals = this.deps.values()
    if (!vals) return // soundbar offline: keep pending
    this.busy = true
    try {
      if (this.pendingApp) {
        this.pendingApp = false
        await this.applyForApp(vals)
      }
      if (this.pendingNight !== null) {
        const on = this.pendingNight
        this.pendingNight = null
        if (vals.nightMode !== null && vals.nightMode !== undefined && vals.nightMode !== on) {
          await this.safe('nightMode', on)
          this.note(`Night sound ${on ? 'on' : 'off'} (schedule ${this.cfg.night.start}–${this.cfg.night.end})`)
        }
      }
    } finally {
      this.busy = false
      this.persist()
    }
    // Something arrived while we were busy (e.g. a quick second app switch): run it now.
    if (this.pendingApp || this.pendingNight !== null) await this.flush()
  }

  private async safe(key: AutoKey, value: number | boolean): Promise<boolean> {
    try {
      await this.deps.apply(key, value)
      return true
    } catch (e) {
      this.note(`Couldn’t set ${key === 'nightMode' ? 'night sound' : key === 'volume' ? 'volume' : PRESET_LABELS[key]}: ${(e as Error).message}`)
      return false
    }
  }

  private describe(key: PresetKey, v: number | boolean) {
    if (typeof v === 'boolean') return `${PRESET_LABELS[key]} ${v ? 'on' : 'off'}`
    return `${PRESET_LABELS[key]} ${v > 0 ? `+${v}` : v}`
  }

  private async applyForApp(vals: SoundValues) {
    // Volume levelling first, so presets never touch volume.
    if (this.app && !LAUNCHERS.has(this.app) && this.cfg.volume.enabled) {
      const saved = this.volumes[this.app]
      if (typeof saved === 'number' && typeof vals.volume === 'number') {
        const target = Math.min(saved, this.cfg.volume.max)
        if (target !== vals.volume && (await this.safe('volume', target))) {
          const title = this.deps.title?.(this.app) ?? this.cfg.presets.find((p) => p.appId === this.app)?.title ?? this.app
          this.note(`Volume ${target} for ${title} (levelling${target < saved ? `, capped from ${saved}` : ''})`)
        }
      }
    }
    const preset = this.cfg.presets.find((p) => p.enabled && p.appId === this.app)
    const changes: string[] = []

    if (preset) {
      if (!this.baseline) {
        this.baseline = {}
        for (const k of PRESET_KEYS) this.baseline[k] = vals[k] ?? null
      }
      // Settings the previous preset changed but this one doesn't touch: put them back.
      for (const k of Object.keys(this.applied) as PresetKey[]) {
        if (k in preset.settings) continue
        const base = this.baseline[k]
        if (base !== null && base !== undefined && vals[k] === this.applied[k] && vals[k] !== base) {
          if (await this.safe(k, base)) changes.push(this.describe(k, base))
        }
        delete this.applied[k]
      }
      for (const [k, v] of Object.entries(preset.settings) as [PresetKey, number | boolean][]) {
        if (vals[k] === null || vals[k] === undefined) continue // this soundbar doesn't support it
        if (vals[k] !== v && (await this.safe(k, v))) changes.push(this.describe(k, v))
        this.applied[k] = v
      }
      this.note(changes.length ? `${preset.title} preset: ${changes.join(', ')}` : `${preset.title} preset: already set`)
      return
    }

    // No preset for this app (or TV off): restore what presets changed.
    if (this.baseline && this.cfg.restoreOnLeave) {
      for (const [k, v] of Object.entries(this.applied) as [PresetKey, number | boolean][]) {
        const base = this.baseline[k]
        if (base === null || base === undefined) continue
        if (vals[k] === v && vals[k] !== base && (await this.safe(k, base))) changes.push(this.describe(k, base))
      }
      if (changes.length) this.note(`Restored after leaving preset app: ${changes.join(', ')}`)
    }
    this.baseline = null
    this.applied = {}
  }
}
