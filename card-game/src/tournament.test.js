// @vitest-environment node
// Estado de cuenta en la base de datos, compra masiva y torneos (servidor).
import { describe, it, expect, beforeEach } from 'vitest'
import { Store } from '../server/store.js'
import { Accounts } from '../server/accounts.js'
import { Tournaments } from '../server/tournaments.js'
import { TOURNAMENT as T, bracketSize, isPow2, roundName } from './data/tournament.js'
import { validateState } from './data/userState.js'
import { ALL_CARDS } from './data/cardRows.js'
import { LEGENDARIES } from './data/legendary.js'

let store, acc, tour
const mk = (n) => acc.register(n, 'secret1').user
const players = (n, p = 'jug') => Array.from({ length: n }, (_, i) => mk(`${p}${i}`))
const sim = (t) => { for (let g = 0; g < 40 && t.status === 'running'; g++) for (const m of t.matches.filter((x) => x.status === 'ready' && x.winner == null)) tour.reportRoom(t.id, m.round, m.idx, t.players[m.a].slug ?? t.players[m.b].slug) }
beforeEach(() => { process.env.ADMIN_SLUGS = ''; store = new Store(null); acc = new Accounts(store); acc.isAdmin = (u) => u.slug === 'admin'; tour = new Tournaments(store, acc, {}) })

describe('estado de cuenta en la base de datos', () => {
  it('solo acepta claves conocidas y valida el valor', () => {
    const u = mk('estado'); expect(acc.setState(u, 'inventada', 1).ok).toBe(false)
    expect(acc.setState(u, 'survival_progress', 3).ok).toBe(true); expect(acc.profile(u).state.survival_progress).toBe(3)
    expect(acc.setState(u, 'survival_progress', null).ok).toBe(true); expect(acc.profile(u).state.survival_progress).toBeUndefined()
    expect(acc.setState(u, 'rogue_save', { v: 9 }).ok).toBe(false)
    expect(acc.setState(u, 'deck', { counts: { zzz: 2 }, enabled: true }).ok).toBe(false)
  })
  it('persiste y se recarga desde SQLite', () => {
    const u = mk('persiste'); acc.setState(u, 'rogue_best', 7)
    store.users.clear(); expect(store.user('persiste').state.rogue_best).toBe(7)
  })
  it('skins: solo legendarias poseídas y de su carta base', () => {
    const u = mk('skinner'), l = LEGENDARIES[0]
    expect(validateState('skins', { [l.base]: l.id }, { user: u, legendaryById: new Map(LEGENDARIES.map((x) => [x.id, x])) }).value).toEqual({})
    u.legendaries.push(l.id)
    expect(acc.setState(u, 'skins', { [l.base]: l.id }).value).toEqual({ [l.base]: l.id })
    expect(acc.setState(u, 'skins', { '02': l.id }).value).toEqual({})
  })
})

describe('compra masiva', () => {
  it('cobra qty × precio y reparte qty × cartas', () => {
    const u = mk('rico'); u.coins = 1000
    const r = acc.buy(u, 'pack', Math.random, () => 1, 3); expect(r.cards.length).toBe(15); expect(r.price).toBe(300); expect(u.coins).toBe(700)
    expect(acc.buy(u, 'pack', Math.random, () => 1, 99).reason).toBe('bad_qty')
    u.coins = 50; expect(acc.buy(u, 'pack', Math.random, () => 1, 2).reason).toBe('no_coins')
  })
})

describe('cuadros', () => {
  it('tamaño potencia de 2 y nombres de fase', () => {
    expect([1, 3, 4, 5, 8, 9, 17, 40].map(bracketSize)).toEqual([4, 4, 4, 8, 8, 16, 32, 32]); expect(isPow2(8)).toBe(true); expect(isPow2(6)).toBe(false)
    expect(roundName(2, 8)).toBe('Final'); expect(roundName(1, 8)).toBe('Semifinales'); expect(roundName(0, 8)).toBe('Cuartos de final')
  })
})

describe('torneo casual', () => {
  it('no empieza hasta completar el cupo; al llenarse arranca solo y termina con campeón', () => {
    const ps = players(T.CASUAL_SIZE)
    for (const u of ps.slice(0, -1)) expect(tour.joinCasual(u).ok).toBe(true)
    const t = [...tour.map.values()][0]; expect(t.status).toBe('open'); expect(t.matches.length).toBe(0)
    tour.joinCasual(ps.at(-1)); expect(t.status).toBe('running'); expect(t.size).toBe(8); expect(t.matches.length).toBe(7)
    expect(new Set(t.matches.filter((m) => m.round === 0).flatMap((m) => [m.a, m.b])).size).toBe(8)
    sim(t); expect(t.status).toBe('done'); expect(t.players[t.champion]).toBeTruthy()
  })
  it('no se puede estar en dos torneos ni repetir', () => {
    const [a] = players(1); expect(tour.joinCasual(a).ok).toBe(true); expect(tour.joinCasual(a).reason).toBe('busy')
  })
  it('se persiste y se recupera tras reiniciar', () => {
    const ps = players(8); for (const u of ps) tour.joinCasual(u)
    const t = [...tour.map.values()][0]; const m = t.matches[0]; tour.reportRoom(t.id, m.round, m.idx, t.players[m.a].slug)
    const again = new Tournaments(store, acc, {}); const r = again.map.get(t.id)
    expect(r.status).toBe('running'); expect(r.matches.find((x) => x.idx === 0 && x.round === 0).winner).toBe(m.a)
  })
})

