// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { ServerContext } from './net/useServer.js'
import Spectator from './tournament/Spectator.jsx'
import DailyPack from './components/DailyPack.jsx'

afterEach(cleanup)
const fake = (extra) => { const snap = { status: 'online', spectate: null, profile: null, ...extra.snap }; return { subscribe: () => () => {}, getSnapshot: () => snap, ...extra } }
const wrap = (client, el) => render(<ServerContext.Provider value={client}>{el}</ServerContext.Provider>)

describe('UI bloque 4', () => {
  it('el selector de perspectiva vuelve a pedir la vista', async () => {
    const tourWatch = vi.fn(async () => ({}))
    const t = { name: 'T', status: 'running', players: [{ name: 'Ana' }, { name: 'Bea' }], matches: [{ round: 0, idx: 0, a: 0, b: 1, status: 'playing' }], size: 0 }
    t.status = 'open'; const client = fake({ tourWatch, tourUnwatch: vi.fn(), tourGet: async () => ({ tournament: t }) })
    wrap(client, <Spectator tid="x" onBack={() => {}} />)
    fireEvent.click(await screen.findByTestId('watch-match'))
    await waitFor(() => expect(tourWatch).toHaveBeenLastCalledWith('x', 0, 0, 'a'))
    fireEvent.click(screen.getByTestId('persp-b'))
    await waitFor(() => expect(tourWatch).toHaveBeenLastCalledWith('x', 0, 0, 'b'))
  })
  it('sobre diario ya cobrado: botón desactivado', () => {
    wrap(fake({ refreshProfile: vi.fn(), snap: { profile: { daily: { available: false, day: '2026-12-27', msToReset: 1e6 } } } }), <DailyPack variant="2d" />)
    expect(screen.getByTestId('daily-pack').disabled).toBe(true)
  })
})
