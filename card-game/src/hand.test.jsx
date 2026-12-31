// @vitest-environment jsdom
// Mano: arrastrar y soltar. Soltar por encima de la mano = soltar en el campo → onDrop(carta); soltar sobre la mano = nada.
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent, act } from '@testing-library/react'
import Hand from './components/Hand.jsx'

const cards = [
  { uid: 'c1', kind: 'creature', name: 'Uno', type: 'A', image: 'x.png' },
  { uid: 'i1', kind: 'item', name: 'Poción', text: 't', image: 'y.png' },
]
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const drag = async (el, toY) => {
  const at = (y) => ({ clientX: 500, clientY: y, pageX: 500, pageY: y, pointerId: 1, buttons: 1, isPrimary: true })
  fireEvent.pointerDown(el, at(700)); await wait(30)
  for (const y of [690, 640, 560, toY]) { fireEvent.pointerMove(window, at(y)); await wait(30) }
  fireEvent.pointerUp(window, at(toY)); await wait(60)
}

describe('Hand drag & drop', () => {
  it('suelta en el campo → onDrop(carta); suelta sobre la mano → no', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    const onDrop = vi.fn(), onDragState = vi.fn()
    const { container } = render(<Hand cards={cards} onPick={() => {}} onDrop={onDrop} onDragState={onDragState} />)
    const els = container.querySelectorAll('[data-hit="hand-card"]')
    expect(els.length).toBe(2)
    await drag(els[1], 300)                       // al campo
    expect(onDrop).toHaveBeenCalledTimes(1); expect(onDrop.mock.calls[0][0].uid).toBe('i1')
    expect(onDragState).toHaveBeenLastCalledWith(null)
    await drag(els[0], 780)                       // se queda en la mano
    expect(onDrop).toHaveBeenCalledTimes(1)
  })

  it('arrastrar dentro de la mano la reordena y conserva el orden', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true }); Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    const three = [...cards, { uid: 'c2', kind: 'creature', name: 'Dos', type: 'V', image: 'z.png' }]
    const onDrop = vi.fn()
    const { container, rerender } = render(<Hand cards={three} onPick={() => {}} onDrop={onDrop} />)
    const order = () => [...container.querySelectorAll('[data-hit="hand-card"]')].map((e) => e.getAttribute('aria-label'))
    expect(order()).toEqual(['Uno', 'Poción (objeto)', 'Dos'])
    const at = (x, y) => ({ clientX: x, clientY: y, pageX: x, pageY: y, pointerId: 1, buttons: 1, isPrimary: true })
    const el = container.querySelectorAll('[data-hit="hand-card"]')[0]
    fireEvent.pointerDown(el, at(500, 800)); await wait(30)
    for (const x of [540, 600, 680, 720]) { fireEvent.pointerMove(window, at(x, 800)); await wait(30) }
    fireEvent.pointerUp(window, at(720, 800)); await wait(100)
    expect(onDrop).not.toHaveBeenCalled()
    expect(order()).toEqual(['Poción (objeto)', 'Dos', 'Uno'])
    rerender(<Hand cards={[...three, { uid: 'n', kind: 'item', name: 'Nueva', text: 't', image: 'n.png' }]} onPick={() => {}} onDrop={onDrop} />); await wait(50)
    expect(order()).toEqual(['Poción (objeto)', 'Dos', 'Uno', 'Nueva (objeto)'])   // se conserva y la nueva va al final
  })
})
