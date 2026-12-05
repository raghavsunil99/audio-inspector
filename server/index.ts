/**
 * Audio Inspector Mac server: hosts the shared engine.
 *   REST  /api/*      WebSocket /ws      static dashboard from frontend/dist (production)
 * Binds to 127.0.0.1 only.
 */
import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { Engine } from '../engine/engine'
import { LG_ACTIONS } from '../engine/lg'
import { SONOS_CONTROL_KEYS } from '../engine/sonos'
import type { LgAction, SonosControlKey } from '../engine/types'
import { fileStore, nodeTransport } from './node-transport'

const here = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.AUDIO_INSPECTOR_PORT ?? 8765)
const DIST = path.join(here, '..', 'frontend', 'dist')
const LOGOS = path.join(here, '..', 'frontend', 'public', 'logos')

const engine = new Engine(nodeTransport, fileStore(path.join(here, 'data', 'config.json')), 'mac')

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.ico': 'image/x-icon',
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let data = ''
  for await (const chunk of req) {
    data += chunk
    if (data.length > 12_000_000) throw new Error('Request too large')
  }
  try { return data ? JSON.parse(data) : {} } catch { return {} }
}

async function serveStatic(res: http.ServerResponse, urlPath: string) {
  const safe = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '')
  let file = path.join(DIST, safe)
  if (!file.startsWith(DIST)) return send(res, 403, { detail: 'forbidden' })
  try {
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html')
  } catch {
    file = path.join(DIST, 'index.html') // SPA fallback
  }
  try {
    const body = await fs.readFile(file)
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Dashboard not built. Run `npm run build`, or use `npm run dev`.')
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const p = url.pathname
  // Controls change real devices, so refuse calls made by other websites open in the browser.
  const origin = req.headers.origin
  if (p.startsWith('/api/') && origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return send(res, 403, { detail: 'forbidden origin' })
  }
  try {
    if (p === '/api/sonos/control' && req.method === 'POST') {
      const { key, value } = await readBody(req)
      if (!SONOS_CONTROL_KEYS.includes(key as SonosControlKey) || (typeof value !== 'number' && typeof value !== 'boolean')) {
        return send(res, 400, { detail: 'key and value required' })
      }
      await engine.controlSonos(key as SonosControlKey, value)
      return send(res, 200, { ok: true })
    }
    if (p === '/api/lg/control' && req.method === 'POST') {
      const { action, id } = await readBody(req)
      if (!LG_ACTIONS.includes(action as LgAction) || (id !== undefined && typeof id !== 'string')) {
        return send(res, 400, { detail: 'valid action required' })
      }
      await engine.controlLg(action as LgAction, id as string | undefined)
      return send(res, 200, { ok: true })
    }
    if (p === '/api/lg/icon' && req.method === 'GET') {
      const icon = await engine.lgIcon(url.searchParams.get('url') ?? '')
      res.writeHead(200, { 'Content-Type': icon.contentType, 'Cache-Control': 'max-age=86400' })
      return res.end(Buffer.from(icon.base64, 'base64'))
    }
    if (p === '/api/mark' && req.method === 'POST') {
      const { label } = await readBody(req)
      if (label !== 'ad-start' && label !== 'ad-end') return send(res, 400, { detail: 'label must be ad-start or ad-end' })
      record({ mark: label, ...lastSig })
      return send(res, 200, { ok: true })
    }
    if (p === '/api/events' && req.method === 'GET') {
      const text = await fs.readFile(EVENTS, 'utf8').catch(() => '')
      const lines = text.trim().split('\n').filter(Boolean).slice(-300).map((l) => JSON.parse(l))
      return send(res, 200, lines)
    }
    if (p === '/api/assistant' && req.method === 'POST') {
      const { history } = await readBody(req)
      return send(res, 200, await engine.ask(history as never))
    }
    if (p === '/api/assistant/stats' && req.method === 'POST') {
      const { image, mime } = await readBody(req)
      if (typeof image !== 'string' || typeof mime !== 'string') return send(res, 400, { detail: 'image and mime required' })
      return send(res, 200, await engine.readStats(image, mime))
    }
    if (p === '/api/assistant/stats/tv' && req.method === 'POST') return send(res, 200, await engine.readStatsFromTv())
    if (p === '/api/assistant/stats/watch' && req.method === 'POST') { engine.startStatsWatch(); return send(res, 200, { ok: true }) }
    if (p === '/api/assistant/stats/watch' && req.method === 'DELETE') { engine.stopStatsWatch(); return send(res, 200, { ok: true }) }
    if (p === '/api/assistant/stats' && req.method === 'DELETE') { engine.clearStats(); return send(res, 200, { ok: true }) }
    if (p === '/api/assistant/models' && req.method === 'GET') return send(res, 200, await engine.geminiModels())
    if (p === '/api/sleep' && req.method === 'POST') {
      const { minutes, action, fade } = await readBody(req)
      return send(res, 200, engine.startSleep(Number(minutes), action as 'tv-off' | 'screen-off', fade === true))
    }
    if (p === '/api/sleep/extend' && req.method === 'POST') {
      const { minutes } = await readBody(req)
      return send(res, 200, engine.extendSleep(Number(minutes)))
    }
    if (p === '/api/sleep' && req.method === 'DELETE') { engine.cancelSleep(); return send(res, 200, { ok: true }) }
    if (p === '/api/automations/volume/forget' && req.method === 'POST') {
      const { appId } = await readBody(req)
      if (typeof appId !== 'string') return send(res, 400, { detail: 'appId required' })
      engine.forgetVolume(appId)
      return send(res, 200, { ok: true })
    }
    if (p === '/api/automations' && req.method === 'GET') return send(res, 200, engine.automations())
    if (p === '/api/automations' && req.method === 'PUT') return send(res, 200, await engine.saveAutomations(await readBody(req)))
    if (p === '/api/automations/apply' && req.method === 'POST') {
      const { appId } = await readBody(req)
      if (typeof appId !== 'string') return send(res, 400, { detail: 'appId required' })
      engine.applyPresetNow(appId)
      return send(res, 200, { ok: true })
    }
    if (p === '/api/state' && req.method === 'GET') return send(res, 200, engine.snapshot())
    if (p === '/api/settings' && req.method === 'GET') return send(res, 200, engine.settings())
    if (p === '/api/settings' && req.method === 'PUT') return send(res, 200, await engine.saveSettings(await readBody(req)))
    if (p === '/api/discover' && req.method === 'GET') return send(res, 200, await engine.discover())
    if (p === '/api/lg/pair' && req.method === 'POST') {
      const { ip } = await readBody(req)
      if (typeof ip !== 'string' || !ip) return send(res, 400, { detail: 'ip required' })
      return send(res, 200, await engine.pairLg(ip))
    }
    if (p === '/api/lg/forget' && req.method === 'POST') return send(res, 200, await engine.forgetLg())
    if (p === '/api/logos' && req.method === 'GET') {
      const files = await fs.readdir(LOGOS).catch(() => [])
      return send(res, 200, files.filter((f) => /\.(svg|png|webp)$/i.test(f)).sort())
    }
    if (p.startsWith('/api/')) return send(res, 404, { detail: 'not found' })
    return serveStatic(res, p)
  } catch (e) {
    return send(res, 400, { detail: (e as Error).message })
  }
})

