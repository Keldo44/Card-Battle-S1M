// Integración por WebSocket: estado en la base de datos + torneo de 2 humanos con sala abierta por el servidor.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { startServer } from './test/server.js'
import { attachRoom } from './net/connection.js'
import { wait } from './test/helpers.js'

let S
beforeAll(async () => { S = await startServer() })
afterAll(() => S.close())

describe('estado y torneo por WebSocket', () => {
  it('saveState se guarda en el servidor y llega en el perfil tras volver a entrar', async () => {
    const a = await S.client(), { token } = await a.register('Estado Ws', 'secret1')
    await a.saveState('survival_progress', 4); await a.saveState('rogue_best', 6)
    const b = await S.client(); const r = await b.request('resume', { token })
    expect(r.profile.state.survival_progress).toBe(4); expect(r.profile.state.rogue_best).toBe(6)
    await expect(a.saveState('nope', 1)).rejects.toThrow('bad_key')
  })
  it('privado entre dos humanos: código → empezar → «Jugar» ambos → el servidor abre la sala → resultado avanza el cuadro', async () => {
    const a = await S.client(), b = await S.client(); await a.register('Anfitrion Uno', 'secret1'); await b.register('Invitado Dos', 'secret1')
    const created = (await a.tourCreate({ kind: 'private', size: 4, fillBots: false })).tournament
    expect(created.code).toMatch(/^[A-Z0-9]{4}$/)
    await b.tourJoin({ code: created.code })
    const t = (await a.tourStart(created.id)).tournament ?? (await a.tourGet(created.id)).tournament
    expect(t.status).toBe('running'); expect(t.size).toBe(2) // sin bots: cuadro de 2 = una Final entre los dos humanos
    const view = (await a.tourGet(created.id)).tournament
    const m = view.mine.match
    let ready = 0, roleA, roleB
    const la = attachRoom(a, { onRole: (r) => { roleA = r }, onReady: () => { ready++ } }), lb = attachRoom(b, { onRole: (r) => { roleB = r }, onReady: () => { ready++ } })
    expect((await a.tourPlay(created.id)).mode).toBe('wait'); expect((await b.tourPlay(created.id)).mode).toBe('wait')
    await wait(300); expect(ready).toBe(2); expect(new Set([roleA, roleB])).toEqual(new Set(['host', 'guest']))
    la.finish(true); lb.finish(false); await wait(300)
    const after = (await a.tourGet(created.id)).tournament
    expect(after.matches.find((x) => x.round === m.round && x.idx === m.idx).winner).not.toBeNull()
    la.close(); lb.close()
  })
})
