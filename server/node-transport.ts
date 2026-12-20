import dgram from 'node:dgram'
import fs from 'node:fs/promises'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { Client } from 'ssh2'
import WebSocket from 'ws'
import type { BinaryResponse, ConfigStore, DevShell, HttpRequest, HttpResponse, SsdpReply, Transport, WsConn } from '../engine/transport'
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

  async devShell(ip: string, command: string, onLine: (line: string) => void): Promise<DevShell> {
    const dev = await webosDevice(ip)
    const privateKey = await fs.readFile(dev.keyPath)
    return new Promise((resolve, reject) => {
      const c = new Client()
      let closeCb: (r: string) => void = () => {}
      let done = false
      const end = (r: string) => { if (!done) { done = true; closeCb(r) } }
      c.on('ready', () => {
        c.exec(command, (err, stream) => {
          if (err) { c.end(); return reject(err) }
          let buf = ''
          stream.on('data', (d: Buffer) => {
            buf += d.toString()
            let i
            while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1) }
          })
          stream.on('close', () => { c.end(); end('command ended') })
          resolve({ close: () => { done = true; c.end() }, onClose: (cb) => { closeCb = cb } })
        })
      })
      c.on('error', (e) => { reject(e); end(e.message) })
      c.on('close', () => end('connection closed'))
      // The key is decrypted in memory with the passphrase the webOS CLI saved; nothing is written.
      c.connect({ host: ip, port: dev.port, username: dev.username, privateKey, passphrase: dev.passphrase,
        readyTimeout: 8000, keepaliveInterval: 15000 })
    })
  },
}

/** LG Developer Mode credentials as saved by `ares-setup-device` (~/.webos/tv/novacom-devices.json). */
async function webosDevice(ip: string) {
  const file = path.join(os.homedir(), '.webos', 'tv', 'novacom-devices.json')
  let list: { host?: string; port?: string | number; username?: string; passphrase?: string; privateKey?: { openSsh?: string } }[]
  try { list = JSON.parse(await fs.readFile(file, 'utf8')) } catch { throw new Error('No webOS CLI device file (run ares-setup-device)') }
  const d = list.find((x) => x.host === ip && x.username === 'prisoner' && x.privateKey?.openSsh)
  if (!d) throw new Error(`No Developer Mode device for ${ip} in the webOS CLI device file`)
  return {
    port: Number(d.port ?? 9922),
    username: 'prisoner',
    passphrase: d.passphrase || undefined,
    keyPath: path.join(os.homedir(), '.ssh', path.basename(d.privateKey!.openSsh!)),
  }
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
