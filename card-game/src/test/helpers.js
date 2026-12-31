// Ayudas para las pruebas: cliente falso (sin red) y servidor real en memoria.
import { ServerClient } from '../net/server.js'
import { ALL_CARDS } from '../data/cardRows.js'

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const fullAlbum = () => Object.fromEntries(ALL_CARDS.map((c) => [c.id, 3]))

/** Cliente sin red con la sesión ya iniciada (para probar menús y partidas sin servidor). */
/** Estado de cuenta (profile.state) con el que nacen los clientes falsos: los tests lo rellenan (progreso, mazo, partida de Rogue…) en vez de usar localStorage. */
export const seed = { state: {} }
/** Último cliente falso creado (para leer lo que la app guardó en `client.state`). */
export const last = { client: null }
export function fakeClient({ album = fullAlbum(), coins = 250, slug = 'tester', name = 'Tester', state = null, legacy = false } = {}) {
  const c = new ServerClient({ storageKey: null, reconnect: false })
  c.start = () => c
  c.snap = { status: 'online', auth: 'in', matchResult: null, reveal: null,
    profile: { slug, name, legacy, coins, album, stats: { wins: 0, losses: 0 }, campaign: [], packPrice: 100, owned: Object.keys(album).length, total: ALL_CARDS.length, legendaries: [], state: { ...seed.state, ...(state || {}) } } }
  last.client = c
  c.request = (t, data) => (t === 'state_set' ? Promise.resolve({ profile: c.snap.profile }) : Promise.reject(new Error('network'))) // el estado se guarda en el perfil local (optimista); el resto sin red
  return c
}

