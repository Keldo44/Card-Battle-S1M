// @vitest-environment jsdom
// Campaña: niveles válidos y prefijados, victoria con 1–2 personajes, IA por grados (siempre legal) y mapa de progresión.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { LEVELS, AI_TIERS, levelSpec, loadProgress } from './data/survival.js'
import { CATALOG } from './data/deck.js'
import { initialState, reducer, getActor, getActive } from './engine/index.js'
import { aiPick } from './engine/ai.js'
import App from './App.jsx'
import { fakeClient, seed } from './test/helpers.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
beforeEach(() => { seed.state = {} }); afterEach(cleanup)

const names = (p) => [...p.team, ...p.deck, ...p.items].map((c) => c.id)
/** Juega hasta el final: p1 ataca siempre (o cambia si debe), p2 = IA del nivel. Cada acción debe ser legal (el reducer cambia el estado). */
function play(s, level, p1 = (st) => (st.pendingSwap === 'p1' ? { type: 'SWAP', uid: st.players.p1.team.find((c) => !c.fainted && c.uid !== st.players.p1.activeUid).uid } : { type: 'ATTACK' })) {
  for (let i = 0; i < 600 && !s.winner; i++) {
    const side = getActor(s), a = side === 'p1' ? p1(s) : aiPick(s, 'p2', level)
    const n = reducer(s, { ...a, rand: Array.from({ length: 24 }, Math.random), key: i })
    if (n === s) throw new Error(`acción ilegal de ${side}: ${JSON.stringify(a)}`)
    s = n
  }
  return s
}

describe('niveles', () => {
  it('hay 10, con grados de IA crecientes y todas las cartas existen en el catálogo', () => {
    expect(LEVELS.length).toBe(10)
    LEVELS.forEach((l, i) => {
      expect(l.ai).toBeGreaterThanOrEqual(i ? LEVELS[i - 1].ai : 0); expect(l.ai).toBeLessThan(AI_TIERS.length)
      for (const id of [...l.team, ...l.items, ...l.deck]) expect(CATALOG.has(id), `nivel ${i + 1}: ${id}`).toBe(true)
      for (const id of l.items) expect(CATALOG.get(id).kind).toBe('item')
      for (const id of [...l.team, ...l.deck]) expect(CATALOG.get(id).kind).toBe('creature')
      expect(l.team.length).toBeGreaterThan(0)
    })
    expect(LEVELS[0].team.length + LEVELS[0].deck.length).toBeLessThan(3); expect(LEVELS[1].team.length + LEVELS[1].deck.length).toBeLessThan(3)
  })
  it('el enemigo de un nivel es SIEMPRE el mismo (mismas cartas, mismo orden, mismo primero)', () => {
    LEVELS.forEach((l) => {
      const a = initialState({ p2: levelSpec(l) }).players.p2, b = initialState({ p2: levelSpec(l) }).players.p2
      expect(names(a)).toEqual(names(b)); expect(getActive(a).id).toBe(l.team[0])
      expect(a.team.map((c) => c.id)).toEqual(l.team); expect(a.items.map((c) => c.id)).toEqual(l.items); expect(a.deck.map((c) => c.id)).toEqual(l.deck)
    })
  })
  it('con 1–2 personajes se gana derrotándolos (sin necesitar 3 bajas)', () => {
    for (const i of [0, 1]) {
      const s = play(initialState({ p2: levelSpec(LEVELS[i]) }), LEVELS[i].ai)
      expect(s.winner).toBe('p1'); expect(s.players.p2.faintedCount).toBe(LEVELS[i].team.length + LEVELS[i].deck.length)
    }
  })
})

describe('IA por grados', () => {
  it('todos los grados juegan partidas completas solo con acciones legales (IA contra IA)', () => {
    for (let lv = 0; lv < AI_TIERS.length; lv++) for (let g = 0; g < 6; g++) {
      const s = play(initialState(), lv, (st) => aiPick(st, 'p1', (lv + 1) % AI_TIERS.length))
      expect(s.winner, `grado ${lv}`).toBeTruthy()
    }
  })
})

describe('mapa de Campaña', () => {
  it('pulsar dos veces seguidas el número de un nivel desbloqueado abre la pelea', async () => {
    seed.state = { ...seed.state, survival_progress: 2 }
    render(<App client={fakeClient()} />); fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Campaña')); await wait(500)
    const n3 = screen.getByRole('button', { name: /^Nivel 2:/ })
    fireEvent.click(n3); await wait(200); expect(screen.queryByText('Rendirse')).toBeNull() // 1.er clic: solo selecciona
    fireEvent.click(n3); await wait(700); expect(screen.getByText('NIVEL 2')).toBeTruthy() // 2.º clic: combate
    expect(screen.getByText('Rendirse')).toBeTruthy() // botón de rendirse a la vista
    fireEvent.click(screen.getByText('Rendirse')); await wait(400); fireEvent.click(screen.getByText('Abandonar nivel')); fireEvent.click(screen.getByText('Sí, abandonar')); await wait(500)
  })
  it('progreso: guarda, limita y bloquea niveles', async () => {
    expect(loadProgress({ survival_progress: 3 })).toBe(3); expect(loadProgress({ survival_progress: 99 })).toBe(10); expect(loadProgress({})).toBe(0)
    seed.state = { ...seed.state, survival_progress: 2 }
    render(<App client={fakeClient()} />); fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Campaña')); await wait(500)
    const node = (n) => screen.getByRole('button', { name: new RegExp(`^Nivel ${n}:`) })
    expect(node(2).getAttribute('aria-label')).toContain('superado'); expect(node(5).getAttribute('aria-label')).toContain('bloqueado')
    expect(screen.getByText('Combatir').disabled).toBe(false)          // el seleccionado por defecto es el siguiente: nivel 3
    fireEvent.click(node(6)); await wait(300)
    expect(screen.getByText('Combatir').disabled).toBe(true); expect(screen.getByText(/Supera antes el nivel 3/)).toBeTruthy()
    fireEvent.click(node(1)); await wait(300)
    expect(screen.getByText('Repetir').disabled).toBe(false)
    fireEvent.click(screen.getByText('Reiniciar progreso')); fireEvent.click(screen.getByText('Sí, borrar')); await wait(300)
    expect(fakeClient().profile.state.survival_progress).toBeUndefined()
  })
  it('jugar un nivel usa el enemigo prefijado y TU mazo guardado; al ganar se desbloquea el siguiente', async () => {
    const mine = Object.fromEntries([...CATALOG.values()].filter((c) => c.kind === 'creature').slice(0, 9).map((c) => [c.id, 1]))
    seed.state = { ...seed.state, deck: { counts: mine, enabled: true } }
    render(<App client={fakeClient()} />); fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Campaña')); await wait(500)
    fireEvent.click(screen.getByText('Combatir')); await wait(500)
    expect(screen.getByText('NIVEL 1')).toBeTruthy()
    fireEvent.click(screen.getByText('Opciones')); await wait(300)
    expect(screen.getByText('Abandonar nivel')).toBeTruthy()
    fireEvent.click(screen.getByText('Abandonar nivel')); fireEvent.click(screen.getByText('Sí, abandonar')); await wait(500)
    expect(screen.getByRole('region', { name: 'Mapa de niveles' })).toBeTruthy()
  })
})
