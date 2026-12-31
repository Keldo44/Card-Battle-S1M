// @vitest-environment jsdom
// Interfaz: botón de la ruleta (sin texto) → casino, tutoriales (foco, bloqueo de clics, preguntas), evento legendario y mesas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within, cleanup } from '@testing-library/react'
import App from './App.jsx'
import MobileApp from './mobile/MobileApp.jsx'
import Casino from './casino/Casino.jsx'
import { Tutorial } from './tutorial/Tutorial.jsx'
import { TUTORIALS } from './tutorial/tutorials.js'
import PackReveal from './components/PackReveal.jsx'
import { ServerContext } from './net/useServer.js'
import { fakeClient } from './test/helpers.js'
import { CASINO_NAME } from './data/casino.js'
import { LEGENDARIES } from './data/legendary.js'
import { LEGEND } from './components/LegendaryReveal.jsx'

// La caché de imágenes real no puede cargar nada en jsdom (no descarga imágenes): se simula «ya precargadas» para que el evento legendario no espere.
vi.mock('./ui/imageCache.js', async (orig) => { const m = await orig(); return { ...m, imageCache: { ...m.imageCache, has: () => true, preload: () => Promise.resolve({ loaded: 0, failed: 0 }), pin() {}, unpin() {} } } })

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
afterEach(cleanup)
beforeEach(() => { Element.prototype.getBoundingClientRect = () => ({ left: 10, top: 10, width: 100, height: 40, right: 110, bottom: 50, x: 10, y: 10 }); Element.prototype.scrollIntoView = () => {} })
const withClient = (c, ui) => <ServerContext.Provider value={c}>{ui}</ServerContext.Provider>

describe('botón del casino en el menú', () => {
  for (const [name, Comp] of [['PC', App], ['móvil', MobileApp]]) {
    it(`${name}: solo una ruleta (sin texto ni el nombre del casino); al pulsarla se entra y SOLO dentro se ve «${CASINO_NAME}»`, async () => {
      render(<Comp client={fakeClient()} />); await wait(300)
      const btn = screen.getByRole('button', { name: 'Ruleta' })
      expect(btn.textContent.trim()).toMatch(/^\p{Extended_Pictographic}/u); expect(btn.textContent).not.toMatch(/casino|ian/i)
      expect(screen.queryByText(new RegExp(CASINO_NAME, 'i'))).toBeNull()
      fireEvent.click(btn); await wait(300)
      expect(screen.getByText(new RegExp(CASINO_NAME))).toBeTruthy()
      for (const t of ['Ruleta', 'Apuestas', 'Blackjack']) expect(screen.getByText(t)).toBeTruthy()
      fireEvent.click(screen.getByText(/Volver/)); await wait(300)
      expect(screen.getByRole('button', { name: 'Ruleta' })).toBeTruthy()
    })
  }
})

