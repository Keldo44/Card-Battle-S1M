// Servidor real en memoria para pruebas (solo Node).
import http from 'node:http'
import { WebSocket } from 'ws'
import { vi } from 'vitest'
import { ServerClient } from '../net/server.js'
import { attachRelay } from '../../server/relay.js'
import { Store } from '../../server/store.js'
import { LIMITS } from '../../server/config.js'
import { wait } from './helpers.js'

/** Servidor real (puerto libre, base de datos en memoria) + helpers para crear clientes reales conectados. */
export async function startServer({ idle } = {}) {
  const httpServer = http.createServer(), store = new Store(null)
  const wss = attachRelay(httpServer, { store, limits: { ...LIMITS, registers: 100000 }, ...(idle ? { idle } : {}) })
  await new Promise((r) => httpServer.listen(0, r))
  const url = `ws://localhost:${httpServer.address().port}/ws`
  vi.stubGlobal('WebSocket', WebSocket)
  const clients = []
  const client = async (name) => {
    const c = new ServerClient({ storageKey: null, url, reconnect: false }); clients.push(c); c.start()
    for (let i = 0; i < 100 && c.snap.status !== 'online'; i++) await wait(20)
    if (name) await c.register(name, 'secret1')
    return c
  }
  const close = async () => { clients.forEach((c) => c.dispose()); for (const w of wss.clients) w.terminate(); wss.close(); await new Promise((r) => httpServer.close(r)) }
  return { wss, store, accounts: wss.accounts, url, client, close }
}

/** Adelanta el reloj del servidor (Date.now) para probar duraciones sin esperar. */
export function fastForward() {
  const real = Date.now.bind(Date); let off = 0
  const spy = vi.spyOn(Date, 'now').mockImplementation(() => real() + off)
  return { add: (secs) => { off += secs * 1000 }, restore: () => spy.mockRestore() }
}
