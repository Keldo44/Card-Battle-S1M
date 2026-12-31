// @vitest-environment jsdom
// Mazo online con cuentas: el servidor valida el mazo contra el álbum y reparte ambos mazos al empezar.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import MainMenu from './components/MainMenu.jsx'
import { ServerContext } from './net/useServer.js'
import { connect } from './net/connection.js'
import { CARD_BY_ID } from './data/cardRows.js'
import { startServer } from './test/server.js'

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
let S
beforeAll(async () => { S = await startServer() })
afterAll(() => S.close())
afterEach(() => { cleanup(); localStorage.clear() })

const enter = async (code) => {
  fireEvent.click(screen.getByText('Online')); await wait(400); fireEvent.click(screen.getByText('Partida por código')); await wait(400)
  fireEvent.change(screen.getByLabelText('Código de 4 caracteres'), { target: { value: code } }); fireEvent.click(screen.getByText('Conectar'))
}
const chars = (album, n) => Object.fromEntries(Object.keys(album).filter((id) => CARD_BY_ID.get(id)?.kind === 'creature').slice(0, n).map((id) => [id, 1]))

describe('mazo online', () => {
  it('anfitrión (UI): su mazo guardado sale de su álbum y el servidor le entrega también el del rival', async () => {
    const me = await S.client('Mazo Host'), rival = await S.client('Mazo Rival')
    const mine = chars(me.profile.album, 8); await me.saveState('deck', { counts: mine, enabled: true })
    let s; render(<ServerContext.Provider value={me}><MainMenu onStart={(x) => { s = x }} /></ServerContext.Provider>); await enter('HD01')
    await wait(300); connect(rival, 'HD01', {}, { deck: null }); await wait(500)
    expect(s.mode).toBe('host'); expect(s.decks.p1).toEqual(mine); expect(Object.keys(s.decks.p2).length).toBeGreaterThan(7); expect(s.rivalName).toBe('Mazo Rival')
  })
  it('invitado (UI): entra con el mazo del anfitrión ya repartido por el servidor', async () => {
    const me = await S.client('Mazo Guest'), host = await S.client('Mazo Host2')
    let hostInfo = null; connect(host, 'GU01', { onReady: (i) => { hostInfo = i } }, { deck: null }); await wait(300)
    let s; render(<ServerContext.Provider value={me}><MainMenu onStart={(x) => { s = x }} /></ServerContext.Provider>); await enter('GU01'); await wait(500)
    expect(s.mode).toBe('guest'); expect(s.rivalName).toBe('Mazo Host2'); expect(hostInfo.rival.name).toBe('Mazo Guest')
  })
  it('un mazo guardado con cartas que no tienes se descarta y se usa uno aleatorio de tu álbum', async () => {
    const me = await S.client('Mazo Falso')
    const foreign = Object.fromEntries([...CARD_BY_ID.values()].filter((c) => c.kind === 'creature' && !me.profile.album[c.id]).slice(0, 8).map((c) => [c.id, 1]))
    await me.saveState('deck', { counts: foreign, enabled: true })
    render(<ServerContext.Provider value={me}><MainMenu onStart={() => {}} /></ServerContext.Provider>); await wait(300)
    expect(screen.getByText('aleatorio de tu álbum')).toBeTruthy()
  })
})
