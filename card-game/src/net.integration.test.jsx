// @vitest-environment jsdom
import { it, expect, afterAll } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { startServer } from './test/server.js'
import App from './App.jsx'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let S
afterAll(() => S?.close())
it('dos clientes con cuenta, por «Partida rápida»: ambos ven el tablero (también el segundo en conectarse)', async () => {
  S = await startServer()
  const [ca, cb] = [await S.client('Ana'), await S.client('Berta')]
  const a = render(<App client={ca} />), b = render(<App client={cb} />)
  const go = async (u) => { fireEvent.click(within(u.container).getByText('Online')); await wait(400); fireEvent.click(within(u.container).getByText('Partida rápida')) }
  await go(a); await wait(300); await go(b)
  await wait(6000)
  expect(a.container.textContent).not.toMatch(/Sincronizando|Buscando/); expect(b.container.textContent).not.toMatch(/Sincronizando|Buscando/)
  expect(a.container.textContent).toMatch(/berta/i); expect(b.container.textContent).toMatch(/ana/i) // cada uno ve el nombre del rival
}, 30000)