describe('tutorial (motor)', () => {
  it('el diálogo avanza con clics; un clic mientras escribe completa el texto; Saltar termina y avisa', async () => {
    const done = vi.fn(); render(<Tutorial id="deckbuilder" onDone={done} />); await wait(50)
    const total = TUTORIALS.deckbuilder.steps.length
    expect(screen.getByTestId('tutorial-text').textContent.length).toBeLessThan(TUTORIALS.deckbuilder.steps[0].text.length) // escribiéndose
    fireEvent.click(screen.getByTestId('tutorial')); expect(screen.getByTestId('tutorial-text').textContent).toBe(TUTORIALS.deckbuilder.steps[0].text)
    fireEvent.click(screen.getByTestId('tutorial')); await wait(30); expect(screen.getByText(`2/${total}`, { exact: false })).toBeTruthy()
    fireEvent.click(screen.getByTestId('tutorial-skip')); expect(done).toHaveBeenCalledTimes(1)
  })
  it('marcador: un borde que brilla sobre el elemento señalado; desenfoca/oscurece la capa (no la página), NO hace scroll y NO toca la página', async () => {
    const hit = vi.fn(), done = vi.fn(), scroll = vi.fn(); Element.prototype.scrollIntoView = scroll
    const { container } = render(<><button data-tut="casino-coins" onClick={hit}>saldo</button><button onClick={hit}>otro</button><Tutorial id="casino" onDone={done} /></>)
    const before = container.innerHTML, style = document.getElementById('root')?.getAttribute('style')
    await wait(30); fireEvent.click(screen.getByTestId('tutorial')); await wait(30); fireEvent.click(screen.getByTestId('tutorial')); await wait(300) // paso 2 = punto casino-coins
    const m = screen.getByTestId('tutorial-marker'); expect(m.className).toMatch(/pointer-events-none/); expect(m.style.borderRadius).toBeTruthy()
    expect(screen.queryByTestId('tutorial-hole')).toBeNull() // el antiguo velo con agujero ya no existe
    // La capa del propio tutorial (un portal aparte, no la página) sí desenfoca/oscurece para centrar el foco en el texto.
    const root = screen.getByTestId('tutorial'); expect(Number(root.style.zIndex)).toBeGreaterThan(90)
    // El velo son 4 paneles (arriba/abajo/izq/der) ALREDEDOR del elemento señalado: ese hueco no tiene blur ni oscurecido, así que se ve nítido.
    const veils = screen.getAllByTestId('tutorial-veil'); expect(veils).toHaveLength(4); expect(veils.map((v) => v.dataset.veil).sort()).toEqual(['bottom', 'left', 'right', 'top'])
    expect(root.style.backdropFilter || '').toBe('') // la capa raíz no filtra nada (si no, también desenfocaría lo señalado)
    expect(scroll).not.toHaveBeenCalled(); expect(container.innerHTML).toBe(before); expect(document.getElementById('root')?.getAttribute('style')).toBe(style) // la página, intacta: el blur es de la capa del tutorial, no de la página
    fireEvent.click(screen.getByTestId('tutorial')); expect(hit).not.toHaveBeenCalled() // los clics no llegan a la página
  })
  it('un paso sin punto no dibuja marcador', async () => {
    render(<Tutorial id="menu" onDone={() => {}} />); await wait(60); expect(screen.queryByTestId('tutorial-marker')).toBeNull()
  })
  it('al construir sus nombres las cartas de los personajes existen: Iván 09, Ian 19, Carlos 27, Gonzalo 56-1 y Mario 57-1', async () => {
    const { CAST } = await import('./tutorial/tutorials.js'); const { ALL_CARDS } = await import('./data/cardRows.js')
    expect(Object.fromEntries(Object.entries(CAST).map(([k, v]) => [k, v.card]))).toEqual({ ivan: '09', ian: '19', carlos: '27', gonzalo: '56-1', mario: '57-1' })
    for (const c of Object.values(CAST)) expect(ALL_CARDS.some((x) => x.id === c.card), c.card).toBe(true)
  })
  it('quién da cada tutorial: menú/tienda Iván · casino (todas las mesas) Ian · constructor Carlos · partida Gonzalo y Mario; nadie hace preguntas', async () => {
    const who = (id) => [...new Set(TUTORIALS[id].steps.map((s) => s.who))].sort()
    expect(who('menu')).toEqual(['ivan']); expect(who('shop')).toEqual(['ivan']); expect(who('deckbuilder')).toEqual(['carlos'])
    expect(who('game')).toEqual(['gonzalo', 'mario'])
    for (const id of ['casino', 'casino_roulette', 'casino_blackjack', 'casino_fights']) expect(who(id), id).toEqual(['ian'])
    for (const t of Object.values(TUTORIALS)) for (const s of t.steps) { expect(s.ask).toBeUndefined(); expect(s.options).toBeUndefined(); expect(s.text).not.toMatch(/\?\s*$/) }
  })
  it('todos los puntos de tutoriales.txt existen como data-tut en el código; el archivo se lee sin errores', async () => {
    const { TUTORIAL_ERRORS } = await import('./tutorial/tutorials.js'); expect(TUTORIAL_ERRORS).toEqual([])
    const fs = await import('node:fs'); const path = await import('node:path')
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.match(/\.jsx$/) && !e.name.includes('test') ? [path.join(d, e.name)] : []))
    const code = walk(path.resolve(__dirname)).map((f) => fs.readFileSync(f, 'utf8')).join('\n')
    for (const [id, t] of Object.entries(TUTORIALS)) for (const s of t.steps) if (s.point) {
      const direct = code.includes(`data-tut="${s.point}"`) || code.includes(`data-tut={'${s.point}'}`) || code.includes(`'${s.point}'`) || code.includes(`tut="${s.point}"`)
      expect(direct, `${id}: punto «${s.point}»`).toBe(true)
    }
  })
})

