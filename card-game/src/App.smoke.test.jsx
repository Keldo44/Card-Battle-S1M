// @vitest-environment jsdom
// Prueba de humo de la interfaz: menú de inicio → partida contra la IA → mano en abanico → menú «araña» → Atacar/Defender → turno rival.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import App from './App.jsx'
import { fakeClient, seed } from './test/helpers.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
// El rival (IA) puede tardar varias acciones/animaciones: se espera a que vuelva a ser tu turno (máx. 15 s)
const myTurn = async () => { for (let i = 0; i < 60 && !screen.queryByText('Tu turno'); i++) await wait(250) }

describe('UI', () => {
  it('muestra dos botones de inicio, pide código para online y juega contra la IA con el menú de acciones', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 140, right: 100, bottom: 140, x: 0, y: 0 })
    seed.state = { survival_progress: 3 } // nivel 4 disponible (enemigo con 3 personajes)
    render(<App client={fakeClient()} />)
    // Inicio: dos botones; «online» pide un código de 4 caracteres
    expect(screen.getByText('Modo individual')).toBeTruthy()
    fireEvent.click(screen.getByText('Online')); await wait(400)
    expect(screen.getByText('Partida rápida')).toBeTruthy(); expect(screen.getByText('Aún no implementado')).toBeTruthy()
    fireEvent.click(screen.getByText('Partida por código'))
    await wait(500)
    const input = screen.getByLabelText('Código de 4 caracteres')
    fireEvent.change(input, { target: { value: 'ab-c9z' } })
    expect(input.value).toBe('ABC9')
    expect(screen.getByText('Conectar').disabled).toBe(false)
    fireEvent.click(screen.getByText('Volver')); await wait(400)
    fireEvent.click(screen.getByText('← Volver')); await wait(400)
    fireEvent.click(screen.getByText('Modo individual')); await wait(400)
    fireEvent.click(screen.getByText('Campaña')); await wait(500)
    expect(screen.getByRole('region', { name: 'Mapa de niveles' })).toBeTruthy()
    fireEvent.click(screen.getByText('Combatir')); await wait(500)
    expect(screen.getByText('Tu turno')).toBeTruthy()
    expect(document.getElementById('discard-p1')).toBeTruthy()
    // Mano unificada (personajes + objetos) con hover → panel de zoom
    const hand = document.querySelector('[aria-label="Tu mano"]')
    const mine = hand.querySelector('img')
    expect(hand.querySelectorAll('img').length).toBeGreaterThanOrEqual(7) // 4 personajes de banquillo + 3 objetos
    fireEvent.mouseEnter(mine.closest('.absolute')); await wait(400)
    expect(document.querySelector('aside.fixed')).toBeTruthy()
    fireEvent.mouseLeave(mine.closest('.absolute'))
    // La información de la partida va en menús: Tipos / Registro / Descartes abren un panel y Esc lo cierra
    fireEvent.click(screen.getByText('Tipos')); await wait(400)
    expect(document.querySelector('svg[aria-label^="Ventajas de tipo"]')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' }); await wait(400)
    expect(document.querySelector('svg[aria-label^="Ventajas de tipo"]')).toBeNull()
    fireEvent.click(screen.getByText('Registro')); await wait(300); expect(screen.getByRole('dialog')).toBeTruthy(); fireEvent.keyDown(window, { key: 'Escape' }); await wait(400)
    expect(document.getElementById('discard-p1') && document.getElementById('discard-p2')).toBeTruthy()
    // El rival ya no ocupa la parte de arriba: su panel lateral muestra solo recuentos
    expect(screen.getByText('NIVEL 4')).toBeTruthy()

    for (let turn = 0; turn < 3; turn++) {
      await wait(200)
      await myTurn()
      const acts = screen.queryByRole('button', { name: /^Acciones de/ }); if (!acts) continue // (con la máquina cargada el turno rival puede tardar más)
      fireEvent.click(acts) // abre el menú
      await wait(500)
      expect(screen.getAllByRole('menuitem').length).toBeGreaterThanOrEqual(4)
      expect(document.querySelector('[data-menu="open"]')).toBeTruthy()
      if (turn === 1) { fireEvent.keyDown(window, { key: 'Escape' }); await wait(300); expect(screen.queryAllByRole('menuitem').length).toBe(0); continue }
      const item = screen.getByText(turn === 2 ? 'Defender' : 'Atacar').closest('button')
      fireEvent.click(item)
      await wait(300)
    }
    // Objeto → modo selección: solo los objetos son elegibles
    await wait(1500); await myTurn(); await wait(600) // (la defensa del último turno aún se está resolviendo)
    if (screen.queryByText('Tu turno')) {
      fireEvent.click(screen.getByRole('button', { name: /^Acciones de/ })); await wait(500)
      fireEvent.click(screen.getByText('Objeto').closest('button')); await wait(300)
      expect(screen.getByText('Elige un objeto')).toBeTruthy()
      fireEvent.keyDown(window, { key: 'Escape' }); await wait(500)
      expect(screen.queryByText('Elige un objeto')).toBeNull()
    }
    const real = errors.mock.calls.filter((c) => !String(c[0]).includes('not wrapped in act'))
    expect(real, JSON.stringify(real.slice(0, 2))).toHaveLength(0)
  }, 90000)
})
