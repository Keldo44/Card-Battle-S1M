// @vitest-environment jsdom
// Selector de sobres (carrusel 3D de PC · pila 2D de móvil), flujo select → legendaria → reveal y ajuste responsive del casino.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react'
import PackSelect from './components/PackSelect.jsx'
import PackReveal from './components/PackReveal.jsx'
import Casino, { FIT_MIN_SCALE } from './casino/Casino.jsx'
import { ServerContext } from './net/useServer.js'
import { fakeClient } from './test/helpers.js'
import { LEGENDARIES } from './data/legendary.js'

vi.mock('./ui/imageCache.js', async (orig) => { const m = await orig(); return { ...m, imageCache: { ...m.imageCache, has: () => true, preload: () => Promise.resolve({ loaded: 0, failed: 0 }), pin() {}, unpin() {} } } })
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
afterEach(cleanup)

describe('selector de sobres · PC (carrusel 3D)', () => {
  it('muestra un anillo con un botón por sobre; el de delante se abre al hacer clic', async () => {
    const onPick = vi.fn(); render(<PackSelect n={3} variant="3d" onPick={onPick} />)
    expect(screen.getByTestId('pack-select').dataset.variant).toBe('3d'); expect(screen.getAllByRole('button', { name: /^Sobre \d$/ })).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Sobre 1' })); await wait(800); expect(onPick).toHaveBeenCalledTimes(1); expect(onPick).toHaveBeenCalledWith(0)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir este sobre' })); await wait(800); expect(onPick).toHaveBeenCalledTimes(1) // nunca dos veces
  })
  it('clic en un sobre lateral lo trae al frente; ← → giran; Enter abre el que está delante', async () => {
    const onPick = vi.fn(); render(<PackSelect n={3} variant="3d" onPick={onPick} />)
    const ring = screen.getByTestId('pack-carousel'); expect(ring.dataset.front).toBe('0')
    fireEvent.keyDown(ring, { key: 'ArrowRight' }); await wait(1800); expect(ring.dataset.front).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Sobre 3' })); await wait(1800); expect(ring.dataset.front).toBe('2'); expect(onPick).not.toHaveBeenCalled() // solo gira
    fireEvent.keyDown(ring, { key: 'Enter' }); await wait(800); expect(onPick).toHaveBeenCalledWith(2)
  })
  it('arrastrar gira el anillo y NO cuenta como clic (no abre)', async () => {
    const onPick = vi.fn(); render(<PackSelect n={3} variant="3d" onPick={onPick} />)
    const ring = screen.getByTestId('pack-carousel')
    fireEvent.pointerDown(ring, { clientX: 400, pointerId: 1, button: 0 }); fireEvent.pointerMove(ring, { clientX: 300, pointerId: 1 }); fireEvent.pointerMove(ring, { clientX: 180, pointerId: 1 }); fireEvent.pointerUp(ring, { pointerId: 1 })
    await wait(1800); expect(ring.dataset.front).not.toBe('0'); expect(onPick).not.toHaveBeenCalled()
  })
})

