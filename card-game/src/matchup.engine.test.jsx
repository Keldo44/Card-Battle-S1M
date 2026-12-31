// @vitest-environment jsdom
// Aviso de eficacia con el MOTOR REAL (hook useGameEngine + reductor), sin simulaciones: al empezar y al forzar al rival a cambiar de carta.
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import MatchupAnnouncer from './ui/MatchupAnnouncer.jsx'

afterEach(cleanup)
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const shown = () => document.querySelector('[data-testid="matchup-banner"]')?.textContent ?? null
const until = async (want, ms = 4000) => { const t0 = Date.now(); while (shown() !== want && Date.now() - t0 < ms) await wait(50); expect(shown()).toBe(want) }


// (necesita las imágenes del catálogo en src/card_imgs; sin ellas CHARACTERS queda vacío y se omite)
import { ServerContext } from './net/useServer.js'
import { useGameEngine } from './hooks/useGameEngine.js'
import { CHARACTERS } from './data/cards.js'
import { getTypeMod } from './data/types.js'
import { fakeClient } from './test/helpers.js'

describe.skipIf(CHARACTERS.length < 3)('MatchupAnnouncer con el motor real', () => {
  const LABEL = (mod) => (mod > 0 ? 'Supereficaz' : mod < 0 ? 'Débil' : 'Neutro')
  const decks = {
    p1: { fixed: { team: ['30'], items: ['52'] } },        // Joan Vila (A) + objeto «Chicos, que chapamos»
    p2: { fixed: { team: ['01', '17', '31'] } },           // rival: María (V) en el campo · banquillo: Adrián (F) y Claudi (A)
  }
  let G
  function Harness() {
    G = useGameEngine({ mode: 'ai', decks, coin: false })
    return <MatchupAnnouncer me={G.myActive} foe={G.foeActive} hold={!G.synced || !!G.toss || !!G.state.winner} />
  }

  it('al empezar avisa; al obligar al rival a cambiar de carta vuelve a avisar con la eficacia contra el personaje que entra', async () => {
    render(<ServerContext.Provider value={fakeClient()}><Harness /></ServerContext.Provider>)
    await until(LABEL(getTypeMod(G.myActive.type, G.foeActive.type)))           // apertura: A contra V → Supereficaz
    expect(shown()).toBe('Supereficaz')
    await until(null, 6000)
    const old = G.foeActive.uid
    await act(async () => { G.useItem(G.state.players.p1.items[0].uid) })        // «Chicos, que chapamos»: el rival devuelve su carta y elige otra (la IA)
    const t0 = Date.now(); while ((G.foeActive.uid === old || G.state.pendingSwap) && Date.now() - t0 < 12000) await wait(100)
    expect(G.foeActive.uid).not.toBe(old)
    await until(LABEL(getTypeMod(G.myActive.type, G.foeActive.type)), 6000)     // …y el aviso es el del personaje NUEVO del rival
  }, 40000)
})
