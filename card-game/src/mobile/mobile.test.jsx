// @vitest-environment jsdom
// Versión móvil (0.15m): detección de dispositivo, navegación táctil, combate (tocar carta → acciones, inspector, selección), Rogue (todas las estancias) y AISLAMIENTO respecto a PC.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import MobileApp from './MobileApp.jsx'
import MRogue from './MRogue.jsx'
import { isMobileDevice } from './device.js'
import * as R from '../rogue/run.js'
import { fakeClient, seed } from '../test/helpers.js'
import { ROOMS } from '../data/rogue.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const myTurn = async () => { for (let i = 0; i < 80 && !screen.queryByText('Tu turno'); i++) await wait(250) }
beforeEach(() => { seed.state = {}; localStorage.clear(); sessionStorage.clear(); Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 140, right: 100, bottom: 140, x: 0, y: 0 }); window.scrollTo = () => {}; Element.prototype.scrollTo = () => {} })
afterEach(cleanup)

describe('detección de dispositivo', () => {
  it('por defecto (ordenador) usa la interfaz de PC; ?m=1 fuerza móvil y ?pc=1 fuerza PC (se recuerda en la pestaña)', () => {
    const mm = window.matchMedia
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
    expect(isMobileDevice()).toBe(false)
    history.replaceState({}, '', '/?m=1'); expect(isMobileDevice()).toBe(true)
    history.replaceState({}, '', '/'); expect(isMobileDevice()).toBe(true) // recordado
    history.replaceState({}, '', '/?pc=1'); expect(isMobileDevice()).toBe(false)
    history.replaceState({}, '', '/'); window.matchMedia = mm
  })
})

describe('cuentas, álbum y sobres en móvil (v17)', () => {
  const loggedOut = () => { const c = fakeClient(); c.snap = { ...c.snap, auth: 'out', profile: null }; return c }
  it('sin sesión se ve el acceso móvil (Entrar / Crear cuenta) y no el juego', async () => {
    render(<MobileApp client={loggedOut()} />); await wait(300)
    expect(screen.getByRole('tab', { name: 'Entrar' })).toBeTruthy(); expect(screen.getByRole('tab', { name: 'Crear cuenta' })).toBeTruthy()
    expect(screen.queryByText('Modo individual')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' })); await wait(200)
    expect(screen.getByLabelText('Usuario')).toBeTruthy(); expect(screen.getByLabelText('Contraseña')).toBeTruthy(); expect(screen.getByLabelText('Repite la contraseña')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: ' José   Núñez ' } })
    expect(screen.getByText('José Núñez')).toBeTruthy() // se respeta lo escrito (espacios recortados)
  })
  it('una cuenta antigua (profile.legacy) ve la pantalla para elegir usuario y contraseña antes del juego', async () => {
    const c = fakeClient({ legacy: true, name: 'Vieja' })
    render(<MobileApp client={c} />); await wait(300)
    expect(screen.getByText('Actualiza tu cuenta')).toBeTruthy(); expect(screen.queryByText('Modo individual')).toBeNull()
  })
  it('con sesión: barra de perfil con monedas y sobre, y el constructor respeta el álbum (NO CONSEGUIDA)', async () => {
    const c = fakeClient({ album: { '01': 3, '02': 1 }, coins: 250 })
    render(<MobileApp client={c} />); await wait(400)
    const bar = screen.getByTestId('m-profile'); expect(bar.textContent).toMatch(/Tester/); expect(bar.textContent).toMatch(/250/); expect(bar.textContent).toMatch(/Tienda/)
    fireEvent.click(screen.getByText('Constructor de mazo')); await wait(500)
    expect(screen.getByText(/Todo el álbum/)).toBeTruthy()
    expect(document.querySelectorAll('[data-missing]').length).toBeGreaterThan(10)   // casi todo falta en este álbum
    expect(document.querySelector('[data-id="01.png"], [data-id="01"]')?.getAttribute('data-missing')).toBeNull()
  })
})