describe('tutoriales.txt (lector)', () => {
  it('lee personajes, páginas, diálogos y puntos; ignora comentarios y líneas vacías', async () => {
    const { parseTutorials } = await import('./tutorial/parse.js')
    const r = parseTutorials('# nota\n[personajes]\nana | Ana | 05 | 🙂\n\n[pag]\nana: Hola: ¿qué tal?\nana: Mira -> boton-1\n')
    expect(r.errors).toEqual([]); expect(r.CAST.ana).toEqual({ name: 'Ana', emoji: '🙂', portrait: 'ana', card: '05' })
    expect(r.TUTORIALS.pag.steps).toEqual([{ who: 'ana', text: 'Hola: ¿qué tal?' }, { who: 'ana', text: 'Mira', point: 'boton-1', spot: '[data-tut="boton-1"]' }])
  })
  it('un error no rompe nada: se ignora esa línea y se informa con su número', async () => {
    const { parseTutorials } = await import('./tutorial/parse.js')
    const r = parseTutorials('[personajes]\nana | Ana\n[p]\nbob: ¿quién soy?\nesto no es un diálogo\nana: Vale\n')
    expect(r.TUTORIALS.p.steps).toHaveLength(1); expect(r.errors).toHaveLength(2); expect(r.errors[0]).toMatch(/línea 4.*bob/); expect(r.errors[1]).toMatch(/línea 5/)
  })
})

