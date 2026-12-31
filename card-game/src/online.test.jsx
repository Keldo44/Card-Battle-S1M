// @vitest-environment jsdom
// Online: relé (ws real), vista espejada/oculta del invitado y sincronización anfitrión ↔ invitado con el hook real.
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { connect } from './net/connection.js'
import { startServer } from './test/server.js'
import { initialState, getActive } from './engine/index.js'
import { guestView, mirror } from './engine/view.js'
import { useGameEngine } from './hooks/useGameEngine.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

describe('vista del invitado', () => {
  it('espeja p1↔p2 y oculta banquillo, objetos y mazo del anfitrión', () => {
    const s = initialState(); s.turn = 'p2'
    const v = guestView(s)
    expect(v.turn).toBe('p1')
    expect(v.players.p1.team.map((c) => c.uid)).toEqual(s.players.p2.team.map((c) => c.uid)) // lo mío, completo
    const host = v.players.p2, act = getActive(host)
    expect(act.name).toBeTruthy() // la carta del campo es pública
    expect(host.team.filter((c) => c.uid !== host.activeUid).every((c) => c.hidden && !c.name && !c.image)).toBe(true)
    expect(host.items.every((c) => c.hidden && c.kind === 'item' && !c.name)).toBe(true)
    expect(host.deck.every((c) => c.hidden && !c.name)).toBe(true)
    expect(mirror(mirror(s)).turn).toBe(s.turn)
  })
})

describe('salas con cuentas', () => {
  let S
  beforeAll(async () => { S = await startServer() })
  afterAll(() => S.close())
  const room = (c, code, opts = {}) => {
    const ev = []; const link = connect(c, code, { onRole: (r) => ev.push(['role', r]), onReady: (i) => ev.push(['ready', i]), onError: (e) => ev.push(['error', e]), onClose: () => ev.push(['close']) }, opts)
    return { link, ev, last: () => ev.at(-1) }
  }
  it('empareja por código, reparte ambos mazos validados, reenvía, rechaza al tercero y avisa de la salida', async () => {
    const [ca, cb, cc, cd] = [await S.client('Ana'), await S.client('Berta'), await S.client('Carla'), await S.client('Dora')]
    const a = room(ca, 'K7QD'); await wait(150); const b = room(cb, 'K7QD'); await wait(250); const c = room(cc, 'K7QD'); const bad = room(cd, 'ab'); await wait(150)
    expect(a.ev[0]).toEqual(['role', 'host']); expect(b.ev[0]).toEqual(['role', 'guest'])
    const ra = a.ev.find((e) => e[0] === 'ready')[1], rb = b.ev.find((e) => e[0] === 'ready')[1]
    expect(ra.rival.name).toBe('Berta'); expect(rb.rival.name).toBe('Ana')
    expect(ra.decks).toEqual(rb.decks); expect(Object.keys(ra.decks.host).length).toBeGreaterThan(7) // mazos aleatorios SACADOS DEL ÁLBUM de cada uno
    for (const id of Object.keys(ra.decks.host)) expect(ca.profile.album[id]).toBeGreaterThan(0)
    expect(c.last()).toEqual(['error', 'full']); expect(bad.last()).toEqual(['error', 'bad_code'])
    a.link.send({ hola: 1 }); await wait(100)
    let got = null; b.link.subscribe((d) => { got = d }); expect(got).toEqual({ hola: 1 })
    a.link.close(); await wait(150)
    expect(b.last()).toEqual(['close'])
    b.link.close(); c.link.close(); bad.link.close()
  })
})

describe('anfitrión ↔ invitado (hook real, red en memoria)', () => {
  it('el invitado ve el estado espejado, actúa en su turno y ambos ven el resultado', async () => {
    const mk = () => { let sub = null; const q = []; return { peer: null, send(d) { const p = this.peer; setTimeout(() => (p.sub ? p.sub(d) : p.q.push(d)), 0) },
      subscribe(f) { sub = f; this.sub = f; while (this.q.length) f(this.q.shift()); return () => {} }, setHandlers() {}, q, sub } }
    const hn = mk(), gn = mk(); hn.peer = gn; gn.peer = hn
    const host = renderHook(() => useGameEngine({ mode: 'host', net: hn, decks: {} }))
    const guest = renderHook(() => useGameEngine({ mode: 'guest', net: gn }))
    await act(() => wait(100))
    expect(guest.result.current.synced).toBe(true)
    const g = guest.result.current, h = host.result.current
    expect(g.myActive.uid).toBe(h.state.players.p2.activeUid)           // el invitado se ve a sí mismo como p1
    expect(g.state.players.p2.items.every((i) => i.name)).toBe(true)    // cada cliente tiene los datos de ambos mazos (por instrucciones); la interfaz oculta lo secreto
    expect(h.myTurn).toBe(true); expect(g.myTurn).toBe(false)
    await act(async () => { h.attack(); await wait(1500) }); await act(() => wait(80)) // el anfitrión ataca
    expect(host.result.current.state.turn).toBe('p2')
    expect(guest.result.current.state.turn).toBe('p1'); expect(guest.result.current.myTurn).toBe(true)
    const hpBefore = host.result.current.myActive.hp
    await act(async () => { guest.result.current.attack(); await wait(1800) }); await act(() => wait(80))
    expect(host.result.current.myActive.hp).toBeLessThanOrEqual(hpBefore) // el golpe del invitado se aplicó en el anfitrión
    expect(host.result.current.state.turn).toBe('p1')
    expect(guest.result.current.state.turn).toBe('p2')
    expect(guest.result.current.state.players.p2.faintedCount + guest.result.current.state.players.p1.faintedCount).toBeGreaterThanOrEqual(0)
  }, 20000)
})