// ---- Signal recorder -------------------------------------------------------------
// Logs every change of the signals that might reveal an ad break, plus the user's own
// "ad started / ad ended" marks, so ad detection can be built from real observations.
const EVENTS = path.join(here, 'data', 'events.jsonl')
let lastSig: Record<string, unknown> = {}
function record(entry: Record<string, unknown>) {
  void fs.appendFile(EVENTS, JSON.stringify({ t: new Date().toISOString(), ...entry }) + '\n').catch(() => {})
}
engine.subscribe((s) => {
  const lg = s.devices.lg
  const sig: Record<string, unknown> = {
    format: s.devices.sonos.status === 'connected' ? s.audio.formatLabel.value : null,
    app: lg.appId ?? null,
    playState: lg.playState ?? null,
    mediaId: lg.mediaId ?? null,
    pictureMode: lg.pictureMode ?? null,
    muted: s.devices.sonos.sound?.muted ?? null,
  }
  for (const k of Object.keys(sig)) {
    if (sig[k] !== lastSig[k] && lastSig[k] !== undefined) record({ change: k, from: lastSig[k], to: sig[k], app: sig.app })
  }
  lastSig = sig
})

const wss = new WebSocketServer({ server, path: '/ws' })
wss.on('connection', (ws) => {
  const off = engine.subscribe((snap) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(snap)))
  ws.on('close', off)
  ws.on('message', () => { /* client keepalive */ })
})

await engine.start()
server.listen(PORT, '127.0.0.1', () => console.log(`Audio Inspector server on http://127.0.0.1:${PORT}`))