describe('legendaria en la apertura de sobres', () => {
  it('al salir la carta camuflada salta el evento dorado; tras verlo se muestra la carta y el resumen la agrupa aparte', async () => {
    const leg = LEGENDARIES[0]
    render(<PackReveal cards={[{ id: leg.base, isNew: true, legendary: leg.id, firstLegendary: true }, { id: leg.base, isNew: false }]} onClose={() => {}} />)
    expect(screen.getByTestId('legendary')).toBeTruthy(); expect(screen.getByText('¡LEGENDARIA!')).toBeTruthy(); expect(screen.getByText(new RegExp(leg.name.split('·')[0].trim()))).toBeTruthy()
    fireEvent.click(screen.getByTestId('legendary')); expect(screen.getByTestId('legendary')).toBeTruthy() // demasiado pronto: no se salta
    await wait(LEGEND.MIN_MS + 200); fireEvent.click(screen.getByTestId('legendary')); await wait(100)
    expect(screen.queryByTestId('legendary')).toBeNull()
    fireEvent.click(screen.getByText('Saltar ⏭')); await wait(300)
    expect(within(screen.getByTestId('pack-summary')).getAllByTestId('pack-group')).toHaveLength(2) // la legendaria y la normal (misma base) no se mezclan
  })
  it('las legendarias van PRIMERO: con la legendaria en 2.ª posición el evento salta antes de revelar la carta 1, y después se revela todo en orden sin repetirlo', async () => {
    const leg = LEGENDARIES[0]
    render(<PackReveal cards={[{ id: '02', isNew: true }, { id: leg.base, isNew: false, legendary: leg.id }, { id: '03', isNew: false }]} onClose={() => {}} />)
    expect(screen.getByTestId('legendary')).toBeTruthy()                                     // al instante, sin tocar nada
    expect(screen.queryByText('Saltar ⏭')).toBeNull(); expect(screen.queryByText(/Carta 1 de 3/)).toBeNull(); expect(screen.queryByTestId('pack-summary')).toBeNull() // aún no se ha presentado ninguna carta
    await wait(LEGEND.MIN_MS + 200); fireEvent.click(screen.getByTestId('legendary')); await wait(300)
    expect(screen.queryByTestId('legendary')).toBeNull(); expect(screen.getByRole('status').textContent).toMatch(/Carta 1 de 3/)
    const card = () => document.querySelector('[data-hit="pack-card"]')
    fireEvent.click(card()); fireEvent.click(card()); await wait(100)                         // gira la 1.ª y pasa a la 2.ª (la legendaria)
    fireEvent.click(card()); await wait(100)
    expect(screen.getByText('★ LEGENDARIA ★')).toBeTruthy(); expect(screen.queryByTestId('legendary')).toBeNull() // sale en su sitio con su sello, sin repetir la animación
  }, 15000)
  it('«Saltar» tras el evento va al resumen (nada queda sin animar porque las legendarias ya se vieron)', async () => {
    const leg = LEGENDARIES[0]
    render(<PackReveal cards={[{ id: '02', isNew: true }, { id: leg.base, isNew: false, legendary: leg.id }, { id: '03', isNew: false }]} onClose={() => {}} />)
    await wait(LEGEND.MIN_MS + 200); fireEvent.click(screen.getByTestId('legendary')); await wait(300)
    fireEvent.click(screen.getByText('Saltar ⏭')); await wait(100)
    expect(screen.queryByTestId('legendary')).toBeNull(); expect(screen.getByTestId('pack-summary')).toBeTruthy()
  }, 15000)
  it('apertura MASIVA con varias legendarias: se reproducen TODAS seguidas (1 de 2, 2 de 2) y solo entonces aparece la cuadrícula', async () => {
    const leg = LEGENDARIES[0], plain = ['02', '03', '04', '05', '06', '07'].map((id) => ({ id, isNew: false }))
    const cards = [...plain.slice(0, 3), { id: leg.base, isNew: false, legendary: leg.id }, ...plain.slice(3), { id: leg.base, isNew: true, legendary: leg.id }] // 8 cartas > BULK_FROM
    render(<PackReveal cards={cards} onClose={() => {}} />)
    expect(screen.getByTestId('legendary')).toBeTruthy(); expect(screen.getByText('Legendaria 1 de 2')).toBeTruthy(); expect(screen.queryByTestId('bulk-grid')).toBeNull()
    await wait(LEGEND.MIN_MS + 200); fireEvent.click(screen.getByTestId('legendary')); await wait(300)
    expect(screen.getByText('Legendaria 2 de 2')).toBeTruthy(); expect(screen.queryByTestId('bulk-grid')).toBeNull()
    await wait(LEGEND.MIN_MS + 200); fireEvent.click(screen.getByTestId('legendary')); await wait(300)
    expect(screen.queryByTestId('legendary')).toBeNull(); expect(screen.getByTestId('bulk-grid')).toBeTruthy(); expect(screen.getAllByTestId('bulk-card')).toHaveLength(8)
  }, 20000)
  it('un sobre sin legendarias no dispara el evento', async () => {
    render(<PackReveal cards={[{ id: '02', isNew: true }]} onClose={() => {}} />); expect(screen.queryByTestId('legendary')).toBeNull()
  })
})

