/**
 * Normalizer: combines adapter states into one Snapshot.
 * Every value carries its source; values no device reports stay null with a reason.
 */
import { decode } from './formats'
import type { ScreenStats } from './assistant'
import { formatRate, MIN_WINDOW, type StreamRateState } from './devmode'
import { dynamicRangeFromPictureMode } from './lg'
import type { HistoryEntry, LgDevice, Snapshot, SonosDevice, Source, Sourced } from './types'
import { now } from './transport'

function sourced<T>(value: T | null | undefined, source: Source, verified = true, note: string | null = null): Sourced<T> {
  const has = value !== null && value !== undefined
  return { value: has ? value : null, source: has ? source : null, verified: has ? verified : false, note }
}

const NOT_REPORTED = 'Not reported by Sonos or LG over the network'

export class Hub {
  sonos: Partial<SonosDevice> = {}
  lg: Partial<LgDevice> = {}
  history: HistoryEntry[] = []
  lastActive: Snapshot['lastActive'] = null
  private lastCode: number | null = null
  private stats: ScreenStats | null = null
  streamRate: StreamRateState | null = null
  private changedAt: number | null = null

  private host: 'mac' | 'phone'

  constructor(host: 'mac' | 'phone') {
    this.host = host
  }

  setSonos(s: Partial<SonosDevice>) {
    this.sonos = s
    const code = s.status === 'connected' ? s.htAudioIn ?? null : null
    if (code !== null && code !== this.lastCode) {
      this.lastCode = code
      this.changedAt = now()
      const d = decode(code)
      this.history.unshift({ at: this.changedAt, label: d.label, formatId: d.formatId, rawCode: code, activity: d.activity })
      this.history.length = Math.min(this.history.length, 50)
      if (d.activity === 'active') {
        this.lastActive = { at: this.changedAt, label: d.label ?? '', formatId: d.formatId, channels: d.channels, atmos: d.atmos }
      }
    }
  }

  setLg(s: Partial<LgDevice>) {
    this.lg = s
  }

  setScreenStats(s: ScreenStats | null) {
    this.stats = s
  }

  /** A reading counts only for the same app and while recent (screen: 2 min, photo: 15 min). */
  private currentStats(): ScreenStats | null {
    const s = this.stats
    if (!s) return null
    if (now() - s.at > (s.via === 'screen' ? 120 : 900) || (this.lg.appId ?? null) !== s.appId || this.lg.status !== 'connected') return null
    return s
  }

  private streamRateValue(): Sourced<string> {
    const r = this.streamRate
    if (!r || r.status === 'off') return sourced<string>(null, null, false, 'Needs LG Developer Mode set up with the webOS CLI (Mac only)')
    if (r.status === 'unavailable') return sourced<string>(null, null, false, `Developer Mode shell not reachable (${r.error ?? 'unknown'}). Session may have expired; retrying every minute`)
    if (r.status === 'connecting') return sourced<string>(null, null, false, 'Connecting to the TV’s Developer Mode shell')
    if (this.lg.playState !== 'playing') return sourced<string>(null, null, false, 'Measured only while an app is playing')
    if (!r.reading) return sourced<string>(null, null, false, `Measuring… ${Math.round(r.collected)} of ${MIN_WINDOW} s`)
    return sourced(formatRate(r.reading.bps), 'devmode', false,
      `Whole-TV download over the last ${Math.round(r.reading.window)} s: video + audio + overhead, not the encoded bitrate. Reads high while the app fills its buffer`)
  }

  snapshot(): Snapshot {
    const connected = this.sonos.status === 'connected'
    const d = decode(connected ? this.sonos.htAudioIn : null)
    const activity = connected ? d.activity : 'disconnected'
    const active = activity === 'active'
    const lgUp = this.lg.status === 'connected'
    const tvOff = lgUp && this.lg.power && this.lg.power !== 'Active'

    const st = this.currentStats()
    const when = st ? new Date(st.at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''
    const photoNote = st ? (st.via === 'screen' ? `Read from the app’s stats overlay on the TV at ${when}` : `Read from a photo of the TV’s stats screen at ${when}. Not live`) : null
    const via = st?.via ?? 'photo'
    const pictureMode = lgUp ? this.lg.pictureMode ?? null : null
    const range = dynamicRangeFromPictureMode(pictureMode)

    return {
      mode: 'live',
      host: this.host,
      serverTime: now(),
      audio: {
        activity,
        activityNote: tvOff ? `TV power state: ${this.lg.power}` : null,
        formatId: active ? d.formatId : null,
        family: active ? d.family : null,
        rawCode: d.rawCode,
        formatLabel: sourced(d.label, 'sonos', d.verified, d.verified ? null : 'Code not in the Sonos format table; decoded from bitfield'),
        codec: sourced(active ? d.codec : null, 'sonos', false, 'Derived from the format Sonos reports, not measured'),
        channels: sourced(active ? d.channels : null, 'sonos', d.verified,
          active && d.atmos && !d.channels ? 'Sonos does not report a bed layout for Atmos' : null),
        atmos: sourced(active ? d.atmos : null, 'sonos', d.verified),
        bitrate: st?.audioBitrate ? sourced(st.audioBitrate, via, true, photoNote)
          : sourced<string>(null, null, false, 'Not reported by Sonos or LG. Use “Read stats from a photo” if the streaming app has a stats screen'),
        sampleRate: sourced<string>(null, null, false, NOT_REPORTED),
        bitDepth: sourced<string>(null, null, false, NOT_REPORTED),
        transport: sourced(lgUp ? this.lg.soundOutputLabel : null, 'lg', true, 'LG reports ARC and eARC as one output'),
        outputDevice: sourced(this.sonos.model, 'sonos'),
        formatChangedAt: this.changedAt,
        lastSeen: this.sonos.lastSeen ?? null,
      },
      video: {
        dynamicRange: sourced(range, 'lg', false,
          range ? `Inferred from TV picture mode “${pictureMode}”` : 'Needs the LG TV connection'),
        pictureMode: sourced(pictureMode, 'lg'),
        resolution: st?.resolution ? sourced(st.resolution, via, true, photoNote) : sourced<string>(null, null, false, 'webOS does not expose the video resolution'),
        frameRate: st?.frameRate ? sourced(st.frameRate, via, true, photoNote) : sourced<string>(null, null, false, 'webOS does not expose the frame rate'),
        bitrate: st?.videoBitrate ? sourced(st.videoBitrate, via, true, photoNote)
          : sourced<string>(null, null, false, 'Stays inside the streaming app. Use “Read stats from a photo” if the app has a stats screen'),
        codec: st?.videoCodec ? sourced(st.videoCodec, via, true, photoNote) : sourced<string>(null, null, false, 'Not reported'),
        streamRate: this.streamRateValue(),
      },
      devices: { sonos: this.sonos, lg: this.lg },
      history: this.history,
      lastActive: this.lastActive,
      screenStatsAt: st?.at ?? null,
    }
  }
}
