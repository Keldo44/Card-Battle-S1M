// @vitest-environment jsdom
// Cola / preselección de acción (engine/queue.js + hooks/useGameEngine.js): se guarda fuera de tu momento, se puede cambiar, se bloquea en el margen y se revalida al ejecutarla.
import { describe, it, expect } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useGameEngine } from './hooks/useGameEngine.js'
import { initialState, getActive } from './engine/index.js'
import { QUEUE_LOCK_MS, validateAction, describeAction, OPTION_OF } from './engine/queue.js'

const opts = { timeout: 9000, interval: 25 }
const hasDefend = (r) => getActive(r.current.state.players.p1).statuses.some((s) => s.id === 'defend')

describe('engine/queue: validateAction', () => {
  it('el margen de bloqueo es una constante clara (250 ms) y cada acción tiene su opción de menú', () => {
    expect(QUEUE_LOCK_MS).toBe(250); expect(OPTION_OF.ATTACK).toBe('attack'); expect(OPTION_OF.ITEM).toBe('item')
  })
  it('atacar/defender/habilidad se rechazan si la carta no puede actuar (aturdida) o solo hay objetos', () => {
    const s = initialState({}), me = getActive(s.players.p1)
    expect(validateAction(s, 'p1', { type: 'ATTACK' })).toBeNull(); expect(validateAction(s, 'p1', { type: 'DEFEND' })).toBeNull()
    const stunned = { ...s, players: { ...s.players, p1: { ...s.players.p1, team: s.players.p1.team.map((c) => (c.uid === me.uid ? { ...c, statuses: [{ id: 'stun', turns: 1 }] } : c)) } } }
    expect(validateAction(stunned, 'p1', { type: 'ATTACK' })).toMatch(/no puede actuar/); expect(validateAction(stunned, 'p1', { type: 'PASS' })).toBeNull()
    expect(validateAction({ ...s, itemsOnly: true }, 'p1', { type: 'DEFEND' })).toBeTruthy()
    expect(validateAction({ ...s, winner: 'p2' }, 'p1', { type: 'ATTACK' })).toMatch(/terminado/)
  })
  it('objeto y cambio: la carta tiene que seguir en tu mano; el cambio exige más de la mitad de vida', () => {
    const s = initialState({}), p = s.players.p1
    expect(validateAction(s, 'p1', { type: 'ITEM', uid: 'no-existe' })).toMatch(/ya no está/)
    expect(validateAction(s, 'p1', { type: 'SWAP', uid: 'no-existe' })).toMatch(/ya no está/)
    const bench = p.team.find((c) => c.uid !== p.activeUid)
    expect(validateAction(s, 'p1', { type: 'SWAP', uid: bench.uid })).toBeNull()
    const hurt = { ...s, players: { ...s.players, p1: { ...p, team: p.team.map((c) => (c.uid === p.activeUid ? { ...c, hp: 1 } : c)) } } }
    expect(validateAction(hurt, 'p1', { type: 'SWAP', uid: bench.uid })).toMatch(/mitad de vida/)
    const it0 = p.items[0]; if (it0) expect(describeAction(s, 'p1', { type: 'ITEM', uid: it0.uid }).label).toContain(it0.name)
  })
})

describe('useGameEngine: acción en cola', () => {
  it('mientras tu carta anima (no es tu momento) puedes elegir: queda en cola, se puede CAMBIAR y se ejecuta sola al llegar tu turno', async () => {
    const { result } = renderHook(() => useGameEngine({ mode: 'ai', aiLevel: 0 }))
    expect(result.current.canIssue).toBe(true); expect(result.current.queued).toBeNull()
    act(() => { result.current.attack() })                       // acción real: ahora hay animación
    await waitFor(() => expect(result.current.busy).toBe(true))
    expect(result.current.myTurn).toBe(false); expect(result.current.canIssue).toBe(true) // aun así puedes preseleccionar
    act(() => { result.current.defend() })
    expect(result.current.queued).toMatchObject({ label: 'Defender' }); expect(hasDefend(result)).toBe(false) // guardada, NO ejecutada
    act(() => { result.current.attack() })                       // corrección: sustituye a la anterior
    expect(result.current.queued).toMatchObject({ label: 'Atacar' })
    act(() => { result.current.defend() }); expect(result.current.queued).toMatchObject({ label: 'Defender' })
    await waitFor(() => expect(result.current.queued).toBeNull(), opts) // la IA juega y, en cuanto vuelve el turno, se ejecuta lo guardado
    await waitFor(() => expect(hasDefend(result)).toBe(true), opts)
    expect(result.current.state.log.some((l) => /defiend|Defend/i.test(l)) || hasDefend(result)).toBe(true)
  }, 20000)

  it('cancelar la cola la deja vacía; sin nada guardado, no se ejecuta nada', async () => {
    const { result } = renderHook(() => useGameEngine({ mode: 'ai', aiLevel: 0 }))
    act(() => { result.current.attack() }); await waitFor(() => expect(result.current.busy).toBe(true))
    act(() => { result.current.defend() }); expect(result.current.queued).not.toBeNull()
    act(() => { result.current.cancelQueue() }); expect(result.current.queued).toBeNull()
  }, 15000)

  it('MARGEN DE BLOQUEO: dentro de lockMs la acción guardada ya no se puede cambiar ni cancelar (y se avisa)', async () => {
    const { result } = renderHook(() => useGameEngine({ mode: 'ai', aiLevel: 0, lockMs: 100000 })) // margen enorme: se bloquea en cuanto empieza la jugada rival
    act(() => { result.current.attack() })
    await waitFor(() => expect(result.current.state.turn).toBe('p2'), opts)
    await waitFor(() => expect(result.current.busy).toBe(false)) // la IA «piensa»
    act(() => { result.current.defend() }); expect(result.current.queued).toMatchObject({ label: 'Defender' })
    await waitFor(() => expect(result.current.queueLocked).toBe(true), opts) // empieza a jugar la IA: el último tramo antes de tu turno queda fijado
    act(() => { result.current.attack() })
    expect(result.current.queued).toMatchObject({ label: 'Defender' }); expect(result.current.queueNote.text).toMatch(/fijada/i)
    act(() => { result.current.cancelQueue() }); expect(result.current.queued).not.toBeNull() // tampoco se puede cancelar
    await waitFor(() => expect(hasDefend(result)).toBe(true), opts) // y se ejecuta lo que había
  }, 25000)
})
