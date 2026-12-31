// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import Opening, { OPENING } from './opening/Opening.jsx'

const client = (snap) => ({ snap, getSnapshot() { return this.snap }, subscribe(f) { this.f = f; return () => {} }, set(p) { this.snap = { ...this.snap, ...p }; this.f() } })
const load = Promise.resolve({ default: () => <p>menú</p> })
const run = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('opening', () => {
  it('saltar no desbloquea la entrada hasta que hay sesión', async () => {
    vi.useFakeTimers(); const c = client({ auth: 'unknown', status: 'connecting' })
    render(<Opening load={load} client={c} />); await run(10)
    fireEvent.keyDown(window, { key: 'Enter' }); await run(5000)
    expect(screen.getByText('Cargando…')).toBeTruthy()
    act(() => c.set({ auth: 'in' })); await run(OPENING.FADE_MS + 10)
    expect(screen.queryByText(OPENING.TITLE)).toBeNull(); expect(screen.getByText('menú')).toBeTruthy()
  })
  it('con partida que reanudar se cierra al instante', async () => {
    vi.useFakeTimers()
    render(<Opening load={load} client={client({ auth: 'in', resumeMatch: {} })} />); await run(10)
    expect(screen.queryByText(OPENING.TITLE)).toBeNull()
  })
})