describe('torneo de admin', () => {
  it('solo un admin lo crea; al empezar se rellena con bots hasta la potencia de 2', () => {
    const [u] = players(1, 'normal'); expect(tour.create(u, { kind: 'admin' }).reason).toBe('not_admin')
    const admin = mk('admin'), five = players(4, 'inscrito')
    const c = tour.create(admin, { kind: 'admin', name: 'Oficial' }); expect(c.ok).toBe(true)
    for (const p of five) expect(tour.join(p, { id: c.tournament.id }).ok).toBe(true) // 5 humanos con el admin
    const t = tour.map.get(c.tournament.id)
    expect(tour.start(five[0], t.id).reason).toBe('not_owner')
    expect(tour.start(admin, t.id).ok).toBe(true)
    expect(t.size).toBe(8); expect(t.players.filter((p) => p.bot).length).toBe(3); expect(t.players.every((p) => p.pos != null)).toBe(true)
  })
  it('un humano contra un bot juega y avanza con reportBot; los bots entre sí se simulan solos', () => {
    const admin = mk('admin'); const t = tour.map.get(tour.create(admin, { kind: 'admin' }).tournament.id)
    tour.start(admin, t.id); expect(t.size).toBe(4)
    // las partidas de dos bots ya se resolvieron al empezar; la del admin está lista
    const mine = t.matches.find((m) => m.round === 0 && (t.players[m.a].slug === 'admin' || t.players[m.b].slug === 'admin'))
    const r = tour.ready(admin, t.id); expect(r.ok).toBe(true); expect(r.mode).toBe('bot'); expect(r.decks.p1).toBeTruthy(); expect(r.decks.p2).toBeTruthy()
    expect(tour.reportBot(admin, t.id, true).reason).toBe('too_fast')
    mine.startedAt -= 60_000; expect(tour.reportBot(admin, t.id, true).ok).toBe(true); expect(mine.winner).toBe(t.players.find((p) => p.slug === 'admin').pid)
    for (let i = 0; i < 6 && t.status === 'running'; i++) { const cur = t.matches.find((m) => m.status === 'ready' && m.winner == null); if (!cur) break; if (!tour.ready(admin, t.id).ok) break; const mm = t.matches.find((m) => m.status === 'playing'); mm.startedAt -= 60_000; tour.reportBot(admin, t.id, true) }
    expect(t.status).toBe('done'); expect(t.players[t.champion].slug).toBe('admin')
  })
  it('quien no pulsa «Jugar» a tiempo pierde por incomparecencia', () => {
    const admin = mk('admin'); const t = tour.map.get(tour.create(admin, { kind: 'admin' }).tournament.id)
    tour.start(admin, t.id); const m = t.matches.find((x) => x.status === 'ready')
    m.deadline = Date.now() - 1; tour.tick(); expect(m.winner).not.toBeNull(); expect(t.players[m.winner].bot).toBe(true) // el humano no apareció: gana el bot
  })
})

describe('torneo privado con código', () => {
  it('genera código, se une con él, y sin bots exige potencia de 2', () => {
    const [a, b, c] = players(3, 'priv'); const r = tour.create(a, { kind: 'private', size: 8, fillBots: false }); expect(r.tournament.code).toMatch(/^[A-Z0-9]{4}$/)
    expect(tour.join(b, { code: r.tournament.code.toLowerCase() }).ok).toBe(true); expect(tour.join(c, { code: r.tournament.code }).ok).toBe(true)
    expect(tour.join(mk('extra1'), { code: 'ZZZZ' }).reason).toBe('bad_code')
    expect(tour.start(a, r.tournament.id).reason).toBe('need_pow2') // 3 jugadores sin bots
    expect(tour.start(b, r.tournament.id).reason).toBe('not_owner')
  })
  it('con bots activados arranca con 1–3 humanos (cuadro de 4) y no aparece en el lobby público', () => {
    const [a] = players(1, 'solo'); const r = tour.create(a, { kind: 'private', size: 8, fillBots: true })
    expect(tour.lobby(null).list.length).toBe(0); expect(tour.start(a, r.tournament.id).ok).toBe(true); expect(tour.map.get(r.tournament.id).size).toBe(4)
  })
  it('el creador puede cancelar y la sala desaparece de la base de datos', () => {
    const [a] = players(1, 'canc'); const r = tour.create(a, { kind: 'private', size: 4 }); expect(tour.cancel(a, r.tournament.id).ok).toBe(true)
    expect(store.loadTournaments().length).toBe(0)
  })
})

describe('regla: solo el token vive en localStorage', () => {
  it('ningún archivo de la app usa localStorage salvo net/server.js (token + migración) y audio/localPrefs.js (preferencias de audio del dispositivo)', async () => {
    const { readdirSync, readFileSync } = await import('node:fs'), { join } = await import('node:path'), { fileURLToPath } = await import('node:url')
    const root = fileURLToPath(new URL('.', import.meta.url)), walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
    const offenders = walk(root).filter((f) => /\.(jsx?|js)$/.test(f) && !/\.test\.|[\\/]test[\\/]/.test(f) && /localStorage\s*[.\[]/.test(readFileSync(f, 'utf8')) && !f.endsWith(join('net', 'server.js')) && !f.endsWith(join('audio', 'localPrefs.js')))
    expect(offenders).toEqual([])
  })
})
