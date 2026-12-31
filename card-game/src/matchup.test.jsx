// @vitest-environment jsdom
// Aviso de eficacia («Supereficaz» / «Débil»): siempre desde tu punto de vista, tras el cara o cruz y el tutorial, en cada cambio de carta.
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import MatchupAnnouncer, { MATCHUP } from './ui/MatchupAnnouncer.jsx'

const card = (uid, type) => ({ uid, type, fainted: false })
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const shown = () => document.querySelector('[data-testid="matchup-banner"]')?.textContent ?? null
const settle = () => wait(MATCHUP.DELAY_MS + 150)
// Espera (sondeando) a que lo que se ve en pantalla sea `want`: la animación de salida del aviso anterior puede tardar un poco más en jsdom
const until = async (want, ms = 4000) => { const t0 = Date.now(); while (shown() !== want && Date.now() - t0 < ms) await wait(50); expect(shown()).toBe(want) }
// Triángulo: A > V > F > A
afterEach(cleanup) // el aviso va en un portal sobre <body>: hay que desmontar entre tests

describe('MatchupAnnouncer', () => {
  it('tu carta vence a la del rival → «Supereficaz»', async () => {
    render(<MatchupAnnouncer me={card('a', 'A')} foe={card('b', 'V')} />)
    expect(shown()).toBeNull() // no es instantáneo: espera a que la carta se vea en el campo
    await settle(); expect(shown()).toBe('Supereficaz')
  })

  it('la del rival vence a la tuya → «Débil»', async () => {
    render(<MatchupAnnouncer me={card('a', 'V')} foe={card('b', 'A')} />)
    await settle(); expect(shown()).toBe('Débil')
  })

  it('mismo tipo (ninguno vence al otro) → «Neutro»: así cada salida de carta tiene su aviso', async () => {
    render(<MatchupAnnouncer me={card('a', 'F')} foe={card('b', 'F')} />)
    await settle(); expect(shown()).toBe('Neutro')
  })

  it('con MATCHUP.SHOW_NEUTRAL = false el cruce neutro no dice nada', async () => {
    MATCHUP.SHOW_NEUTRAL = false
    try {
      render(<MatchupAnnouncer me={card('a', 'F')} foe={card('b', 'F')} />)
      await settle(); await wait(300); expect(shown()).toBeNull()
    } finally { MATCHUP.SHOW_NEUTRAL = true }
  })

  it('al empezar la pelea espera a que acaben el cara o cruz y el tutorial (hold) y entonces lo dice', async () => {
    const { rerender } = render(<MatchupAnnouncer me={card('a', 'A')} foe={card('b', 'V')} hold />)
    await settle(); await wait(300); expect(shown()).toBeNull()                 // cara o cruz / tutorial en marcha
    rerender(<MatchupAnnouncer me={card('a', 'A')} foe={card('b', 'V')} hold />) // sigue esperando
    await settle(); expect(shown()).toBeNull()
    rerender(<MatchupAnnouncer me={card('a', 'A')} foe={card('b', 'V')} hold={false} />) // termina
    await settle(); expect(shown()).toBe('Supereficaz')
  })

  it('sale solo una vez por enfrentamiento (no se repite en cada render)', async () => {
    const me = card('a', 'A'), foe = card('b', 'V')
    const { rerender } = render(<MatchupAnnouncer me={me} foe={foe} />)
    await settle(); expect(shown()).toBe('Supereficaz')
    await until(null) // desaparece solo
    rerender(<MatchupAnnouncer me={{ ...me, hp: 3 }} foe={{ ...foe, hp: 2 }} />) // misma pareja, otro estado
    await settle(); expect(shown()).toBeNull()
  })

  it('sale un personaje TUYO nuevo → vuelve a avisar con la eficacia contra el rival', async () => {
    const foe = card('b', 'V')
    const { rerender } = render(<MatchupAnnouncer me={card('a', 'F')} foe={foe} />)
    await until('Débil')                                                           // F pierde contra V
    rerender(<MatchupAnnouncer me={card('c', 'A')} foe={foe} />)                    // entras con A (vence a V)
    await until('Supereficaz')
  })

  it('sale un personaje NUEVO DEL RIVAL → avisa desde tu punto de vista', async () => {
    const me = card('a', 'A')
    const { rerender } = render(<MatchupAnnouncer me={me} foe={card('b', 'V')} />)
    await until('Supereficaz')
    rerender(<MatchupAnnouncer me={me} foe={card('d', 'F')} />)                     // el rival saca F, que vence a tu A (sin esperar a que se retire el anterior)
    await until('Débil')
  })

  it('con una carta caída o renaciendo en el campo no avisa; avisa cuando entra la sustituta', async () => {
    const foe = card('b', 'V')
    const { rerender } = render(<MatchupAnnouncer me={{ ...card('a', 'F'), fainted: true }} foe={foe} />)
    await settle(); expect(shown()).toBeNull()
    rerender(<MatchupAnnouncer me={card('c', 'A')} foe={foe} />)
    await settle(); expect(shown()).toBe('Supereficaz')
  })

  it('sin cartas (partida sin sincronizar) no hace nada ni falla', async () => {
    render(<MatchupAnnouncer me={null} foe={null} />)
    await settle(); expect(shown()).toBeNull()
  })
})

