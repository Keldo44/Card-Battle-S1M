// @vitest-environment jsdom
// Bloque 2: reloj de turno, auto-paso sin jugadas, sin doble pase y fogonazo de eficacia.
import { describe, it, expect, vi, afterEach, afterAll } from 'vitest'
import { render, renderHook, act, cleanup, fireEvent } from '@testing-library/react'
import { initialState, reducer, getActive, handOf } from './engine/index.js'
import { hasOptions, timeoutAction, TURN } from './engine/turn.js'
import { hashState } from './engine/view.js'
import { addStatus } from './engine/statusEffects.js'
import { useTurnTimer } from './hooks/useTurnTimer.js'
import { useGameEngine } from './hooks/useGameEngine.js'
import EfficacyOutline, { flashCards, clearFlash, FLASH_MS } from './ui/efficacyFlash.jsx'
import { startServer } from './test/server.js'
import { connect } from './net/connection.js'

afterEach(() => { cleanup(); clearFlash(); vi.useRealTimers() })

/** p1 aturdido, con los objetos y el banquillo que se pidan. */
const stunned = ({ items = false, bench = false } = {}) => {
  const s = initialState(), p = s.players.p1
  const team = p.team.filter((c) => bench || c.uid === p.activeUid).map((c) => (c.uid === p.activeUid ? addStatus(c, { id: 'stun', turns: 2 }) : c))
  return { ...s, players: { ...s.players, p1: { ...p, team, items: items ? p.items : [] } } }
}

describe('motor', () => {
  it('solo pasa solo cuando no hay ni ataque, ni cambio, ni objeto', () => {
    expect(hasOptions(initialState(), 'p1')).toBe(true)
    expect(hasOptions(stunned(), 'p1')).toBe(false)
    expect(hasOptions(stunned({ bench: true }), 'p1')).toBe(true) // puede cambiar
    const s = stunned({ items: true }); expect(s.players.p1.items.length).toBeGreaterThan(0); expect(hasOptions(s, 'p1')).toBe(true) // puede usar objeto
  })
  it('TIMEOUT repetido o atrasado no pasa dos veces', () => {
    const s = initialState(), a = timeoutAction(s, 'p1'), t = reducer(s, a)
    expect(t.turn).toBe('p2'); expect(t.turnSeq).toBe(1)
    expect(reducer(t, a)).toBe(t)
  })
  it('TIMEOUT gasta todas las acciones extra', () => {
    const s = { ...initialState(), actionsLeft: 2 }
    expect(reducer(s, timeoutAction(s, 'p1')).turn).toBe('p2')
  })
  it('con carta caída pendiente, al agotarse entra la de más vida', () => {
    const s = { ...initialState(), pendingSwap: 'p1' }, a = timeoutAction(s, 'p1')
    expect(a.type).toBe('SWAP'); expect(reducer(s, a).players.p1.activeUid).toBe(a.uid)
    expect(handOf(s.players.p1).every((c) => c.hp <= s.players.p1.team.find((x) => x.uid === a.uid).hp)).toBe(true)
    expect(getActive(reducer(s, a).players.p1).uid).toBe(a.uid)
  })
})

