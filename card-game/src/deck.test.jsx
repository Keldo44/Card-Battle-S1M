// @vitest-environment jsdom
// Constructor de mazos: validación, motor con mazo propio, pop-up (añadir/quitar unidades, guardar) y menú.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { CHARACTERS, ITEMS } from './data/cards.js'
import { MAX_COPIES, MAX_TOTAL, MIN_CHARS, CATALOG, validateDeck, sanitizeDeck, loadDeck } from './data/deck.js'
import { initialState } from './engine/index.js'
import MainMenu from './components/MainMenu.jsx'
import { ServerContext } from './net/useServer.js'
import { fakeClient, seed, last } from './test/helpers.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const chars = CHARACTERS.slice(0, 12), items = ITEMS.slice(0, 4)
const good = Object.fromEntries([...chars.slice(0, 8).map((c) => [c.id, 2]), ...items.map((c) => [c.id, 1])]) // 16 pers. + 4 obj.

beforeEach(() => { seed.state = {} })
afterEach(cleanup)

describe('datos del mazo', () => {
  it('los ids del catálogo son únicos (personajes y objetos no colisionan)', () => expect(CATALOG.size).toBe(CHARACTERS.length + ITEMS.length))
  it('valida mínimos y máximos', () => {
    expect(validateDeck({}).ok).toBe(false)
    expect(validateDeck(good).ok).toBe(true)
    expect(validateDeck(Object.fromEntries(chars.slice(0, MIN_CHARS - 1).map((c) => [c.id, 1]))).ok).toBe(false)
  })
  it('sanitiza mazos ajenos: ids desconocidos fuera, copias acotadas, inválido → null', () => {
    const s = sanitizeDeck({ ...good, nope: 5, [chars[0].id]: 99, __proto__: { x: 1 } })
    expect(s.nope).toBeUndefined(); expect(s[chars[0].id]).toBe(MAX_COPIES)
    expect(sanitizeDeck({ [chars[0].id]: 3 })).toBeNull(); expect(sanitizeDeck('hola')).toBeNull(); expect(sanitizeDeck([1])).toBeNull()
  })
  it('guarda y recupera', () => { expect(loadDeck({ counts: good, enabled: true })).toEqual({ counts: good, enabled: true }); expect(loadDeck({ counts: null }).counts).toBeNull(); expect(loadDeck(undefined).enabled).toBe(false) })
})

describe('motor con mazo propio', () => {
  it('reparte 5 personajes + 3 objetos a la mano y deja el resto en el mazo, con unidades repetidas', () => {
    const p = initialState({ p1: good }).players.p1
    expect(p.team.length).toBe(5); expect(p.items.length).toBe(3)
    expect(p.team.length + p.items.length + p.deck.length).toBe(20)
    expect(new Set([...p.team, ...p.deck, ...p.items].map((c) => c.uid)).size).toBe(20) // cada unidad es única
    const all = [...p.team, ...p.deck, ...p.items]
    for (const id of Object.keys(good)) expect(all.filter((c) => c.id === id).length).toBe(good[id])
  })
  it('el rival sin mazo usa uno aleatorio', () => { const s = initialState({ p1: good }); expect(s.players.p2.team.length).toBe(5) })
})

describe('pop-up del constructor', () => {
  it('añade con clics repetidos hasta el máximo, quita desde la franja y guarda', async () => {
    render(<ServerContext.Provider value={fakeClient()}><MainMenu onStart={() => {}} /></ServerContext.Provider>)
    fireEvent.click(screen.getByText('Constructor de mazo')); await wait(400)
    expect(screen.getByRole('dialog', { name: 'Constructor de mazo' })).toBeTruthy()
    const tile = (c) => document.querySelector(`[data-hit="tile"][data-id="${c.id}"]`)
    const c0 = CHARACTERS[0]
    for (let i = 0; i < MAX_COPIES + 1; i++) fireEvent.click(tile(c0))
    await wait(200)
    expect(screen.getByRole('region', { name: 'Cartas de tu mazo' }).textContent).toContain(`×${MAX_COPIES}`) // tope de copias
    expect(screen.getByRole('status').textContent).toContain('Máximo')
    // quitar una unidad desde la franja de arriba
    fireEvent.click(document.querySelector(`[data-hit="picked"][data-id="${c0.id}"]`)); await wait(300)
    expect(screen.getByRole('region', { name: 'Cartas de tu mazo' }).textContent).toContain(`×${MAX_COPIES - 1}`)
    // inválido (solo 2 personajes) → no se puede guardar
    expect(screen.getByText('Guardar y usar').disabled).toBe(true)
    // completar 8 personajes (varias cartas distintas, 1 clic cada una)
    for (const c of CHARACTERS.slice(1, 7)) fireEvent.click(tile(c)); await wait(100)
    expect(screen.getByText('Guardar y usar').disabled).toBe(false)
    fireEvent.click(screen.getByText('Guardar y usar')); await wait(500)
    expect(screen.queryByRole('dialog', { name: 'Constructor de mazo' })).toBeNull()
    expect(loadDeck(last.client.state.deck).enabled).toBe(true); expect(loadDeck(last.client.state.deck).counts[c0.id]).toBe(MAX_COPIES - 1)
    expect(screen.getByText(/personalizado · 8 cartas/)).toBeTruthy()
    fireEvent.click(screen.getByText('Usar aleatorio')); await wait(100)
    expect(loadDeck(last.client.state.deck).enabled).toBe(false); expect(screen.getByText('aleatorio de tu álbum')).toBeTruthy()
  })
  it('Esc con cambios pide confirmar y no pierde el borrador por accidente', async () => {
    render(<ServerContext.Provider value={fakeClient()}><MainMenu onStart={() => {}} /></ServerContext.Provider>)
    fireEvent.click(screen.getByText('Constructor de mazo')); await wait(400)
    fireEvent.click(screen.getAllByRole('button', { name: /^Añadir / })[0])
    fireEvent.keyDown(window, { key: 'Escape' }); await wait(300)
    expect(screen.getByText('¿Descartar los cambios?')).toBeTruthy()
    fireEvent.click(screen.getByText('Seguir editando')); await wait(900)
    expect(screen.queryByText('¿Descartar los cambios?')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Constructor de mazo' })).toBeTruthy()
  })
})