describe('selector de sobres · móvil (pila 2D)', () => {
  it('es otra variante (pila, sin anillo) y «Abrir este sobre» abre el de arriba', async () => {
    const onPick = vi.fn(); render(<PackSelect n={3} variant="2d" onPick={onPick} />)
    expect(screen.getByTestId('pack-select').dataset.variant).toBe('2d'); expect(screen.getByTestId('pack-stack')).toBeTruthy(); expect(screen.queryByTestId('pack-carousel')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir este sobre' })); await wait(900); expect(onPick).toHaveBeenCalledWith(0)
  })
  it('deslizar (aquí con el teclado) pasa al siguiente sobre sin abrir nada', async () => {
    const onPick = vi.fn(); render(<PackSelect n={3} variant="2d" onPick={onPick} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Sobre 1' }), { key: 'ArrowRight' }); await wait(700)
    expect(screen.getByRole('button', { name: 'Sobre 2' })).toBeTruthy(); expect(onPick).not.toHaveBeenCalled()
  })
  it('sin variante usa el carrusel 3D (PC)', () => { render(<PackSelect n={3} onPick={() => {}} />); expect(screen.getByTestId('pack-select').dataset.variant).toBe('3d') })
})

describe('flujo completo: elegir sobre → legendaria primero → cartas', () => {
  it('tras elegir el sobre salta la legendaria ANTES de la carta 1', async () => {
    const leg = LEGENDARIES[0]
    render(<PackReveal choosePack={3} variant="3d" cards={[{ id: '02', isNew: true }, { id: leg.base, legendary: leg.id }]} onClose={() => {}} />)
    expect(screen.queryByTestId('legendary')).toBeNull(); expect(screen.getByTestId('pack-select')).toBeTruthy() // la legendaria no se filtra antes de elegir
    fireEvent.click(screen.getByRole('button', { name: 'Abrir este sobre' })); await wait(900)
    expect(screen.getByTestId('legendary')).toBeTruthy(); expect(screen.queryByText(/Carta 1 de/)).toBeNull()
  })
})

describe('«otro igual»: recuerda si saltaste la apertura anterior', () => {
  const plain = [{ id: '02', isNew: true }, { id: '03', isNew: false }]
  const phase = () => document.querySelector('[role=dialog]')?.dataset.phase
  it('autoSkip (la anterior se saltó) → sin elegir sobre ni carta a carta: directo al resumen', async () => {
    render(<PackReveal cards={plain} choosePack={3} autoSkip onClose={() => {}} />)
    expect(phase()).toBe('summary'); expect(screen.queryByTestId('pack-select')).toBeNull(); expect(screen.getByTestId('pack-summary')).toBeTruthy()
  })
  it('autoSkip NO se salta las legendarias: el evento sale primero y luego va al resumen', async () => {
    const leg = LEGENDARIES[0], onSkip = vi.fn()
    render(<PackReveal cards={[{ id: '02', isNew: true }, { id: leg.base, legendary: leg.id }]} choosePack={3} autoSkip onSkipChange={onSkip} onClose={() => {}} />)
    expect(phase()).toBe('legend'); expect(screen.getByTestId('legendary')).toBeTruthy()
    await wait(3000); fireEvent.click(screen.getByTestId('legendary')); await wait(300)
    expect(screen.queryByTestId('legendary')).toBeNull(); expect(phase()).toBe('summary'); expect(onSkip).not.toHaveBeenCalled() // llegar solo no cambia la preferencia
  }, 10000)
  it('sin autoSkip: Saltar avisa onSkipChange(true); verlo entero carta a carta avisa onSkipChange(false)', async () => {
    const a = vi.fn(); const { unmount } = render(<PackReveal cards={plain} onSkipChange={a} onClose={() => {}} />)
    fireEvent.click(screen.getByText('Saltar ⏭')); await wait(50); expect(a).toHaveBeenCalledWith(true); expect(phase()).toBe('summary'); unmount()
    const b = vi.fn(); render(<PackReveal cards={plain} onSkipChange={b} onClose={() => {}} />)
    const card = () => document.querySelector('[data-hit="pack-card"]')
    for (let k = 0; k < 4; k++) { fireEvent.click(card() || document.body); await wait(60) }
    expect(phase()).toBe('summary'); expect(b).toHaveBeenCalledWith(false); expect(b).not.toHaveBeenCalledWith(true)
  })
  it('apertura masiva: el botón pasa de «Saltar» a «Ver resumen» al revelar todo, y eso NO cuenta como saltar', async () => {
    const a = vi.fn(), cards = Array.from({ length: 8 }, (_, k) => ({ id: ['02', '03', '04', '05', '06', '07', '08', '09'][k], isNew: false }))
    render(<PackReveal cards={cards} onSkipChange={a} onClose={() => {}} />)
    expect(screen.getByText('Saltar ⏭')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Ver resumen ▶')).toBeTruthy(), { timeout: 20000 }) // jsdom es lento pintando la cuadrícula (en el navegador son 90 ms por carta)
    fireEvent.click(screen.getByText('Ver resumen ▶')); await wait(50); expect(phase()).toBe('summary'); expect(a).toHaveBeenCalledWith(false)
  }, 30000)
})

describe('casino responsive', () => {
  const dims = (w, h, sh) => { const d = (k, v) => Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v }); d('clientWidth', w); d('clientHeight', h); d('scrollHeight', sh); d('offsetHeight', sh); d('offsetWidth', w) }
  const open = () => render(<ServerContext.Provider value={fakeClient({ coins: 100 })}><Casino onExit={() => {}} /></ServerContext.Provider>)
  beforeEach(() => { Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40, x: 0, y: 0 }) })
  it('móvil (390 px): NO se encoge aunque no quepa en alto; se desplaza en vertical', async () => {
    dims(390, 500, 900); open(); await wait(50)
    const st = screen.getByTestId('casino-stage'); expect(st.dataset.scale).toBe('1.00'); expect(st.style.overflowY).toBe('auto')
  })
  it('pantalla ancha (1200 px): si no cabe en alto se reduce (sin bajar del mínimo) y no muestra barra', async () => {
    dims(1200, 500, 900); open(); await wait(50)
    const st = screen.getByTestId('casino-stage'); expect(Number(st.dataset.scale)).toBeCloseTo(0.56, 1); expect(Number(st.dataset.scale)).toBeGreaterThanOrEqual(FIT_MIN_SCALE); expect(st.style.overflowY).toBe('hidden')
  })
  it('el tapete de la ruleta hace scroll horizontal dentro de su panel (la página no se desborda)', async () => {
    dims(390, 700, 700); render(<ServerContext.Provider value={fakeClient({ coins: 100 })}><Casino onExit={() => {}} startAt="roulette" /></ServerContext.Provider>); await wait(100)
    expect(screen.getByTestId('roulette-scroll').className).toMatch(/overflow-x-auto/); expect(screen.getByTestId('casino-stage').className).toMatch(/overflow-x-hidden/)
  })
})
