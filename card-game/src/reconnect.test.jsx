// @vitest-environment jsdom
// Cara o cruz, reconexión (suspender/recargar sin cancelar la partida) e inactividad con cuenta atrás.
import { describe, it, expect, afterAll } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { startServer } from './test/server.js'
import { ServerClient } from './net/server.js'
import { connect, attachRoom } from './net/connection.js'
import { useGameEngine } from './hooks/useGameEngine.js'
import { initialState } from './engine/index.js'
import { mirror, hashState } from './engine/view.js'
import { flipFirst } from './ui/coin.js'
import { wait } from './test/helpers.js'

describe('cara o cruz', () => {
  it('flipFirst: 50 % para cada lado y el motor respeta quién abre (también en el marco espejado)', () => {
    expect(flipFirst(() => 0.1)).toBe('p1'); expect(flipFirst(() => 0.9)).toBe('p2')
    const s = initialState({}, { first: 'p2' })
    expect(s.turn).toBe('p2'); expect(s.first).toBe('p2'); expect(mirror(s).turn).toBe('p1'); expect(mirror(s).first).toBe('p1')
    expect(initialState().turn).toBe('p1') // sin opción: como siempre
  })
  it('con coin:true el hook queda ocupado hasta que acaba la moneda (la IA que abre espera)', async () => {
    const r = renderHook(() => useGameEngine({ mode: 'ai', decks: {}, coin: true }))
    expect(r.result.current.toss).toBeTruthy(); expect(r.result.current.busy).toBe(true); expect(r.result.current.myTurn).toBe(false)
    const first = r.result.current.toss.first
    act(() => r.result.current.endToss())
    expect(r.result.current.toss).toBeNull(); expect(r.result.current.busy).toBe(false)
    expect(r.result.current.state.turn).toBe(first)
  })
})

describe('reconexión e inactividad (servidor real)', () => {
  let S
  afterAll(() => S?.close())
  const pair = async (idle) => {
    S = await startServer({ idle })
    const mk = async (name) => { const c = new ServerClient({ storageKey: null, url: S.url, reconnect: false }); c.start(); for (let i = 0; i < 100 && c.snap.status !== 'online'; i++) await wait(20); await c.register(name, 'secret1'); return c }
    const [ca, cb] = [await mk('Ana'), await mk('Berta')], ev = { a: [], b: [] }
    const la = connect(ca, 'RC01', { onReady: () => ev.a.push('ready'), onAway: (v) => ev.a.push(['away', v]), onClose: () => ev.a.push('close'), onIdle: (m) => ev.a.push(['idle', m.who, m.left]) })
    await wait(120)
    const lb = connect(cb, 'RC01', { onReady: () => ev.b.push('ready'), onAway: (v) => ev.b.push(['away', v]), onClose: () => ev.b.push('close'), onIdle: (m) => ev.b.push(['idle', m.who, m.left]) })
    await wait(300)
    return { ca, cb, la, lb, ev }
  }
  it('si se corta la conexión de uno, la partida NO se cancela; al volver con su cuenta el servidor lo devuelve a ella con los mazos y el estado de copia', async () => {
    const { ca, cb, la, lb, ev } = await pair({ MS: 60_000, WARN_MS: 10_000, TICK_MS: 50 })
    expect(ev.a).toContain('ready'); expect(ev.b).toContain('ready')
    la.snap(3, { marca: 'copia' }) // la copia de seguridad la sube el anfitrión
    await wait(80)
    ca.ws.close(); await wait(250) // la pantalla del anfitrión se apaga / recarga
    expect(ev.b).not.toContain('close'); expect(ev.b).toContainEqual(['away', true]) // el rival ve «desconectado», no «se retiró»
    expect(S.wss.accounts && cb.snap.matchResult).toBeNull()
    const back = new ServerClient({ storageKey: null, url: S.url, reconnect: false }); back.start()
    for (let i = 0; i < 100 && back.snap.status !== 'online'; i++) await wait(20)
    await back.login('Ana', 'secret1'); await wait(150)
    const m = back.snap.resumeMatch
    expect(m).toMatchObject({ role: 'host', code: expect.any(String), rival: { name: 'Berta' } }); expect(m.decks.host).toBeTruthy(); expect(m.decks.guest).toBeTruthy()
    expect(m.snap).toMatchObject({ seq: 3, state: { marca: 'copia' } })
    expect(ev.b).toContainEqual(['away', false])
    // la sala recuperada vuelve a retransmitir
    const got = []; const link = attachRoom(back, {}, { live: true, snap: m.snap }); link.subscribe((d) => got.push(d)); back.consumeResume()
    lb.send({ t: 'hola' }); await wait(150); expect(got).toContainEqual({ t: 'hola' })
    link.close(); await wait(150); expect(cb.snap.matchResult).toMatchObject({ won: true }) // retirarse SÍ la cancela (gana el otro; <30 s no hay monedas: too_short)
    back.dispose(); ca.dispose(); cb.dispose()
  }, 20000)

  it('sin tocar nada pierde: cuenta atrás para los DOS en los últimos segundos y gana el que sí estaba activo', async () => {
    S?.close(); const { ca, cb, la, lb, ev } = await pair({ MS: 1200, WARN_MS: 700, TICK_MS: 50 })
    const keep = setInterval(() => lb.active(), 200) // Berta sigue tocando
    await wait(900)
    expect(ev.a.some((e) => e[0] === 'idle' && e[1] === 'host')).toBe(true); expect(ev.b.some((e) => e[0] === 'idle' && e[1] === 'host')).toBe(true) // los dos ven que el inactivo es el anfitrión
    la.active(); await wait(150); expect(ev.a.at(-1)).toEqual(['idle', null, undefined]) // un toque apaga la alarma
    await wait(1700) // vuelve a quedarse quieta hasta que se agota
    clearInterval(keep)
    expect(cb.snap.matchResult).toMatchObject({ won: true }); expect(['idle', 'too_short']).toContain(cb.snap.matchResult.reason); expect(ca.snap.matchResult).toMatchObject({ won: false })
    ca.dispose(); cb.dispose()
  }, 20000)
})
