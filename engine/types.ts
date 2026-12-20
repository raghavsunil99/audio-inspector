/** Shared data model: produced by the engine, consumed by every UI. */

/** 'photo' / 'screen' = read by Gemini from a photo, or a TV screenshot, of the app's own stats overlay */
/** 'devmode' = measured on the TV itself through its Developer Mode shell */
export type Source = 'sonos' | 'lg' | 'demo' | 'mic' | 'photo' | 'screen' | 'devmode' | null

export interface Sourced<T> {
  value: T | null
  source: Source
  /** true only when the value comes straight from the device's own vocabulary */
  verified: boolean
  note: string | null
}

export type Activity = 'active' | 'no-audio' | 'no-input' | 'disconnected' | 'unknown'
export type Family = 'dolby' | 'dts' | 'pcm' | null
export type DynamicRange = 'SDR' | 'HDR' | 'Dolby Vision'

export interface AudioState {
  activity: Activity
  activityNote: string | null
  formatId: string | null
  family: Family
  rawCode: number | null
  formatLabel: Sourced<string>
  codec: Sourced<string>
  channels: Sourced<string>
  atmos: Sourced<boolean>
  bitrate: Sourced<string>
  sampleRate: Sourced<string>
  bitDepth: Sourced<string>
  transport: Sourced<string>
  outputDevice: Sourced<string>
  formatChangedAt: number | null
  lastSeen: number | null
}

export interface VideoState {
  dynamicRange: Sourced<DynamicRange>
  pictureMode: Sourced<string>
  resolution: Sourced<string>
  frameRate: Sourced<string>
  bitrate: Sourced<string>
  codec: Sourced<string>
  /** The TV's measured download rate while the app plays (video + audio + overhead). Not the encoded bitrate. */
  streamRate: Sourced<string>
}

export type SpeakerRole = 'soundbar' | 'sub' | 'surround-left' | 'surround-right' | 'other'

export interface Speaker {
  uuid: string
  ip: string | null
  model: string | null
  role: SpeakerRole
  roleLabel: string
  channels: string[] // raw Sonos channel codes, e.g. ["LR","LTR"]
}

export type SonosControlKey =
  | 'volume' | 'muted' | 'bass' | 'treble' | 'loudness'
  | 'nightMode' | 'speechEnhancement' | 'subEnabled' | 'subGain'
  | 'surroundEnabled' | 'surroundLevel' | 'heightLevel'

/** Current sound settings read from the soundbar. null = not reported by this model. */
export interface SoundState {
  volume?: number | null
  muted?: boolean | null
  bass?: number | null
  treble?: number | null
  loudness?: boolean | null
  subGain?: number | null
  surroundLevel?: number | null
  heightLevel?: number | null
}

export type PresetKey =
  | 'speechEnhancement' | 'loudness' | 'subEnabled' | 'subGain'
  | 'surroundEnabled' | 'surroundLevel' | 'heightLevel' | 'bass' | 'treble'

export interface Preset {
  appId: string
  title: string
  enabled: boolean
  settings: Partial<Record<PresetKey, number | boolean>>
}

export interface NightSchedule {
  enabled: boolean
  start: string // local HH:MM
  end: string
}

export interface VolumeLevelling {
  enabled: boolean
  /** Levelling never sets the volume above this */
  max: number
}

export interface Automations {
  /** Run automations on this device (Mac server or phone app). */
  enabled: boolean
  restoreOnLeave: boolean
  presets: Preset[]
  night: NightSchedule
  volume: VolumeLevelling
}

export type SleepAction = 'tv-off' | 'screen-off'

export interface SleepTimer {
  endsAt: number // epoch seconds
  minutes: number
  action: SleepAction
  /** lower the Sonos volume over the last 30 s, then put it back after the TV turns off */
  fade: boolean
}

export interface AutomationLogEntry { at: number; text: string }

export interface SonosDevice {
  status: 'searching' | 'not-found' | 'connected' | 'disconnected'
  name: string | null
  model: string | null
  ip: string | null
  software: string | null
  lastSeen: number | null
  htAudioIn: number | null
  system: Speaker[]
  sound: SoundState
  extras: {
    nightMode?: boolean | null
    speechEnhancement?: boolean | null
    surroundEnabled?: boolean | null
    subEnabled?: boolean | null
  }
  error: string | null
}

export interface LgApp { id: string; title: string; icon: string | null }
export interface LgInput { id: string; label: string; appId: string | null; connected: boolean }

export type LgAction = 'launch' | 'input' | 'button' | 'powerOff' | 'powerOn' | 'screenOff' | 'screenOn' | 'openPicture' | 'closeSettings'

export interface LgDevice {
  status: 'idle' | 'unpaired' | 'pairing' | 'not-found' | 'connecting' | 'connected' | 'disconnected' | 'error'
  paired: boolean
  ip: string | null
  model: string | null
  power: string | null
  soundOutput: string | null
  soundOutputLabel: string | null
  appId: string | null
  appName: string | null
  volume: number | null
  muted: boolean | null
  pictureMode: string | null
  /** TV picture settings as the TV reports them (read-only: LG blocks changes from other apps) */
  picture: Record<string, string>
  /** Speed-related TV settings the TV lets us read (quickStartMode, livePlus, homeAutoLaunch, homePromotion) */
  tune: Record<string, string>
  /** 'playing' | 'paused' | … as the TV reports it for the foreground media app */
  playState: string | null
  /** Opaque id of the TV's current media session; changes when the app starts a new stream */
  mediaId: string | null
  apps: LgApp[]
  inputs: LgInput[]
  /** true once the TV's network address is known, so it can be woken over the network */
  canPowerOn: boolean
  lastSeen: number | null
  error: string | null
}

export interface HistoryEntry {
  at: number
  label: string | null
  formatId: string | null
  rawCode: number | null
  activity: Activity
}

export interface Snapshot {
  mode: 'live' | 'demo'
  host: 'mac' | 'phone' | 'demo'
  serverTime: number
  audio: AudioState
  video: VideoState
  devices: { sonos: Partial<SonosDevice>; lg: Partial<LgDevice> }
  history: HistoryEntry[]
  lastActive: { at: number; label: string; formatId: string | null; channels: string | null; atmos: boolean | null } | null
  automation?: { enabled: boolean; log: AutomationLogEntry[]; volumes: Record<string, number> }
  sleep?: SleepTimer | null
  /** When stream stats were last read from a photo of the TV (epoch seconds) */
  screenStatsAt?: number | null
  /** Automatic re-reading from TV screenshots: on until this time (epoch seconds) */
  statsWatchUntil?: number | null
}

export interface Config {
  sonos_ip: string | null
  lg_ip: string | null
  lg_client_key: string | null
  lg_macs: string[]
  automations: Automations
  /** Automation runner memory (pre-preset values, schedule state) kept across restarts */
  automation_state?: unknown
  sleep_timer?: SleepTimer | null
  gemini_key?: string | null
  gemini_model?: string | null
  poll_interval: number
  lg_enabled: boolean
}

export interface Settings {
  sonos_ip: string | null
  lg_ip: string | null
  poll_interval: number
  lg_enabled: boolean
  lg_paired: boolean
  /** The key itself is never sent to the UI */
  gemini_has_key: boolean
  gemini_model: string
  /** write-only */
  gemini_key?: string | null
}

export interface DiscoverResult {
  sonos: { ip: string; name: string; model: string; soundbar: boolean }[]
  lg: { ip: string; server: string | null }[]
}
