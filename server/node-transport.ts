import dgram from 'node:dgram'
import fs from 'node:fs/promises'
import https from 'node:https'
import path from 'node:path'
import WebSocket from 'ws'
import type { BinaryResponse, ConfigStore, HttpRequest, HttpResponse, SsdpReply, Transport, WsConn } from '../engine/transport'
import type { Config } from '../engine/types'

export const nodeTransport: Transport = {
  async http(req: HttpRequest): Promise<HttpResponse> {
    const res = await fetch(req.url, {
      method: req.method ?? 'GET',
      headers: req.headers,
      body: req.body,
      signal: AbortSignal.timeout(req.timeoutMs ?? 5000),
    })
    return { status: res.status, body: await res.text() }
  },

  ssdp(st: string, timeoutMs: number): Promise<SsdpReply[]> {
    return new Promise((resolve) => {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true })
      const out: SsdpReply[] = []
      sock.on('message', (buf, rinfo) => {
        const headers: Record<string, string> = {}
        for (const line of buf.toString().split(/\r?\n/).slice(1)) {
          const i = line.indexOf(':')
          if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim()
        }
        out.push({ ip: rinfo.address, headers })
      })
      sock.on('error', () => { sock.close(); resolve(out) })
      sock.bind(0, () => {
        const msg = Buffer.from(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`)
        sock.send(msg, 1900, '239.255.255.250')
        setTimeout(() => sock.send(msg, 1900, '239.255.255.250'), 400)
      })
      setTimeout(() => { try { sock.close() } catch { /* closed */ } resolve(out) }, timeoutMs)
    })
  },

  websocket(url: string, timeoutMs: number): Promise<WsConn> {
    return new Promise((resolve, reject) => {
      // LAN TV with a self-signed certificate: verification is skipped for this socket only.
      const ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: timeoutMs })
      let onClose: (r: string) => void = () => {}
      ws.once('open', () => resolve({
        send: (t) => ws.send(t),
        close: () => ws.close(),
        onMessage: (cb) => ws.on('message', (d) => cb(d.toString())),
        onClose: (cb) => { onClose = cb },
      }))
      ws.once('error', (e) => reject(e))
      ws.on('close', (code, reason) => onClose(`${code} ${reason.toString()}`.trim()))
      // keep NAT/TV from dropping idle sockets
      const ping = setInterval(() => ws.readyState === ws.OPEN && ws.ping(), 10000)
      ws.on('close', () => clearInterval(ping))
    })
  },

  binary(url: string, timeoutMs: number): Promise<BinaryResponse> {
    return new Promise((resolve, reject) => {
      // LAN TV with a self-signed certificate (the engine only passes the paired TV's URLs).
      const req = https.get(url, { rejectUnauthorized: false, timeout: timeoutMs }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => resolve({
          status: res.statusCode ?? 0,
          contentType: String(res.headers['content-type'] ?? 'application/octet-stream'),
          base64: Buffer.concat(chunks).toString('base64'),
        }))
      })
      req.on('timeout', () => req.destroy(new Error('timeout')))
      req.on('error', reject)
    })
  },

  udpBroadcast(hex: string, port: number, addresses: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const sock = dgram.createSocket('udp4')
      const data = Buffer.from(hex, 'hex')
      sock.on('error', (e) => { try { sock.close() } catch { /* closed */ } reject(e) })
      sock.bind(0, () => {
        sock.setBroadcast(true)
        let left = addresses.length
        if (!left) { sock.close(); return resolve() }
        for (const a of addresses) sock.send(data, port, a, () => { if (--left === 0) { sock.close(); resolve() } })
      })
    })
  },
}

export function fileStore(file: string): ConfigStore {
  return {
    async load() {
      try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch { return {} }
    },
    async save(cfg: Config) {
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(file, JSON.stringify(cfg, null, 2))
    },
  }
}