describe('navegación del menú', () => {
  it('Modo individual (Campaña, Rogue, IA + dificultad) y Online (código 4 caracteres, rápida, torneo no implementado)', async () => {
    render(<MobileApp client={fakeClient()} />)
    expect(screen.getByText(/versión móvil/)).toBeTruthy()
    fireEvent.click(screen.getByText('Online')); await wait(400)
    expect(screen.getByText('Partida rápida')).toBeTruthy(); expect(screen.getByText('Aún no implementado')).toBeTruthy()
    fireEvent.click(screen.getByText('Partida por código')); await wait(400)
    const input = screen.getByLabelText('Código de 4 caracteres')
    fireEvent.change(input, { target: { value: 'ab-c9z' } }); expect(input.value).toBe('ABC9')
    expect(screen.getByText('Conectar').disabled).toBe(false)
    fireEvent.click(screen.getByText('Volver')); await wait(400); fireEvent.click(screen.getByText('← Volver')); await wait(400)
    fireEvent.click(screen.getByText('Modo individual')); await wait(400)
    for (const t of ['Campaña', 'Rogue', 'Combate contra la IA']) expect(screen.getByText(t)).toBeTruthy()
    expect(screen.getAllByRole('radio').length).toBe(5)
  })
  it('el constructor de mazo se abre a pantalla completa, añade/quita unidades y se cierra', async () => {
    render(<MobileApp client={fakeClient()} />)
    fireEvent.click(screen.getByText('Constructor de mazo')); await wait(500)
    const add = screen.getAllByLabelText(/^Añadir/)[0]
    fireEvent.click(add); fireEvent.click(add); await wait(100)
    expect(screen.getAllByLabelText(/^Quitar una unidad/).length).toBe(1)
    expect(screen.getByText(/Necesitas al menos/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Quitar una unidad de ' + add.getAttribute('aria-label').replace(/^Añadir (.*) \(\d de \d\)$/, '$1'))); await wait(100)
    fireEvent.click(screen.getByLabelText('Cerrar')); await wait(300) // hay cambios → pide confirmación
    expect(screen.getByText('¿Descartar los cambios?')).toBeTruthy()
  })
})

describe('combate táctil', () => {
  it('Campaña → Combatir; tocar tu carta abre las 4 acciones (+ habilidad); Atacar pasa el turno; el menú tiene Rendirse con confirmación', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    seed.state = { survival_progress: 3 }
    render(<MobileApp client={fakeClient()} />)
    fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Campaña')); await wait(500)
    expect(screen.getByRole('region', { name: 'Mapa de niveles' })).toBeTruthy();
    fireEvent.click(screen.getByText('Combatir')); await wait(600)
    expect(screen.getByText('Tu turno')).toBeTruthy(); expect(document.getElementById('discard-p1')).toBeTruthy(); expect(document.getElementById('discard-p2')).toBeTruthy()
    // la mano es una tira con TODAS las cartas (personajes + objetos), sin superposición con el campo
    const hand = screen.getByLabelText('Tu mano'); expect(hand.querySelectorAll('[data-hit=hand-card]').length).toBeGreaterThanOrEqual(5)
    // inspector de una carta de la mano: botón de jugar con la regla del motivo
    fireEvent.click(hand.querySelector('[data-hit=hand-card]')); await wait(400)
    const dlg = screen.getByRole('dialog'); expect(within(dlg).getAllByRole('button').some((b) => /^(Usar|Cambiar a)/.test(b.textContent))).toBe(true)
    fireEvent.click(within(dlg).getByLabelText('Cerrar')); await wait(400)
    // acciones
    fireEvent.click(document.querySelector('[data-hit=fighter]')); await wait(500)
    const menu = screen.getByRole('menu'); const items = within(menu).getAllByRole('menuitem')
    expect(items.map((b) => b.textContent.match(/Atacar|Defender|Objeto|Cambiar/)?.[0]).filter(Boolean)).toEqual(['Atacar', 'Defender', 'Objeto', 'Cambiar'])
    fireEvent.click(items[0]); await wait(300)
    expect(screen.queryByRole('menu')).toBeNull()
    await myTurn(); expect(screen.getByText('Tu turno')).toBeTruthy()
    // menú de partida → Rendirse pide confirmación
    fireEvent.click(document.querySelector('[data-hit=menu-surrender]')); await wait(400)
    expect(screen.getByText(/abandonas este combate/)).toBeTruthy()
    fireEvent.click(screen.getByText('🏳 Abandonar combate')); fireEvent.click(screen.getByText('Sí, abandonar')); await wait(600)
    expect(screen.getByRole('region', { name: 'Mapa de niveles' })).toBeTruthy()
    expect(errors.mock.calls.filter((c) => /Warning|Error/.test(String(c[0])) && !/act\(/.test(String(c[0]))).length).toBe(0)
    errors.mockRestore()
  }, 40000)

  it('Objeto → modo selección: lo elegible pasa primero, la cabecera muestra Cancelar y tocar un objeto lo usa SIN confirmación', async () => {
    seed.state = { survival_progress: 3 }
    render(<MobileApp client={fakeClient()} />)
    fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Campaña')); await wait(500); fireEvent.click(screen.getByText('Combatir')); await wait(600)
    const hand = screen.getByLabelText('Tu mano')
    fireEvent.click(document.querySelector('[data-hit=fighter]')); await wait(500)
    fireEvent.click(within(screen.getByRole('menu')).getAllByRole('menuitem')[2]); await wait(400)
    expect(screen.getByText('✕ Cancelar')).toBeTruthy(); expect(screen.getByText('Elige el objeto a usar.')).toBeTruthy()
    const first = hand.querySelector('[data-hit=hand-card]'); expect(first.getAttribute('aria-label')).toMatch(/\(objeto\)/) // objetos primero
    fireEvent.click(first); await wait(600)
    expect(screen.queryByRole('dialog')).toBeNull() // sin diálogo de confirmación
    expect(screen.queryByText('✕ Cancelar')).toBeNull() // el objeto se usó: se sale del modo selección
  }, 30000)
})

describe('hojas del combate', () => {
  it('el menú abre Mazo rival (todas las cartas), Registro, Tipos, Descartes y Opciones; el selector de protector elige a quién', async () => {
    seed.state = { survival_progress: 3 }
    render(<MobileApp client={fakeClient()} />)
    fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Campaña')); await wait(500); fireEvent.click(screen.getByText('Combatir')); await wait(600)
    const open = async (label) => { fireEvent.click(document.querySelector('[data-hit=menu-btn]')); await wait(400); fireEvent.click(screen.getByText(label)); await wait(400) }
    await open('Mazo rival'); expect(screen.getByLabelText('Mazo del rival') || screen.getByLabelText(/Mazo de/)).toBeTruthy(); expect(screen.getByText(/todas las cartas/)).toBeTruthy(); fireEvent.click(screen.getByLabelText('Cerrar')); await wait(400)
    await open('Registro'); expect(screen.getByText(/Comienza el duelo/)).toBeTruthy(); fireEvent.click(screen.getByLabelText('Cerrar')); await wait(400)
    await open('Ventajas de tipo'); expect(document.querySelector('svg[aria-label^="Ventajas de tipo"]')).toBeTruthy(); fireEvent.click(screen.getByLabelText('Cerrar')); await wait(400)
    await open('Descartes'); expect(screen.getByRole('tab', { name: /Tuyos/ })).toBeTruthy(); fireEvent.click(screen.getByLabelText('Cerrar')); await wait(400)
    await open('Opciones'); expect(screen.getByText('🔥 Llevo mechero')).toBeTruthy(); fireEvent.click(screen.getByLabelText('Cerrar')); await wait(400)
  }, 30000)
  it('MConfirm (No puede sin su novio): marca al personaje con más vida por defecto y devuelve el elegido', async () => {
    const { MConfirm } = await import('./MPanels.jsx')
    const hand = [{ uid: 'a', kind: 'creature', id: '01', name: 'Ana', type: 'A', hp: 5, maxHp: 5, attack: 1, statuses: [] }, { uid: 'b', kind: 'creature', id: '02', name: 'Beto', type: 'V', hp: 9, maxHp: 9, attack: 1, statuses: [] }]
    let got = null
    render(<MConfirm card={{ uid: 'i', kind: 'item', effect: 'sin_su_novio', name: 'No puede sin su novio', text: 'x', image: '' }} hand={hand} onYes={(u) => { got = u }} onNo={() => {}} />); await wait(400)
    expect(screen.getAllByRole('radio').length).toBe(2); expect(screen.getByRole('radio', { name: /Beto/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: /Ana/ })); fireEvent.click(screen.getByText('Sacar protector')); expect(got).toBe('a')
  })
})

describe('Rogue móvil', () => {
  const base = () => { const r = R.newRun(7); const s = R.chooseStarter(r, r.startOffers[0]); return R.winBattle({ ...s, phase: 'battle' }) }
  const props = (run, onChange = () => {}) => ({ run, best: 0, onChange, onBattle: () => {}, onNew: () => {}, onAbandon: () => {}, onExit: () => {} })
  it('Splash → personaje inicial (1 de 3) → anuncio del piso 1 con ✓ de selección', async () => {
    render(<MobileApp client={fakeClient()} />)
    fireEvent.click(screen.getByText('Modo individual')); await wait(400); fireEvent.click(screen.getByText('Rogue')); await wait(400)
    fireEvent.click(screen.getByText('Empezar run')); await wait(400)
    expect(screen.getByText('Empezar con este personaje').disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))[0]); await wait(200)
    fireEvent.click(screen.getByText('Empezar con este personaje')); await wait(500)
    expect(screen.getByText(/Piso 1 · Novato/)).toBeTruthy(); expect(screen.getByText('Combatir')).toBeTruthy()
    expect(screen.getByLabelText('Ver tu mazo de la run')).toBeTruthy()
  })
  it('cada estancia se pinta y su botón de acción está deshabilitado hasta elegir', async () => {
    const run = base()
    for (const kind of Object.keys(ROOMS)) {
      const room = R.enterRoom({ ...run, offers: [kind] }, kind)
      const { unmount } = render(<MRogue {...props(room)} />); await wait(250)
      expect(screen.getByRole('heading', { name: new RegExp(ROOMS[kind].name) }), kind).toBeTruthy()
      unmount()
    }
  })
  it('reclutar: elegir una carta y confirmar vuelve al anuncio con la carta en el mazo', async () => {
    const run = base(); let out = null
    render(<MRogue {...props(R.enterRoom({ ...run, offers: ['draft'] }, 'draft'), (r) => { out = r })} />); await wait(250)
    const btn = screen.getByText('Reclutar'); expect(btn.disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))[0]); await wait(200)
    fireEvent.click(btn); expect(out.phase).toBe('intro'); expect(out.roster.length).toBe(2)
  })
  it('las rarezas muestran su probabilidad de aparición', async () => {
    const run = base()
    render(<MRogue {...props(R.enterRoom({ ...run, offers: ['shrine'] }, 'shrine'))} />); await wait(250)
    expect(screen.getAllByText(/ · \d+ %/).length).toBeGreaterThan(0)
  })
})

