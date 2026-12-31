// @vitest-environment jsdom
// Online por INSTRUCCIONES: dos clientes reales (hook completo) por un relé real; solo viajan acciones, y ambos terminan con el mismo estado.
import { it, expect, afterAll } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { startServer } from './test/server.js'
import { connect } from './net/connection.js'
import { useGameEngine } from './hooks/useGameEngine.js'
import { hashState, mirror } from './engine/view.js'
import { initialState, reducer, getActor, handOf } from './engine/index.js'
import { aiPick } from './engine/ai.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let S
afterAll(() => S?.close())

it('el motor es simétrico: la misma instrucción da el mismo resultado vista desde cualquiera de los dos marcos (80 partidas)', () => {
  for (let g = 0; g < 80; g++) {
    let a = initialState(), b = mirror(a)
    for (let i = 0; i < 400 && !a.winner; i++) {
      const side = getActor(a), pick = aiPick(a, side, g % 5), rand = Array.from({ length: 24 }, Math.random), act = { ...pick, rand, key: i }
      const sideB = side === 'p1' ? 'p2' : 'p1'; void sideB
      a = reducer(a, act); b = reducer(b, act)
      expect(hashState(b, false), `partida ${g} acción ${i} ${act.type}`).toBe(hashState(a, true))
    }
  }
})

it('dos clientes por el relé: solo viajan instrucciones y quedan sincronizados', async () => {
  S = await startServer()
  const [ca, cb] = [await S.client('Ana'), await S.client('Berta')]
  const wire = []
  const mk = (c) => { let role = null; const link = connect(c, 'ZZ99', { onRole: (r) => { role = r } }); const orig = link.send; link.send = (d) => { wire.push(d.t); orig(d) }; return { link, role: () => role } }
  const A = mk(ca); await wait(150); const B = mk(cb); await wait(400)
  expect(A.role()).toBe('host'); expect(B.role()).toBe('guest')
  const host = renderHook(() => useGameEngine({ mode: 'host', net: A.link, decks: {} }))
  const guest = renderHook(() => useGameEngine({ mode: 'guest', net: B.link, decks: {} }))
  await act(async () => { await wait(600) })
  expect(host.result.current.synced && guest.result.current.synced).toBe(true) // el invitado SÍ carga el tablero
  for (let i = 0; i < 12; i++) {
    await act(async () => { await wait(1500) })
    const turnOwner = host.result.current.myTurn || host.result.current.mustSwap ? host : guest
    const r = turnOwner.result.current
    await act(async () => { if (r.mustSwap) r.swap(handOf(r.state.players.p1)[0].uid); else if (i % 4 === 3) r.defend(); else r.attack() })
  }
  await act(async () => { await wait(2500) })
  expect(hashState(guest.result.current.state, false)).toBe(hashState(host.result.current.state, true))
  expect(host.result.current.state.players.p1.hp).toBe(guest.result.current.state.players.p2.hp)
  // por la red: acciones, huellas y UN reparto; nunca estados por acción
  expect(wire.filter((t) => t === 'act').length).toBeGreaterThan(5); expect(wire.filter((t) => t === 'init').length).toBeLessThanOrEqual(2); expect(wire).not.toContain('state')
}, 60000)
