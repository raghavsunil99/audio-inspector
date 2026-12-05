/**
 * Android transport: native NetBridge plugin (see android/.../NetBridgePlugin.java).
 * The WebView can't do UDP multicast, cross-origin LAN HTTP, or WebSockets to a
 * self-signed TV certificate, so these run natively.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { BinaryResponse, ConfigStore, HttpRequest, HttpResponse, SsdpReply, Transport, WsConn } from '../../../engine/transport'
import type { Config } from '../../../engine/types'

interface NetBridgePlugin {
  http(o: HttpRequest): Promise<HttpResponse>
  ssdp(o: { st: string; timeoutMs: number }): Promise<{ replies: SsdpReply[] }>
  wsOpen(o: { url: string; timeoutMs: number }): Promise<{ id: string }>
  wsSend(o: { id: string; data: string }): Promise<void>
  wsClose(o: { id: string }): Promise<void>
  httpBinary(o: { url: string; timeoutMs: number }): Promise<BinaryResponse>
  udpBroadcast(o: { hex: string; port: number; addresses: string[] }): Promise<void>
  addListener(event: 'wsMessage', cb: (e: { id: string; data: string }) => void): Promise<PluginListenerHandle>
  addListener(event: 'wsClose', cb: (e: { id: string; reason: string }) => void): Promise<PluginListenerHandle>
}

const NetBridge = registerPlugin<NetBridgePlugin>('NetBridge')

const messageHandlers = new Map<string, (t: string) => void>()
const closeHandlers = new Map<string, (r: string) => void>()
let listening = false

async function ensureListeners() {
  if (listening) return
  listening = true
  await NetBridge.addListener('wsMessage', (e) => messageHandlers.get(e.id)?.(e.data))
  await NetBridge.addListener('wsClose', (e) => {
    closeHandlers.get(e.id)?.(e.reason)
    messageHandlers.delete(e.id)
    closeHandlers.delete(e.id)
  })
}

export const capacitorTransport: Transport = {
  http: (req) => NetBridge.http({ method: 'GET', timeoutMs: 5000, ...req }),

  async ssdp(st, timeoutMs) {
    return (await NetBridge.ssdp({ st, timeoutMs })).replies
  },

  binary: (url, timeoutMs) => NetBridge.httpBinary({ url, timeoutMs }),

  udpBroadcast: (hex, port, addresses) => NetBridge.udpBroadcast({ hex, port, addresses }),

  async websocket(url, timeoutMs): Promise<WsConn> {
    await ensureListeners()
    const { id } = await NetBridge.wsOpen({ url, timeoutMs })
    return {
      send: (data) => { void NetBridge.wsSend({ id, data }) },
      close: () => { void NetBridge.wsClose({ id }) },
      onMessage: (cb) => { messageHandlers.set(id, cb) },
      onClose: (cb) => { closeHandlers.set(id, cb) },
    }
  },
}

export const localStorageStore: ConfigStore = {
  async load() {
    try { return JSON.parse(localStorage.getItem('ai.config') ?? '{}') } catch { return {} }
  },
  async save(cfg: Config) {
    localStorage.setItem('ai.config', JSON.stringify(cfg))
  },
}