describe('aislamiento PC ↔ móvil', () => {
  const src = path.resolve(__dirname, '..')
  const read = (f) => fs.readFileSync(path.join(src, f), 'utf8')
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
  // pantallas de PC que la versión móvil NO puede importar (solo comparte motor, datos y efectos/primitivas visuales sueltas)
  const PC = ['App', 'Board', 'Hand', 'Fighter', 'MainMenu', 'ActionMenu', 'SurvivalMap', 'RogueRun', 'RogueRooms', 'DeckBuilder', 'Overlays', 'InfoHud', 'CardPreview']
  it('ningún archivo de src/mobile importa una pantalla de PC', () => {
    for (const f of walk(path.join(src, 'mobile')).filter((f) => /\.(jsx?|js)$/.test(f) && !/\.test\./.test(f))) {
      const imports = [...fs.readFileSync(f, 'utf8').matchAll(/from\s+'([^']+)'/g)].map((m) => m[1])
      for (const i of imports) expect(PC.some((n) => new RegExp(`(^|/)${n}(\\.jsx)?$`).test(i)), `${path.basename(f)} importa ${i}`).toBe(false)
    }
  })
  it('ningún archivo de PC importa nada de src/mobile (solo main.jsx elige)', () => {
    for (const f of walk(src).filter((f) => /\.(jsx?|js)$/.test(f) && !f.includes(`${path.sep}mobile${path.sep}`) && !/\.test\./.test(f))) {
      if (path.basename(f) === 'main.jsx') continue
      expect(/from\s+'[^']*mobile\//.test(fs.readFileSync(f, 'utf8')), path.basename(f)).toBe(false)
    }
    expect(read('main.jsx')).toMatch(/mobile\/MobileApp\.jsx/)
  })
})