// ── Cableado con el tutorial: TutorialGate avisa de cuándo está activo para que el aviso de eficacia espere ──
import { vi } from 'vitest'
import { useState } from 'react'
const server = { profile: { tutorials: [] } }
vi.mock('./net/useServer.js', () => ({ useServer: () => ({ client: { tutorialSeen: () => {} }, profile: server.profile }) }))
import TutorialGate from './tutorial/Tutorial.jsx'

describe('TutorialGate → onActiveChange', () => {
  const calls = []
  const spy = (v) => calls.push(v)
  const last = () => calls[calls.length - 1]

  it('activo mientras el tutorial de la partida está pendiente; inactivo durante el cara o cruz (when=false)', async () => {
    server.profile = { tutorials: [] }; calls.length = 0
    const { rerender, unmount } = render(<TutorialGate id="game" when={false} onActiveChange={spy} />)
    await wait(20); expect(last()).toBe(false)                                  // cara o cruz en marcha: aún no
    rerender(<TutorialGate id="game" when onActiveChange={spy} />)
    await wait(20); expect(last()).toBe(true)                                   // acaba la moneda: el tutorial está por salir (incluso antes de abrirse)
    unmount(); expect(last()).toBe(false)                                       // al desmontar nunca deja el aviso bloqueado
  })

  it('si ya viste el tutorial no bloquea nada', async () => {
    server.profile = { tutorials: ['game'] }; calls.length = 0
    render(<TutorialGate id="game" when onActiveChange={spy} />)
    await wait(20); expect(calls.includes(true)).toBe(false)
  })

  it('integración: cara o cruz → tutorial → aviso de eficacia (solo suena al final)', async () => {
    server.profile = { tutorials: [] }
    function Harness() {
      const [toss, setToss] = useState(true), [tut, setTut] = useState(false), [seen, setSeen] = useState(false)
      return (<>
        <button data-testid="end-toss" onClick={() => setToss(false)} />
        <button data-testid="end-tut" onClick={() => { server.profile = { tutorials: ['game'] }; setSeen(true) }} />
        <TutorialGate key={String(seen)} id="game" when={!toss} onActiveChange={setTut} />
        <MatchupAnnouncer me={card('a', 'A')} foe={card('b', 'V')} hold={toss || tut} />
      </>)
    }
    const { getByTestId } = render(<Harness />)
    await wait(MATCHUP.DELAY_MS + 300); expect(shown()).toBeNull()              // moneda girando
    act(() => getByTestId('end-toss').click())
    await wait(MATCHUP.DELAY_MS + 300); expect(shown()).toBeNull()              // moneda acabada pero el tutorial tiene la palabra
    act(() => getByTestId('end-tut').click())                                    // tutorial cerrado/saltado
    await until('Supereficaz')                                                   // …y ahora sí
  })
})

