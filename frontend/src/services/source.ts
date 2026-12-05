/**
 * Where live data comes from:
 *  - Mac (browser): the local server, over REST + WebSocket.
 *  - Phone (Android app): the same engine running inside the app, talking to devices directly.
 */
import { Capacitor } from '@capacitor/core'
import type { AssistantReply, ChatTurn, ScreenStats } from '../../../engine/assistant'
import type { Automations, DiscoverResult, LgAction, Settings, SleepAction, Snapshot, SonosControlKey } from '../types/audio'
import { FORMATS } from '../formats/formatMap'

export type LinkStatus = 'connecting' | 'open' | 'closed'

export interface DataSource {
  kind: 'mac' | 'phone'
  subscribe(onSnap: (s: Snapshot) => void, onLink: (l: LinkStatus) => void): () => void
  settings(): Promise<Settings>
  saveSettings(s: Partial<Settings>): Promise<Settings>
  discover(): Promise<DiscoverResult>
  pairLg(ip: string): Promise<Settings>
  forgetLg(): Promise<Settings>
  logos(): Promise<string[]>
  controlSonos(key: SonosControlKey, value: number | boolean): Promise<void>
  controlLg(action: LgAction, id?: string): Promise<void>
  /** Resolves to something usable as <img src> for an icon the TV serves. */
  icon(url: string): Promise<string>
  automations(): Promise<Automations>
  saveAutomations(a: Automations): Promise<Automations>
  applyPreset(appId: string): Promise<void>
  forgetVolume(appId: string): Promise<void>
  startSleep(minutes: number, action: SleepAction, fade: boolean): Promise<void>
  extendSleep(minutes: number): Promise<void>
  cancelSleep(): Promise<void>
  ask(history: ChatTurn[]): Promise<AssistantReply>
  readStats(base64: string, mime: string): Promise<ScreenStats>
  clearStats(): Promise<void>
  readStatsFromTv(): Promise<ScreenStats>
  watchStats(on: boolean): Promise<void>
  geminiModels(): Promise<string[]>
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail ?? `HTTP ${res.status}`)
  }
  return res.json()
}
const put = (body: unknown) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const post = (body?: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })

