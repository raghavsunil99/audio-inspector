/**
 * Platform network primitives. The engine only talks to devices through this,
 * so it runs unchanged in Node (Mac server) and in the Android app (native plugin).
 */
import type { Config } from './types'

export interface HttpRequest {
  url: string
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export interface HttpResponse {
  status: number
  body: string
}

export interface SsdpReply {
  ip: string
  headers: Record<string, string> // lower-cased keys
}

export interface WsConn {
  send(text: string): void
  close(): void
  onMessage(cb: (text: string) => void): void
  onClose(cb: (reason: string) => void): void
}

export interface BinaryResponse {
  status: number
  contentType: string
  base64: string
}

export interface Transport {
  http(req: HttpRequest): Promise<HttpResponse>
  ssdp(searchTarget: string, timeoutMs: number): Promise<SsdpReply[]>
  /** WebSocket to a LAN device. The LG TV uses a self-signed certificate, so it is not verified. */
  websocket(url: string, timeoutMs: number): Promise<WsConn>
  /** GET a small binary file (app icon) from a LAN device over HTTPS with a self-signed certificate. */
  binary(url: string, timeoutMs: number): Promise<BinaryResponse>
  /** Send one UDP datagram (hex payload) to each address. Used for Wake-on-LAN. */
  udpBroadcast(hex: string, port: number, addresses: string[]): Promise<void>
  /**
   * Optional (Mac only): run a command in the LG TV's Developer Mode shell and stream its output
   * lines. Credentials come from the webOS CLI's own device file, never from the engine.
   */
  devShell?(ip: string, command: string, onLine: (line: string) => void): Promise<DevShell>
}

export interface DevShell {
  close(): void
  onClose(cb: (reason: string) => void): void
}

export interface ConfigStore {
  load(): Promise<Partial<Config>>
  save(cfg: Config): Promise<void>
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
export const now = () => Date.now() / 1000

export function withTimeout<T>(p: Promise<T>, ms: number, what = 'operation'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}
