// @vitest-environment jsdom
// Casino móvil: menú radial, tabla vertical y saldo → Tienda.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import Casino from '../casino/Casino.jsx'
import { MOBILE_TABLES } from './casino/index.js'
import { MShop } from './MProfile.jsx'
import { ServerContext } from '../net/useServer.js'
import { fakeClient } from '../test/helpers.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
afterEach(cleanup)
beforeEach(() => { Element.prototype.scrollTo = () => {} })
const show = async (c, props = {}) => {
  render(<ServerContext.Provider value={c}><Casino onExit={() => {}} startAt="roulette" views={MOBILE_TABLES} renderShop={(open, onClose) => <MShop open={open} onClose={onClose} />} {...props} /></ServerContext.Provider>)
  await wait(100)
}
const radial = (name) => { fireEvent.click(screen.getByText('Apostar')); fireEvent.click(screen.getByRole('button', { name: new RegExp(name) })) }
const total = () => screen.getByTestId('roulette-total').textContent

describe('ruleta móvil', () => {
  it('«Todo al rojo/negro» pone todo el saldo en una sola apuesta, sin girar; ↶ recupera lo anterior', async () => {
    const c = fakeClient({ coins: 130 }); c.roulette = vi.fn(async () => ({ n: 3, bet: 130, payout: 260, net: 130 }))
    await show(c)
    radial('Todo al rojo'); expect(total()).toBe('130'); expect(c.roulette).not.toHaveBeenCalled()
    radial('Todo al negro'); expect(total()).toBe('130')
    fireEvent.click(screen.getByLabelText('Deshacer la última ficha'))
    fireEvent.click(screen.getByText('Girar')); await wait(50)
    expect(c.roulette).toHaveBeenCalledWith([{ type: 'red', value: undefined, amount: 130 }])
  })
  it('con menos del mínimo no apuesta y avisa', async () => {
    await show(fakeClient({ coins: 3 })); radial('Todo al rojo')
    expect(total()).toBe('0'); expect(screen.getByRole('alert').textContent).toMatch(/suficientes/)
  })
  it('«Número libre» abre la tabla vertical con 37 números y el resto de apuestas', async () => {
    await show(fakeClient({ coins: 100 })); radial('Número libre'); await wait(50)
    expect(screen.getByTestId('number-table').children).toHaveLength(37)
    fireEvent.click(screen.getByLabelText('Apostar a 0')); fireEvent.click(screen.getByLabelText('Apostar a 17')); expect(total()).toBe('20')
    fireEvent.click(screen.getByRole('tab', { name: 'Otras apuestas' }))
    expect(screen.getByTestId('outside-table').children).toHaveLength(12)
  })
})

describe('saldo del casino → Tienda', () => {
  it('abre la Tienda sin salir de la mesa ni perder la apuesta', async () => {
    await show(fakeClient({ coins: 100 })); radial('Todo al negro')
    fireEvent.click(screen.getByLabelText(/Abrir la Tienda/)); await wait(50)
    expect(screen.getByRole('dialog', { name: /Tienda/ })).toBeTruthy(); expect(total()).toBe('100')
  })
  it('se bloquea mientras gira la ruleta', async () => {
    const c = fakeClient({ coins: 100 }); c.roulette = vi.fn(() => new Promise(() => {}))
    await show(c); radial('Todo al rojo'); fireEvent.click(screen.getByText('Girar')); await wait(20)
    expect(screen.getByLabelText(/Abrir la Tienda/).disabled).toBe(true)
  })
})