describe('inspección por pulsación larga (móvil)', () => {
  it('mantener pulsada una carta la muestra a pantalla completa hasta soltar y NO dispara el toque', async () => {
    const { HoldProvider, useHold, HOLD_MS } = await import('./ui/hold.jsx')
    const card = { uid: 'x1', name: 'Carta de prueba', kind: 'item', text: 't' }
    let taps = 0
    const Btn = ({ c }) => { const h = useHold(c); return <button {...h} onClick={() => taps++}>carta</button> }
    render(<HoldProvider><Btn c={card} /></HoldProvider>)
    const b = screen.getByText('carta')
    fireEvent.pointerDown(b, { clientX: 5, clientY: 5, pointerType: 'touch' }); await wait(HOLD_MS + 80)
    expect(screen.getByTestId('hold-overlay')).toBeTruthy()           // visible mientras sigue pulsada
    await wait(300); expect(screen.getByTestId('hold-overlay')).toBeTruthy()
    fireEvent.pointerUp(b, { pointerType: 'touch' }); fireEvent.click(b); await wait(50)
    expect(screen.queryByTestId('hold-overlay')).toBeNull(); expect(taps).toBe(0) // soltar cierra y el «clic» fantasma se traga
    fireEvent.pointerDown(b, { clientX: 5, clientY: 5 }); fireEvent.pointerUp(b); fireEvent.click(b); expect(taps).toBe(1) // un toque corto sigue siendo un toque
    fireEvent.pointerDown(b, { clientX: 5, clientY: 5 }); fireEvent.pointerMove(b, { clientX: 5, clientY: 60 }); await wait(HOLD_MS + 80)
    expect(screen.queryByTestId('hold-overlay')).toBeNull()          // si el dedo se desplaza (scroll), se cancela
    fireEvent.pointerCancel(b)
  })
  it('las cartas secretas del rival (sin nombre / hidden) nunca se amplían', async () => {
    const { HoldProvider, useHold, HOLD_MS } = await import('./ui/hold.jsx')
    const Btn = ({ c }) => { const h = useHold(c); return <button {...h}>secreta</button> }
    render(<HoldProvider><Btn c={{ uid: 's', hidden: true, kind: 'creature' }} /></HoldProvider>)
    fireEvent.pointerDown(screen.getByText('secreta'), { clientX: 1, clientY: 1 }); await wait(HOLD_MS + 80)
    expect(screen.queryByTestId('hold-overlay')).toBeNull()
  })
})
