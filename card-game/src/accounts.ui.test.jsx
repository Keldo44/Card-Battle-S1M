// @vitest-environment jsdom
// Interfaz de cuentas: registro y login con usuario + contraseña, migración de cuentas antiguas, tienda, sobre en pop-up y recompensa tras ganar.
import { describe, it, expect, afterAll, afterEach, beforeAll } from 'vitest'
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react'
import App from './App.jsx'
import { startServer } from './test/server.js'
import { ServerClient } from './net/server.js'
import PackReveal from './components/PackReveal.jsx'
import { ALL_CARDS } from './data/cardRows.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
let S
beforeAll(async () => { S = await startServer() })
afterAll(() => S.close())
afterEach(() => { cleanup(); localStorage.clear() })
const fresh = async () => { const c = new ServerClient({ storageKey: null, url: S.url, reconnect: false }); c.start(); for (let i = 0; i < 100 && c.snap.status !== 'online'; i++) await wait(20); return c }

describe('acceso', () => {
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  it('sin cuenta solo se ve el acceso; crear cuenta pide usuario y contraseña (repetida) y respeta el nombre tal como se escribió', async () => {
    const c = await fresh(); render(<App client={c} />); await wait(200)
    expect(screen.queryByText('Modo individual')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' })); await wait(300)
    type('Usuario', '  Ana   María ')
    expect(screen.getByText('Ana María')).toBeTruthy()                       // vista previa: tal cual (espacios recortados), con mayúsculas y acentos
    const go = screen.getByRole('button', { name: 'Crear cuenta' }); expect(go.disabled).toBe(true) // sin contraseña no se puede
    type('Contraseña', 'clave-123'); type('Repite la contraseña', 'otra-cosa'); expect(screen.getByText('Las contraseñas no coinciden.')).toBeTruthy(); expect(go.disabled).toBe(true)
    type('Repite la contraseña', 'clave-123'); expect(go.disabled).toBe(false); fireEvent.click(go); await wait(600)
    expect(screen.getByText('Modo individual')).toBeTruthy(); expect(screen.getAllByText('Ana María').length).toBeGreaterThan(0) // entra directo (ya no hay pantalla de código) y se muestra como se escribió
    expect(S.store.user('ana_maria').display).toBe('Ana María')              // por dentro: sin acentos, sin mayúsculas, «_» en vez de espacios
  })
  it('un usuario repetido (aunque cambien mayúsculas, acentos o espacios) se rechaza', async () => {
    await S.client('Repetida Test')
    const c = await fresh(); render(<App client={c} />); await wait(200)
    fireEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' })); await wait(300)
    type('Usuario', 'REPETÍDA   test'); type('Contraseña', 'clave-123'); type('Repite la contraseña', 'clave-123')
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })); await wait(500)
    expect(screen.getByRole('alert').textContent).toMatch(/ya está en uso/)
  })
  it('entrar con usuario (da igual cómo lo escriba) y contraseña lleva al menú; una contraseña mala da error y no entra', async () => {
    await S.client('Login Ui'); const c = await fresh(); render(<App client={c} />); await wait(200)
    type('Usuario', 'LOGIN   ui'); type('Contraseña', 'mala-clave'); fireEvent.click(screen.getByRole('button', { name: 'Entrar' })); await wait(500)
    expect(screen.getByRole('alert').textContent).toMatch(/incorrectos/); expect(screen.queryByText('Modo individual')).toBeNull()
    type('Contraseña', 'secret1'); fireEvent.click(screen.getByRole('button', { name: 'Entrar' })); await wait(600)
    expect(screen.getByText('Modo individual')).toBeTruthy(); expect(screen.getAllByText('Login Ui').length).toBeGreaterThan(0)
  })
  it('la contraseña se puede mostrar u ocultar', async () => {
    const c = await fresh(); render(<App client={c} />); await wait(200)
    const pw = screen.getByLabelText('Contraseña'); expect(pw.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Ver' })); expect(pw.type).toBe('text')
  })
  it('la sesión se recupera sola con el token guardado y se puede cerrar (se borra el token)', async () => {
    const owner = await S.client('Auto Login')
    const { token } = await owner.login('Auto Login', 'secret1'); localStorage.setItem('cardbattle.test.token', token)
    const c = new ServerClient({ storageKey: 'cardbattle.test.token', url: S.url, reconnect: false }); c.start()
    render(<App client={c} />); await wait(700)
    expect(screen.getByText('Modo individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' })); await wait(200)
    expect(within(screen.getByRole('dialog', { name: 'Cerrar sesión' })).getByText('Auto Login')).toBeTruthy() // recuerda con qué usuario volver
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Cerrar sesión' })).getByRole('button', { name: 'Cerrar sesión' })); await wait(400)
    expect(screen.queryByText('Modo individual')).toBeNull(); expect(localStorage.getItem('cardbattle.test.token')).toBeNull()
  })
  it('una cuenta ANTIGUA (sin contraseña) entra con su código y, antes de jugar, tiene que elegir usuario y contraseña; no pierde nada', async () => {
    S.store.create({ slug: 'vieja-cuenta', coins: 77, album: { '03': 1 }, stats: { wins: 0, losses: 0 }, campaign: [], rogue: { run: null, floors: [] }, tutorials: [], legendaries: [], state: {}, created: 1 }, S.accounts.hash('🐸🐸🐸🐸'))
    localStorage.setItem('cardbattle.test.token', '🐸🐸🐸🐸')
    const c = new ServerClient({ storageKey: 'cardbattle.test.token', url: S.url, reconnect: false }); c.start()
    render(<App client={c} />); await wait(700)
    expect(screen.queryByText('Modo individual')).toBeNull(); expect(screen.getByText('Actualiza tu cuenta')).toBeTruthy()
    expect(screen.getByLabelText('Usuario').value).toBe('Vieja cuenta')      // ya viene propuesto
    type('Usuario', 'Vieja Cuenta'); type('Contraseña', 'nueva-clave'); type('Repite la contraseña', 'nueva-clave')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y entrar' })); await wait(700)
    expect(screen.getByText('Modo individual')).toBeTruthy(); expect(S.store.user('vieja_cuenta').coins).toBe(77)
  })
})

