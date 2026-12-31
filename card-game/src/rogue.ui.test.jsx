// @vitest-environment jsdom
// Interfaz del modo Rogue: menú, personaje inicial, anuncio del enemigo, estancias, guardado y paso por un combate real.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import App from './App.jsx'
import { fakeClient, seed, last } from './test/helpers.js'
const saveRun = (r) => { seed.state = { ...seed.state, rogue_save: r } } // la partida guardada vive en la base de datos (profile.state.rogue_save)
import * as R from './rogue/run.js'
import { PERKS } from './data/rogue.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
beforeEach(() => { seed.state = {} }); afterEach(cleanup)
const toRogue = async () => { fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Rogue')); await wait(400) }
const open = async () => { render(<App client={fakeClient()} />); await toRogue() }
const started = (seed = 7) => { const r = R.newRun(seed); return R.chooseStarter(r, r.startOffers[0]) }
const card = (name) => screen.getAllByRole('button', { name }).find((b) => b.dataset.hit === 'rogue-card')

describe('menú y arranque', () => {
  it('el menú tiene Modo individual (Campaña, Rogue, IA) y Online', async () => { render(<App client={fakeClient()} />); for (const t of ['Modo individual', 'Online']) expect(screen.getByText(t)).toBeTruthy(); fireEvent.click(screen.getByText('Modo individual')); await wait(400); for (const t of ['Campaña', 'Rogue', 'Combate contra la IA']) expect(screen.getByText(t)).toBeTruthy() })
  it('nueva run: elegir 1 de 3 personajes → anuncio del piso 1 sin mejora enemiga → combate', async () => {
    await open(); expect(screen.getByText('Una run, 15 combates')).toBeTruthy()
    fireEvent.click(screen.getByText('Empezar run')); await wait(400)
    expect(screen.getAllByRole('button').filter((b) => b.dataset.hit === 'rogue-card').length).toBe(3)
    expect(screen.getByText('Empezar con este personaje').disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button').find((b) => b.dataset.hit === 'rogue-card')); await wait(100)
    fireEvent.click(screen.getByText('Empezar con este personaje')); await wait(500)
    expect(screen.getByText(/Piso 1 · Novato/)).toBeTruthy(); expect(screen.getByText(/Ninguna: los primeros rivales/)).toBeTruthy()
    expect(last.client.state.rogue_save.phase).toBe('intro')     // guardado
    fireEvent.click(screen.getByText('Combatir')); await wait(600)
    expect(screen.getByText(/PISO 1 · NOVATO/)).toBeTruthy()
    fireEvent.click(screen.getByText('Opciones')); await wait(300)
    fireEvent.click(screen.getByText('Abandonar run')); fireEvent.click(screen.getByText('Sí, abandonar')); await wait(600)   // abandonar = derrota
    expect(screen.getByText('💀 Fin de la run')).toBeTruthy(); expect(R.loadBest(last.client.state)).toBe(0)
    fireEvent.click(screen.getByText('Nueva run')); await wait(300); expect(screen.getByText('Elige tu personaje inicial')).toBeTruthy()
  })
  it('una run guardada se continúa donde estaba y el menú lo indica', async () => {
    saveRun(started()); render(<App client={fakeClient()} />); fireEvent.click(screen.getByText('Modo individual')); await wait(400); expect(screen.getByText(/Continuar tu run · piso 1\/15/)).toBeTruthy()
    fireEvent.click(screen.getByText('Rogue')); await wait(400); expect(screen.getByText(/Piso 1 · Novato/)).toBeTruthy()
  })
})

describe('anuncio de la mejora enemiga', () => {
  it('desde el piso 3 se muestra UNA mejora con su nombre y descripción antes de combatir', async () => {
    let r = started(); r = { ...r, floor: 3 }; saveRun(r); const enc = R.encounter(r), mod = PERKS[enc.mod]
    await open()
    const note = screen.getByRole('note', { name: 'Mejora enemiga' }); expect(note.textContent).toContain(mod.name); expect(note.textContent).toContain(mod.desc)
    expect(screen.getByText(/Piso 4 · Peñista/)).toBeTruthy()
  })
})

describe('estancias en la interfaz', () => {
  it('reclutamiento: eliges una carta, se añade al mazo y sigues al siguiente piso', async () => {
    let r = R.winBattle(R.startBattle(started())); saveRun(r); await open()
    expect(screen.getByText('Piso 1 superado')).toBeTruthy(); expect(screen.getByText('Reclutamiento')).toBeTruthy()
    fireEvent.click(screen.getByText('Reclutamiento')); await wait(400)
    expect(screen.getByText('Reclutar').disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button').find((b) => b.dataset.hit === 'rogue-card')); await wait(100)
    fireEvent.click(screen.getByText('Reclutar')); await wait(500)
    expect(screen.getByText(/Piso 2 · Aprendiz/)).toBeTruthy(); expect(last.client.state.rogue_save.roster.length).toBe(2)
    expect(screen.getByLabelText('Tu mazo de la run').textContent).toContain('2')
  })
  it('forja: mejora + carta objetivo → se aplica y se guarda', async () => {
    const r = { ...started(), phase: 'room', floor: 2, room: { kind: 'forge', options: ['afilar', 'reforzar', 'p_gafas'], source: null } }; saveRun(r); await open()
    expect(screen.getByText('Forjar').disabled).toBe(true)
    fireEvent.click(screen.getByText('Afilar')); await wait(100)
    fireEvent.click(screen.getAllByRole('button').find((b) => b.dataset.hit === 'rogue-card')); await wait(150)
    expect(screen.getByText('RESULTADO')).toBeTruthy()
    fireEvent.click(screen.getByText('Forjar')); await wait(500)
    expect(last.client.state.rogue_save.roster[0].atk).toBe(2); expect(screen.getByText(/Piso 3 · /)).toBeTruthy()
  })
  it('purga: no deja eliminar tu último personaje', async () => {
    const r = { ...started(), phase: 'room', floor: 2, room: { kind: 'purge', options: null, source: null } }; saveRun(r); await open()
    expect(screen.getByText(/Solo tienes un personaje/)).toBeTruthy()
    expect(screen.getAllByRole('button').filter((b) => b.dataset.hit === 'rogue-card' && b.disabled).length).toBeGreaterThan(0)
    expect(screen.getByText('Eliminar').disabled).toBe(true)
  })
  it('santuario: la mejora elegida aparece junto a las demás', async () => {
    const r = { ...started(), phase: 'room', floor: 3, room: { kind: 'shrine', options: ['filo', 'manos_rapidas', 'trebol'], source: null } }; saveRun(r); await open()
    fireEvent.click(screen.getByText('Manos rápidas')); fireEvent.click(screen.getByText('Aceptar mejora')); await wait(500)
    expect(last.client.state.rogue_save.perks).toEqual(['manos_rapidas']); expect(screen.getByLabelText('Mejoras de la run').children.length).toBe(1)
  })
})

describe('combate real de Rogue', () => {
  it('ganar el combate avanza la run: «¡Piso superado!» → Continuar → elegir estancia (y se guarda)', async () => {
    // un personaje con +60 de ataque mata al enemigo del piso 1 de un golpe
    const base = started(); saveRun({ ...base, roster: [{ ...base.roster[0], atk: 60 }] })
    await open(); fireEvent.click(screen.getByText('Combatir')); await wait(600)
    for (let i = 0; i < 40 && !screen.queryByText('¡Piso superado!'); i++) {
      await wait(300)
      const b = screen.queryByRole('button', { name: /^Acciones de/ })
      if (screen.queryByText('Tu turno') && b) { fireEvent.click(b); await wait(450); const a = screen.queryByText('Atacar'); if (a) { fireEvent.click(a.closest('button')); await wait(300) } }
    }
    await wait(1800)
    expect(screen.getByText('¡Piso superado!')).toBeTruthy(); expect(screen.getByText('Piso 1 · Novato')).toBeTruthy()
    expect(last.client.state.rogue_save.phase).toBe('rooms')
    fireEvent.click(screen.getByText('Continuar')); await wait(500)
    expect(screen.getByText('Piso 1 superado')).toBeTruthy(); expect(screen.getByText('Elige tu próxima estancia.')).toBeTruthy()
  }, 60000)
})
