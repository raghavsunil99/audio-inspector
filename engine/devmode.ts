/**
 * Stream download rate from the LG TV's Developer Mode shell.
 *
 * Dev mode gives a jailed SSH shell (user "prisoner"). In it the webOS bus and every decoder/audio
 * status file are blocked; what is readable is the kernel's network byte counters. Averaged over
 * 30–60 s while an app plays, that is the rate the TV downloads the stream at: video + audio +
 * subtitles + protocol overhead, for the whole TV. It is a measurement, but not the encoded bitrate,
 * so it is shown as its own value and never as audio or video bitrate.
 */
import type { DevShell, Transport } from './transport'

/** Seconds of samples needed before a rate is shown, and the most kept. */
export const MIN_WINDOW = 30
export const MAX_WINDOW = 60

export interface RxSample { at: number; bytes: number }

export interface RateReading {
  /** bits per second averaged over the window */
  bps: number
  /** seconds the average covers */
  window: number
}

/** Rolling average of a byte counter. Pure: fed samples, no timers. */
export class RateMeter {
  private samples: RxSample[] = []

  reset() {
    this.samples = []
  }

  push(at: number, bytes: number) {
    const last = this.samples[this.samples.length - 1]
    // Counter went backwards (interface reset, Wi-Fi ↔ Ethernet) or time did: start over.
    if (last && (bytes < last.bytes || at <= last.at)) this.samples = []
    this.samples.push({ at, bytes })
    while (this.samples.length > 2 && at - this.samples[1].at >= MAX_WINDOW) this.samples.shift()
  }

  rate(): RateReading | null {
    const s = this.samples
    if (s.length < 2) return null
    const first = s[0], last = s[s.length - 1]
    const window = last.at - first.at
    if (window < MIN_WINDOW) return null
    return { bps: ((last.bytes - first.bytes) * 8) / window, window }
  }
}

export function formatRate(bps: number): string {
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`
  return `${Math.round(bps / 1e3)} kbps`
}

/** Shell loop run on the TV: one line per second, "<epoch> <total rx bytes of wlan0+eth0>". */
export const RX_LOOP =
  'while :; do t=0; for i in wlan0 eth0; do f=/sys/class/net/$i/statistics/rx_bytes; ' +
  '[ -r $f ] && t=$((t+$(cat $f))); done; echo "$(date +%s) $t"; sleep 1; done'

export function parseRxLine(line: string): RxSample | null {
  const m = /^(\d+)\s+(\d+)$/.exec(line.trim())
  return m ? { at: Number(m[1]), bytes: Number(m[2]) } : null
}

export interface StreamRateState {
  /** 'off': no TV address or platform can't SSH. 'unavailable': dev mode not reachable (expired, port closed). */
  status: 'off' | 'connecting' | 'measuring' | 'unavailable'
  reading: RateReading | null
  /** seconds collected so far in the current window */
  collected: number
  error: string | null
}


/** Keeps one long-lived dev-mode shell open and averages the TV's download rate. */
export class StreamRateMonitor {
  private meter = new RateMeter()
  private shell: DevShell | null = null
  private ip: string | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private ctx = ''
  private playing = false
  private firstAt: number | null = null
  state: StreamRateState = { status: 'off', reading: null, collected: 0, error: null }

  private t: Transport
  private onUpdate: () => void

  constructor(t: Transport, onUpdate: () => void) {
    this.t = t
    this.onUpdate = onUpdate
  }

  setIp(ip: string | null) {
    if (ip === this.ip) return
    this.ip = ip
    this.stop()
    if (ip && this.t.devShell) void this.connect()
  }

  /** Measure only while the foreground app plays; a new app or stream starts a fresh window. */
  setContext(key: string, playing: boolean) {
    if (key !== this.ctx || playing !== this.playing) this.clear()
    this.ctx = key
    this.playing = playing
  }

  private clear() {
    this.meter.reset()
    this.firstAt = null
    if (this.state.reading || this.state.collected) this.set({ reading: null, collected: 0 })
  }

  private set(p: Partial<StreamRateState>) {
    this.state = { ...this.state, ...p }
    this.onUpdate()
  }

  private sample(line: string) {
    const s = parseRxLine(line)
    if (!s || !this.playing) return
    this.meter.push(s.at, s.bytes)
    this.firstAt ??= s.at
    const reading = this.meter.rate()
    const collected = Math.min(s.at - this.firstAt, MAX_WINDOW)
    // UI precision: only publish when something visible changes.
    const changed = (reading ? formatRate(reading.bps) : '') !== (this.state.reading ? formatRate(this.state.reading.bps) : '')
    if (changed || (!reading && collected !== this.state.collected)) this.set({ status: 'measuring', reading, collected })
  }

  private async connect() {
    const ip = this.ip
    if (!ip || !this.t.devShell) return
    this.set({ status: 'connecting', error: null })
    try {
      const sh = await this.t.devShell(ip, RX_LOOP, (l) => this.sample(l))
      if (ip !== this.ip) { sh.close(); return }
      this.shell = sh
      this.set({ status: 'measuring' })
      sh.onClose((r) => { this.shell = null; this.fail(r) })
    } catch (e) {
      this.fail(e instanceof Error ? e.message : String(e))
    }
  }

  private fail(reason: string) {
    this.clear()
    this.set({ status: 'unavailable', error: reason })
    if (this.retry) clearTimeout(this.retry)
    this.retry = setTimeout(() => { this.retry = null; void this.connect() }, 60_000)
  }

  stop() {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.shell?.close()
    this.shell = null
    this.meter.reset()
    this.firstAt = null
    this.state = { status: 'off', reading: null, collected: 0, error: null }
  }
}