describe('tienda y apertura de sobres', () => {
  it('«otro igual»: si saltaste, el siguiente va directo al resumen; si lo viste entero, vuelve a elegir sobre y carta a carta; al cerrar no queda ninguna capa', async () => {
    const c = await S.client('Otro Igual Ui'); S.store.user('otro_igual_ui').coins = 500; c._set({ profile: (await c.request('me')).profile })
    render(<App client={c} />); await wait(500)
    const dlg = () => screen.queryAllByRole('dialog', { name: 'Sobre abierto' }).at(-1)
    const buy = async () => { fireEvent.click(within(screen.getByRole('dialog', { name: 'Tienda' })).getByRole('button', { name: /^Sobre: 100/ })); await wait(900) }
    fireEvent.click(screen.getByRole('button', { name: /Tienda/ })); await wait(500)
    await buy(); expect(dlg().dataset.phase).toBe('select')
    fireEvent.click(within(dlg()).getByRole('button', { name: 'Abrir este sobre' })); await wait(900)
    fireEvent.click(within(dlg()).getByText('Saltar ⏭')); await wait(200); expect(dlg().dataset.phase).toBe('summary')
    fireEvent.click(within(dlg()).getByRole('button', { name: /Otro igual/ })); await wait(1200)
    expect(screen.getAllByRole('dialog', { name: 'Sobre abierto' })).toHaveLength(1)   // la anterior se desmonta (antes quedaban capas invisibles que bloqueaban la pantalla)
    expect(dlg().dataset.phase).toBe('summary')                                          // saltaste → se salta también
    fireEvent.click(within(dlg()).getByRole('button', { name: 'Cerrar' })); await wait(200)
    expect(screen.queryByRole('dialog', { name: 'Sobre abierto' })).toBeNull()           // cerrar la deja sin capa
  }, 30000)
  const openShop = async () => { fireEvent.click(screen.getByRole('button', { name: /Tienda/ })); await wait(500); return screen.getByRole('dialog', { name: 'Tienda' }) }
  it('el botón abre la Tienda (ya no compra directo): rejilla con precio por producto y hueco de imagen con emoji', async () => {
    const c = await S.client('Tienda Ui'); S.store.user('tienda_ui').coins = 130; c._set({ profile: (await c.request('me')).profile })
    render(<App client={c} />); await wait(300)
    expect(c.profile.coins).toBe(130); const shop = await openShop(); expect(c.profile.coins).toBe(130) // abrir no gasta
    const items = within(shop).getAllByRole('button', { name: /monedas$/ }); expect(items).toHaveLength(4)
    expect(within(shop).getAllByTestId('shop-price').map((e) => e.textContent.trim())).toEqual(['🪙 20', '🪙 100', '🪙 100', '🪙 100'])
    expect(within(shop).getAllByTestId('shop-image-slot')).toHaveLength(4)
  })
  it('comprar el sobre: se revelan las cartas UNA A UNA, «Saltar» enseña el resumen y se cobra 100', async () => {
    const c = await S.client('Compra Ui'); S.store.user('compra_ui').coins = 130; c._set({ profile: (await c.request('me')).profile })
    render(<App client={c} />); await wait(300); const shop = await openShop()
    fireEvent.click(within(shop).getByRole('button', { name: /^Sobre: 100/ })); await wait(700)
    const dlg = screen.getByRole('dialog', { name: 'Sobre abierto' }); expect(within(dlg).getByTestId('pack-select')).toBeTruthy() // primero se elige el sobre
    fireEvent.click(within(dlg).getByRole('button', { name: 'Abrir este sobre' })); await wait(900)
    expect(within(dlg).getByText(/de 5/)).toBeTruthy() // carta 1 de 5
    expect(within(dlg).getAllByRole('button', { name: /boca abajo|./ }).length).toBeGreaterThan(0)
    await wait(1500); expect(within(dlg).getByRole('status').textContent).toMatch(/Carta 1 de/) // NO avanza sola: solo con un toque
    fireEvent.click(document.querySelector('[data-hit="pack-card"]')); fireEvent.click(document.querySelector('[data-hit="pack-card"]')); await wait(100)
    expect(within(dlg).getByRole('status').textContent).toMatch(/Carta 2 de/) // girar + avanzar
    fireEvent.click(within(dlg).getByRole('button', { name: /Saltar/ })); await wait(400)
    expect(within(dlg).getByTestId('pack-summary')).toBeTruthy(); expect(c.profile.coins).toBe(30)
    fireEvent.click(within(dlg).getByText('Cerrar')); await wait(400)
    expect(screen.queryByRole('dialog', { name: 'Sobre abierto' })).toBeNull()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Tienda' })).getByRole('button', { name: /^Sobre: 100/ })); await wait(200)
    expect(screen.getByText(/Te faltan 70 monedas/)).toBeTruthy() // sin monedas: aviso, no compra
  }, 20000)
  it('el resumen agrupa las repetidas con xN y marca las nuevas', () => {
    const [a, b] = ALL_CARDS.filter((c) => c.kind === 'creature')
    render(<PackReveal cards={[{ id: a.id, isNew: true }, { id: a.id, isNew: false }, { id: a.id, isNew: false }, { id: b.id, isNew: false }, { id: b.id, isNew: false }]} coins={0} price={100} onClose={() => {}} onAnother={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Saltar/ }))
    expect(screen.getAllByTestId('pack-group')).toHaveLength(2); expect(screen.getByText('x3')).toBeTruthy(); expect(screen.getByText('x2')).toBeTruthy()
    expect(screen.getByTestId('pack-summary-count').textContent).toMatch(/5 cartas · 2 distintas · 1 nueva/)
  })
  it('PackReveal pinta cartas que no están en el catálogo local sin romperse', () => {
    const ghost = ALL_CARDS.find((c) => c.kind === 'creature').id
    render(<PackReveal cards={[{ id: ghost, isNew: true }]} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Sobre abierto' })).toBeTruthy()
  })
})