describe('reloj', () => {
  const fake = (state) => ({ state, synced: true, busy: false, toss: null, autoPlay: vi.fn(() => true), sendClock: vi.fn() })
  const run = (game, opts) => renderHook(() => useTurnTimer(game, { enabled: true, ...opts }))
  const tick = (ms) => act(() => { vi.advanceTimersByTime(ms) })

  it('30 s callado, 10 s de cuenta atrás y pasa una sola vez; tocar reinicia', () => {
    vi.useFakeTimers()
    const game = fake(initialState()), h = run(game)
    tick(TURN.IDLE_MS - 500); expect(h.result.current.secs).toBe(null)
    tick(3000); expect(h.result.current.secs).toBeLessThanOrEqual(10)
    act(() => { fireEvent.pointerDown(window) }); expect(h.result.current.secs).toBe(null)
    tick(TURN.IDLE_MS + TURN.COUNTDOWN_MS + 2000)
    expect(game.autoPlay).toHaveBeenCalledTimes(1); expect(game.autoPlay.mock.calls[0][0].type).toBe('TIMEOUT'); expect(h.result.current.afk).toBe(true)
  })
  it('mover el ratón no cuenta; en pausa o con la red caída no corre', () => {
    vi.useFakeTimers()
    const a = fake(initialState()); run(a, { paused: true })
    const b = fake(initialState()); run(b, { linkRef: { current: true }, online: true })
    tick(60_000); expect(a.autoPlay).not.toHaveBeenCalled(); expect(b.autoPlay).not.toHaveBeenCalled()
    cleanup()
    const c = fake(initialState()); run(c); tick(20_000); fireEvent.pointerMove(window); tick(21_000); expect(c.autoPlay).toHaveBeenCalledTimes(1)
  })
  it('sin jugadas pasa casi al instante; con cambio u objeto, no', () => {
    vi.useFakeTimers()
    const a = fake(stunned()); run(a); tick(TURN.AUTOPASS_MS + 50); expect(a.autoPlay.mock.calls[0][0].type).toBe('PASS')
    cleanup()
    const b = fake(stunned({ items: true })), c = fake(stunned({ bench: true })); run(b); run(c); tick(5000)
    expect(b.autoPlay).not.toHaveBeenCalled(); expect(c.autoPlay).not.toHaveBeenCalled()
  })
})

describe('fogonazo', () => {
  it('ilumina solo las implicadas, no captura clics y se apaga solo', () => {
    vi.useFakeTimers()
    const r = render(<><EfficacyOutline uid="a" /><EfficacyOutline uid="b" /><EfficacyOutline uid="c" /></>)
    act(() => flashCards(['a', 'b'], 2))
    const lit = r.getAllByTestId('efficacy-flash'); expect(lit).toHaveLength(2)
    expect(lit[0].dataset.kind).toBe('strong'); expect(lit[0].className).toContain('pointer-events-none')
    act(() => { vi.advanceTimersByTime(FLASH_MS + 10) }); expect(r.queryByTestId('efficacy-flash')).toBeNull()
    act(() => flashCards(['a'], 0)); expect(r.queryByTestId('efficacy-flash')).toBeNull()
  })
})

describe('online', () => {
  let S
  afterAll(() => S?.close())
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  it('el auto-paso llega a los dos clientes, una vez, marcado como automático', async () => {
    S = await startServer()
    const [ca, cb] = [await S.client('Ana'), await S.client('Berta')]
    const A = connect(ca, 'TC01', {}); await wait(150); const B = connect(cb, 'TC01', {}); await wait(400)
    const host = renderHook(() => useGameEngine({ mode: 'host', net: A, decks: {} }))
    const guest = renderHook(() => useGameEngine({ mode: 'guest', net: B, decks: {} }))
    await act(async () => { await wait(600) })
    const sent = []; const orig = A.send; A.send = (d) => { sent.push(d); orig(d) }
    const a = timeoutAction(host.result.current.state, 'p1')
    await act(async () => { expect(host.result.current.autoPlay(a)).toBe(true); expect(host.result.current.autoPlay(a)).toBe(false); await wait(1200) })
    expect(sent.filter((m) => m.t === 'act')).toHaveLength(1); expect(sent[0].action.auto).toBe(true)
    expect(guest.result.current.state.turnSeq).toBe(1); expect(guest.result.current.myTurn).toBe(true)
    expect(hashState(guest.result.current.state, false)).toBe(hashState(host.result.current.state, true))
  }, 20000)
  it('el servidor no cuenta las órdenes automáticas como actividad (el abandono sigue funcionando)', async () => {
    const T = await startServer({ idle: { MS: 900, WARN_MS: 400, TICK_MS: 100 } })
    const [ca, cb] = [await T.client('Carla'), await T.client('Dora')]
    const A = connect(ca, 'TC02', {}); await wait(150); const B = connect(cb, 'TC02', {}); await wait(200)
    const keep = setInterval(() => { A.send({ t: 'act', n: 1, action: { type: 'PASS', auto: true } }); B.active() }, 150)
    await wait(1800); clearInterval(keep)
    expect(ca.snap.matchResult).toMatchObject({ won: false }); expect(cb.snap.matchResult).toMatchObject({ won: true })
    await T.close()
  }, 20000)

})