const remoteSource: DataSource = {
  kind: 'mac',
  subscribe(onSnap, onLink) {
    let ws: WebSocket | null = null
    let timer: number | undefined
    let ping: number | undefined
    let stopped = false
    let retry = 0
    const connect = () => {
      onLink('connecting')
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/ws`)
      ws.onopen = () => {
        retry = 0
        onLink('open')
        ping = window.setInterval(() => ws?.readyState === 1 && ws.send('ping'), 15000)
      }
      ws.onmessage = (e) => { try { onSnap(JSON.parse(e.data)) } catch { /* malformed frame */ } }
      ws.onclose = () => {
        window.clearInterval(ping)
        onLink('closed')
        if (!stopped) timer = window.setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000))
      }
      ws.onerror = () => ws?.close()
    }
    connect()
    return () => { stopped = true; window.clearTimeout(timer); window.clearInterval(ping); ws?.close() }
  },
  settings: () => fetch('/api/settings').then(json<Settings>),
  saveSettings: (s) => fetch('/api/settings', put(s)).then(json<Settings>),
  discover: () => fetch('/api/discover').then(json<DiscoverResult>),
  pairLg: (ip) => fetch('/api/lg/pair', post({ ip })).then(json<Settings>),
  forgetLg: () => fetch('/api/lg/forget', post()).then(json<Settings>),
  logos: () => fetch('/api/logos').then(json<string[]>).catch(() => []),
  controlSonos: (key, value) => fetch('/api/sonos/control', post({ key, value })).then(json<unknown>).then(() => undefined),
  controlLg: (action, id) => fetch('/api/lg/control', post({ action, id })).then(json<unknown>).then(() => undefined),
  icon: async (url) => `/api/lg/icon?url=${encodeURIComponent(url)}`,
  automations: () => fetch('/api/automations').then(json<Automations>),
  saveAutomations: (a) => fetch('/api/automations', put(a)).then(json<Automations>),
  applyPreset: (appId) => fetch('/api/automations/apply', post({ appId })).then(json<unknown>).then(() => undefined),
  forgetVolume: (appId) => fetch('/api/automations/volume/forget', post({ appId })).then(json<unknown>).then(() => undefined),
  startSleep: (minutes, action, fade) => fetch('/api/sleep', post({ minutes, action, fade })).then(json<unknown>).then(() => undefined),
  extendSleep: (minutes) => fetch('/api/sleep/extend', post({ minutes })).then(json<unknown>).then(() => undefined),
  cancelSleep: () => fetch('/api/sleep', { method: 'DELETE' }).then(json<unknown>).then(() => undefined),
  ask: (history) => fetch('/api/assistant', post({ history })).then(json<AssistantReply>),
  readStats: (image, mime) => fetch('/api/assistant/stats', post({ image, mime })).then(json<ScreenStats>),
  clearStats: () => fetch('/api/assistant/stats', { method: 'DELETE' }).then(json<unknown>).then(() => undefined),
  readStatsFromTv: () => fetch('/api/assistant/stats/tv', post()).then(json<ScreenStats>),
  watchStats: (on) => fetch('/api/assistant/stats/watch', on ? post() : { method: 'DELETE' }).then(json<unknown>).then(() => undefined),
  geminiModels: () => fetch('/api/assistant/models').then(json<string[]>),
}

function localSource(): DataSource {
  // Loaded lazily so the Mac bundle never pulls in the engine.
  const ready = (async () => {
    const [{ Engine }, t] = await Promise.all([import('../../../engine/engine'), import('./capacitor-transport')])
    const engine = new Engine(t.capacitorTransport, t.localStorageStore, 'phone')
    await engine.start()
    return engine
  })()
  return {
    kind: 'phone',
    subscribe(onSnap, onLink) {
      let off: (() => void) | null = null
      let stopped = false
      onLink('connecting')
      ready.then((e) => {
        if (stopped) return
        onLink('open')
        off = e.subscribe(onSnap)
      }, () => onLink('closed'))
      return () => { stopped = true; off?.() }
    },
    settings: () => ready.then((e) => e.settings()),
    saveSettings: (s) => ready.then((e) => e.saveSettings(s)),
    discover: () => ready.then((e) => e.discover()),
    pairLg: (ip) => ready.then((e) => e.pairLg(ip)),
    forgetLg: () => ready.then((e) => e.forgetLg()),
    controlSonos: (key, value) => ready.then((e) => e.controlSonos(key, value)),
    controlLg: (action, id) => ready.then((e) => e.controlLg(action, id)),
    automations: () => ready.then((e) => e.automations()),
    saveAutomations: (a) => ready.then((e) => e.saveAutomations(a)),
    applyPreset: (appId) => ready.then((e) => e.applyPresetNow(appId)),
    forgetVolume: (appId) => ready.then((e) => e.forgetVolume(appId)),
    startSleep: (minutes, action, fade) => ready.then((e) => { e.startSleep(minutes, action, fade) }),
    extendSleep: (minutes) => ready.then((e) => { e.extendSleep(minutes) }),
    cancelSleep: () => ready.then((e) => e.cancelSleep()),
    ask: (history) => ready.then((e) => e.ask(history)),
    readStats: (image, mime) => ready.then((e) => e.readStats(image, mime)),
    clearStats: () => ready.then((e) => e.clearStats()),
    readStatsFromTv: () => ready.then((e) => e.readStatsFromTv()),
    watchStats: (on) => ready.then((e) => (on ? e.startStatsWatch() : e.stopStatsWatch())),
    geminiModels: () => ready.then((e) => e.geminiModels()),
    icon: (url) => ready.then((e) => e.lgIcon(url)).then((r) => `data:${r.contentType};base64,${r.base64}`),
    async logos() {
      // Bundled assets: probe the known names.
      const names = [...new Set(Object.values(FORMATS).map((f) => f.logoFile))]
      const files = names.flatMap((n) => ['svg', 'png', 'webp'].map((x) => `${n}.${x}`))
      const ok = await Promise.all(files.map((f) => fetch(`/logos/${f}`, { method: 'HEAD' }).then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('image'), () => false)))
      return files.filter((_, i) => ok[i])
    },
  }
}

export const source: DataSource = Capacitor.isNativePlatform() ? localSource() : remoteSource