describe('mesas del casino (cliente con servidor simulado)', () => {
  it('ruleta: apostar suma al total, el botón Girar se bloquea sin saldo y el resultado se muestra al terminar la animación', async () => {
    const c = fakeClient({ coins: 100 }); c.roulette = vi.fn(async (bets) => ({ n: 17, bet: bets.reduce((s, b) => s + b.amount, 0), payout: 0, net: -10 }))
    render(withClient(c, <Casino onExit={() => {}} startAt="roulette" />)); await wait(100)
    fireEvent.click(screen.getByLabelText('Apostar a Rojo')); expect(screen.getByTestId('roulette-total').textContent).toBe('10')
    fireEvent.click(screen.getByLabelText('Apostar a Rojo')); expect(screen.getByTestId('roulette-total').textContent).toBe('20')
    fireEvent.click(screen.getByText('Quitar apuestas')); expect(screen.getByTestId('roulette-total').textContent).toBe('0')
    expect(screen.getByText(/Girar/).disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('Apostar a 17')); fireEvent.click(screen.getByText(/Girar/)); await wait(50)
    expect(c.roulette).toHaveBeenCalledWith([{ type: 'straight', value: 17, amount: 10 }]); expect(screen.queryByTestId('roulette-result')).toBeNull() // aún girando
    await wait(4000); expect(screen.getByTestId('roulette-result').textContent).toMatch(/17/); expect(screen.getByTestId('roulette-result').textContent).toMatch(/Pierdes 10/)
  }, 15000)
  it('blackjack: reparte, muestra la carta oculta del dealer y el resultado', async () => {
    const c = fakeClient({ coins: 100 })
    c.bjDeal = vi.fn(async () => ({ state: 'playing', bet: 25, player: [{ r: '9', s: '♠' }, { r: '7', s: '♥' }], dealer: [{ r: 'K', s: '♦' }, { hidden: true }], playerTotal: 16, dealerTotal: null, canDouble: false }))
    c.bjAct = vi.fn(async () => ({ state: 'done', bet: 25, outcome: 'win', payout: 50, net: 25, player: [{ r: '9', s: '♠' }, { r: '7', s: '♥' }], dealer: [{ r: 'K', s: '♦' }, { r: '8', s: '♣' }], playerTotal: 16, dealerTotal: 18 }))
    render(withClient(c, <Casino onExit={() => {}} startAt="blackjack" />)); await wait(100)
    fireEvent.click(screen.getByText(/Repartir/)); await wait(600)
    expect(screen.getByLabelText('Carta oculta')).toBeTruthy(); expect(screen.getByTestId('bj-total').textContent).toMatch(/16/)
    fireEvent.click(screen.getByText('Plantarme')); await wait(600)
    expect(screen.getByTestId('bj-outcome').textContent).toMatch(/Ganas.*\+25/); expect(screen.queryByLabelText('Carta oculta')).toBeNull()
  })
  it('apuestas: muestra las dos cuotas, exige elegir y reproduce el combate', async () => {
    const c = fakeClient({ coins: 100 })
    const f = (id, odds) => ({ id, name: 'Luchador ' + id, type: 'A', attack: 4, hp: 10, style: 'agresiva', odds })
    c.newMatch = vi.fn(async () => ({ matchId: 'm1', a: f('01', 3.2), b: f('02', 1.3) }))
    c.betMatch = vi.fn(async () => ({ winner: 'a', won: true, odds: 3.2, bet: 10, payout: 32, net: 22, events: [{ who: 'a', kind: 'hit', dmg: 5, a: 10, b: 5 }, { who: 'a', kind: 'crit', dmg: 5, a: 10, b: 0 }] }))
    render(withClient(c, <Casino onExit={() => {}} startAt="fights" />)); await wait(200)
    expect(screen.getByText('1:3.2')).toBeTruthy(); expect(screen.getByText('1:1.3')).toBeTruthy(); expect(screen.getByText('Elige a tu favorito').disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/Apostar por Luchador 01/)); fireEvent.click(screen.getByText(/Apostar 25/)); await wait(50)
    expect(c.betMatch).toHaveBeenCalledWith('m1', 'a', 25); await wait(2000)
    expect(screen.getByTestId('fight-result').textContent).toMatch(/Aciertas/)
  }, 15000)
})
