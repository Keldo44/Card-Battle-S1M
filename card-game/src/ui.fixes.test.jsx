// @vitest-environment jsdom
// Zoom siempre a la derecha, sin estados rotos al pasar rápido, insignias de estados con explicación, nombre de objeto completo.
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { PreviewProvider, usePreview } from './components/CardPreview.jsx'
import StatusBadges from './components/StatusBadges.jsx'
import { ItemFlash } from './components/Effects.jsx'
import { STATUS_REGISTRY, statusInfo } from './engine/statusEffects.js'
import { TYPES } from './data/types.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
afterEach(cleanup)
const A = { uid: 'a', kind: 'creature', name: 'Carta A', type: 'A', attack: 3, hp: 5, maxHp: 5, rank: 1, statuses: [], image: 'a.png' }
const F = { uid: 'f', kind: 'creature', name: 'Carta F', type: 'F', attack: 3, hp: 5, maxHp: 5, rank: 1, statuses: [], image: 'f.png' }
const cards = { a: A, f: F }
function Tiles() { const { bind } = usePreview(); return <>{[A, F].map((c) => <div key={c.uid} data-testid={c.uid} {...bind(c)} />)}</> }
const rightHalf = () => { Element.prototype.getBoundingClientRect = () => ({ left: 900, right: 1000, top: 0, bottom: 100, width: 100, height: 100 }) }
const leftHalf = () => { Element.prototype.getBoundingClientRect = () => ({ left: 10, right: 110, top: 0, bottom: 100, width: 100, height: 100 }) }
Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true })

describe('zoom de carta', () => {
  it('sale SIEMPRE a la derecha, también con la carta en la mitad derecha', async () => {
    for (const place of [rightHalf, leftHalf]) {
      place(); const { unmount } = render(<PreviewProvider resolve={(u) => cards[u]}><Tiles /></PreviewProvider>)
      fireEvent.mouseEnter(screen.getByTestId('a')); await wait(200)
      const aside = document.querySelector('aside.fixed'); expect(aside.style.right).toBe('16px'); expect(aside.style.left).toBe(''); expect(aside.style.opacity).toBe('1')
      unmount()
    }
  })
  it('en modo auto (constructor/mapa) sigue yendo al lado contrario', async () => {
    rightHalf(); render(<PreviewProvider resolve={(u) => cards[u]} side="auto"><Tiles /></PreviewProvider>)
    fireEvent.mouseEnter(screen.getByTestId('a')); await wait(200); expect(document.querySelector('aside.fixed').style.left).toBe('16px')
  })
  it('pasar rápido de una carta a otra deja el nombre y el color del tipo de la ÚLTIMA', async () => {
    rightHalf(); render(<PreviewProvider resolve={(u) => cards[u]}><Tiles /></PreviewProvider>)
    for (let i = 0; i < 6; i++) { // vaivén rápido A ↔ F, terminando en F
      fireEvent.mouseEnter(screen.getByTestId('a')); await wait(20); fireEvent.mouseLeave(screen.getByTestId('a'))
      fireEvent.mouseEnter(screen.getByTestId('f')); await wait(20); fireEvent.mouseLeave(screen.getByTestId('f'))
    }
    fireEvent.mouseEnter(screen.getByTestId('a')); await wait(60); fireEvent.mouseLeave(screen.getByTestId('a')); fireEvent.mouseEnter(screen.getByTestId('f')); await wait(300)
    const aside = document.querySelector('aside.fixed'), chip = [...aside.querySelectorAll('span')].find((x) => x.textContent === TYPES.F.name)
    expect(aside.textContent).toContain('Carta F'); expect(aside.textContent).not.toContain('Carta A')
    expect(chip.style.background).toBe('rgb(239, 68, 68)')               // el color es el de F (#ef4444), no el de A
    fireEvent.mouseLeave(screen.getByTestId('f')); await wait(300); expect(aside.style.opacity).toBe('0') // y se oculta bien
  })
})

describe('bufos y debufos', () => {
  it('todo estado del registro tiene icono, tipo y explicación', () => {
    for (const [id, r] of Object.entries(STATUS_REGISTRY)) {
      const i = statusInfo({ id, turns: 2, bonusAtk: 2, reduce: 1, hp: 4, value: 3 })
      expect(i.icon, id).not.toBe('❔'); expect(['buff', 'debuff', 'neutral'], id).toContain(i.kind); expect(i.desc.length, id).toBeGreaterThan(10); expect(r.desc, id).toBeTypeOf('function')
    }
  })
  it('muestra una insignia por estado junto a la carta y explica al pasar el ratón', async () => {
    render(<StatusBadges card={{ ...A, origType: 'V', statuses: [{ id: 'stun', turns: 2 }, { id: 'atk_up', bonusAtk: 2, turns: 3 }] }} />)
    const badges = screen.getAllByRole('button'); expect(badges.length).toBe(3)  // aturdido, +ATK y cambio de tipo
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.mouseEnter(badges[0]); await wait(30)
    expect(screen.getByRole('tooltip').textContent).toContain('No puede atacar'); expect(screen.getByRole('tooltip').textContent).toContain('2 turnos')
    fireEvent.mouseLeave(badges[0]); await wait(30); expect(screen.queryByRole('tooltip')).toBeNull()
  })
  it('sin estados no pinta nada', () => { const { container } = render(<StatusBadges card={A} />); expect(container.firstChild).toBeNull() })
})

describe('aviso de objeto', () => {
  it('el nombre largo se ve completo (sin recorte ni ancho fijo)', () => {
    const name = 'Una botella de agua enorme y muy larga que no debe cortarse'
    render(<ItemFlash item={{ uid: 'i', kind: 'item', name, text: 't', image: 'i.png' }} side="p1" />)
    const label = screen.getAllByText(name).find((e) => e.tagName === 'DIV'); expect(label).toBeTruthy()
    expect(label.className).toContain('w-max'); expect(label.className).not.toContain('truncate'); expect(label.className).not.toContain('overflow-hidden')
  })
})
