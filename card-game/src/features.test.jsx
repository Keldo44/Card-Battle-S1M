// @vitest-environment jsdom
// v14: líneas del mapa, partida rápida (relé), Segunda oportunidad, poderes/reliquias nuevos, forjas enemigas y forja rival, cuadrícula de bufos.
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import { connect } from './net/connection.js'
import { startServer } from './test/server.js'
import { buildPaths, nodePositions } from './ui/mapPaths.js'
import { CHARACTERS } from './data/cards.js'
import { CATALOG } from './data/deck.js'
import { FLOORS, PERKS, UPGRADES, POWERS, viewOf } from './data/rogue.js'
import * as R from './rogue/run.js'
import { initialState, reducer, getActive, getActor, handOf } from './engine/index.js'
import { aiPick } from './engine/ai.js'
import StatusBadges, { badgeList } from './components/StatusBadges.jsx'

const rand = () => Array.from({ length: 24 }, Math.random)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

describe('líneas del mapa', () => {
  it('una curva por cada par de niveles consecutivos, sin NaN, nacen y mueren en el borde de los círculos', () => {
    const pos = nodePositions(10), W = 1400, H = 500
    const nodes = pos.map((p) => ({ x: (p.x / 100) * W, y: (p.y / 100) * H, r: 30 }))
    const paths = buildPaths(nodes)
    expect(paths.length).toBe(9); paths.forEach((p, i) => { expect(p.from).toBe(i); expect(p.to).toBe(i + 1); expect(p.d).not.toMatch(/NaN|undefined/) })
    const m = paths[0].d.match(/^M ([\d.]+) ([\d.]+)/).slice(1).map(Number)
    expect(Math.hypot(m[0] - nodes[0].x, m[1] - nodes[0].y)).toBeGreaterThanOrEqual(30)
  })
  it('al cambiar de tamaño (zoom) las líneas siguen a los nodos; nodos degenerados no producen líneas rotas', () => {
    const at = (k) => buildPaths(nodePositions(6).map((p) => ({ x: p.x * 10 * k, y: p.y * 5 * k, r: 20 * k })))
    expect(at(1).length).toBe(at(2).length)
    expect(buildPaths([{ x: 5, y: 5, r: 10 }, { x: 5, y: 5, r: 10 }, { x: NaN, y: 1, r: 1 }])).toEqual([])
  })
})

describe('partida rápida (servidor con cuentas)', () => {
  let S
  beforeAll(async () => { S = await startServer() })
  afterAll(() => S.close())
  const quick = (c) => { const ev = []; const link = connect(c, null, { onRole: (r, code) => ev.push(['role', r, code]), onQueued: () => ev.push(['queued']), onReady: () => ev.push(['ready']) }, { quick: true }); return { link, ev } }
  it('el primero espera, el segundo lo empareja (host/guest con el mismo código) y se reenvían mensajes; cancelar saca de la cola', async () => {
    const [ca, cb, cc, cd] = [await S.client('Rapida Uno'), await S.client('Rapida Dos'), await S.client('Rapida Tres'), await S.client('Rapida Cuatro')]
    const a = quick(ca); await wait(120); expect(a.ev).toEqual([['queued']])
    const b = quick(cb); await wait(200)
    const ja = a.ev.find((m) => m[0] === 'role'), jb = b.ev.find((m) => m[0] === 'role')
    expect(ja[1]).toBe('host'); expect(jb[1]).toBe('guest'); expect(ja[2]).toBe(jb[2]); expect(ja[2]).toMatch(/^[A-Z0-9]{4}$/)
    expect(a.ev.some((m) => m[0] === 'ready') && b.ev.some((m) => m[0] === 'ready')).toBe(true)
    let got = null; b.link.subscribe((d) => { got = d }); a.link.send({ hola: 1 }); await wait(120); expect(got).toEqual({ hola: 1 })
    const c = quick(cc); await wait(120); expect(c.ev).toEqual([['queued']]) // el tercero espera a un nuevo rival
    c.link.close(); const d = quick(cd); await wait(150); expect(d.ev).toEqual([['queued']]) // cancelado: no se empareja con d
    ;[a, b, d].forEach((x) => x.link.close())
  })
})

// ── Segunda oportunidad ──
const ids = CHARACTERS.filter((c, i, l) => l.findIndex((x) => x.base === c.base) === i).map((c) => c.id)
const duel = (team, foe = [ids[5]], perksMe = []) => initialState({ p1: { fixed: { team: foe, items: [], deck: [], perks: [] } }, p2: { fixed: { team, items: [], deck: [], perks: perksMe } } })
/** Pone a la carta activa del rival al borde de la muerte y le pega. */
const killShot = (s, extra = {}) => { const p2 = s.players.p2; const a = getActive(p2); const players = { ...s.players, p2: { ...p2, team: p2.team.map((c) => (c.uid === a.uid ? { ...c, hp: 1, ...extra } : c)) } }
  const p1 = players.p1; players.p1 = { ...p1, team: p1.team.map((c) => ({ ...c, attack: 40 })) }; return reducer({ ...s, players }, { type: 'ATTACK', rand: rand(), key: 1 }) }
const sc = { id: 'second_chance', turns: 99 }

describe('✨ Segunda oportunidad', () => {
  it('no cuenta como baja: renace con toda su vida y +2 ATK, y vuelve a la mano al elegir sustituta', () => {
    let s = duel([{ id: ids[0], atk: 0, hp: 0, powers: ['segunda_oportunidad'] }, ids[1], ids[2]])
    const base = getActive(s.players.p2); expect(base.statuses.map((x) => x.id)).toContain('second_chance')
    s = killShot(s)
    const p2 = s.players.p2, a = getActive(p2)
    expect(p2.faintedCount).toBe(0); expect(s.winner).toBeNull(); expect(a.fainted).toBeFalsy(); expect(a.hp).toBe(a.maxHp); expect(a.attack).toBe(base.attack + 2)
    expect(a.statuses.some((x) => x.id === 'second_chance')).toBe(false); expect(s.pendingSwap).toBe('p2'); expect(s.revive.uid).toBe(a.uid); expect(a.reviving).toBe(true)
    const other = handOf(p2)[0]; s = reducer(s, { type: 'SWAP', uid: other.uid, rand: rand(), key: 2 })
    const q = s.players.p2; expect(getActive(q).uid).toBe(other.uid); expect(q.team.some((c) => c.uid === a.uid && !c.reviving && c.hp === c.maxHp)).toBe(true); expect(q.discard.length).toBe(0); expect(q.faintedCount).toBe(0)
  })
  it('solo funciona una vez: el siguiente golpe letal ya es una baja', () => {
    let s = duel([{ id: ids[0], atk: 0, hp: 0, powers: ['segunda_oportunidad'] }, ids[1]])
    const uid = getActive(s.players.p2).uid
    s = killShot(s); s = reducer(s, { type: 'SWAP', uid: handOf(s.players.p2)[0].uid, rand: rand(), key: 2 })
    // que vuelva al campo (cambiando) y mátala otra vez
    s = { ...s, turn: 'p2' }; s = reducer(s, { type: 'SWAP', uid, rand: rand(), key: 3 }); s = { ...s, turn: 'p1', actionsLeft: 1 }
    s = killShot(s); expect(s.players.p2.faintedCount).toBe(1)
  })
  it('con la mano llena (> 5 vivas) vuelve a la BARAJA; sin nadie más, se queda en el campo', () => {
    let s = duel([{ id: ids[0], atk: 0, hp: 0, powers: ['segunda_oportunidad'] }, ...ids.slice(1, 8)])
    s = killShot(s); const a = getActive(s.players.p2); expect(a.reviveTo).toBe('deck')
    s = reducer(s, { type: 'SWAP', uid: handOf(s.players.p2)[0].uid, rand: rand(), key: 2 }); const q = s.players.p2
    expect(q.team.some((c) => c.uid === a.uid)).toBe(false); expect(q.deck.some((c) => c.uid === a.uid && c.hp === c.maxHp)).toBe(true)
    const solo = killShot(duel([{ id: ids[0], atk: 0, hp: 0, powers: ['segunda_oportunidad'] }]))
    expect(solo.pendingSwap).toBeNull(); expect(solo.winner).toBeNull(); expect(getActive(solo.players.p2).hp).toBe(getActive(solo.players.p2).maxHp)
  })
  it('el viejo poder «segunda_vida» de partidas guardadas también funciona', () => { expect(POWERS.segunda_vida.status().id).toBe('second_chance') })
})

describe('poderes y reliquias nuevos', () => {
  it('Sanguijuela cura al golpear; Espinas hieren al atacante (sin matar)', () => {
    let s = duel([{ id: ids[3], atk: 0, hp: 0, powers: ['espinas'] }]); s.players.p1.team[0].hp = 3; s.players.p1.team[0].maxHp = 30
    const t = reducer(s, { type: 'ATTACK', rand: rand(), key: 1 }); expect(getActive(t.players.p1).hp).toBe(1)
    let l = initialState({ p1: { fixed: { team: [{ id: ids[3], atk: 0, hp: 0, powers: ['sanguijuela'] }], items: [], deck: [] } } })
    l.players.p1.team[0].hp = 2; l.players.p1.team[0].maxHp = 30; const u = reducer(l, { type: 'ATTACK', rand: rand(), key: 1 }); expect(getActive(u.players.p1).hp).toBe(4)
  })
  it('Fénix da Segunda oportunidad a la primera carta; Relevo fresco cura al entrar', () => {
    const s = initialState({ p1: { fixed: { team: [ids[0], ids[1]], items: [], deck: [], perks: ['fenix'] } } }); const [a, b] = s.players.p1.team
    expect(a.statuses.some((x) => x.id === 'second_chance')).toBe(true); expect(b.statuses.some((x) => x.id === 'second_chance')).toBe(false)
    const r = initialState({ p1: { fixed: { team: [ids[0], ids[1]], items: [], deck: [], perks: ['relevo', 'cambio_libre'] } } }); r.players.p1.team[1].hp -= 2
    const t = reducer(r, { type: 'SWAP', uid: r.players.p1.team[1].uid, rand: rand(), key: 1 }); expect(getActive(t.players.p1).hp).toBe(getActive(t.players.p1).maxHp)
  })
  it('la IA juega 120 partidas con TODOS los poderes y reliquias sin acciones ilegales ni bloqueos', () => {
    const pw = Object.keys(POWERS).filter((k) => !POWERS[k].hidden), pk = Object.keys(PERKS).filter((k) => !PERKS[k].playerOnly || true)
    for (let g = 0; g < 120; g++) {
      const mk = (n) => ({ fixed: { team: Array.from({ length: n }, (_, i) => ({ id: ids[(g * 7 + i * 3) % ids.length], atk: g % 3, hp: (g % 4) * 2, powers: [pw[(g + i) % pw.length], pw[(g + i * 2 + 1) % pw.length]].filter((x, j, l) => l.indexOf(x) === j) })), items: [], deck: ids.slice(0, 4), perks: [pk[g % pk.length], pk[(g * 3 + 1) % pk.length]] } })
      let s = initialState({ p1: mk(4), p2: mk(5) })
      for (let i = 0; i < 900 && !s.winner; i++) { const side = getActor(s), a = aiPick(s, side, g % 5), n = reducer(s, { ...a, rand: rand(), key: i }); if (n === s) throw new Error('acción ilegal ' + JSON.stringify(a)); s = n }
      expect(s.winner, `partida ${g}`).toBeTruthy()
    }
  })
})

describe('Rogue: enemigos forjados, forja rival, Yunque, Ojo', () => {
  const seed = 99, fresh = () => { const r = R.newRun(seed); return R.chooseStarter(r, r.startOffers[0]) }
  it('los enemigos reciben más forjas cuanto más avanzas (y siempre las mismas por semilla); ningún piso 1–2 lleva forja', () => {
    const f = Array.from({ length: FLOORS }, (_, i) => R.encounterAt(seed, i + 1))
    expect(f[0].forges + f[1].forges).toBe(0); expect(f[14].forges).toBeGreaterThan(f[3].forges); expect(f[14].forges).toBeGreaterThanOrEqual(8)
    expect(JSON.stringify(R.encounterAt(seed, 12))).toBe(JSON.stringify(R.encounterAt(seed, 12)))
    for (const x of f) for (const e of x.entries) { expect(CATALOG.has(e.id)).toBe(true); expect(e.powers.length).toBeLessThanOrEqual(2); expect(viewOf(e).attack).toBeGreaterThan(0) }
    const s = initialState({ p2: f[11].spec }); expect(getActive(s.players.p2).boons.length + s.players.p2.team.reduce((n, c) => n + (c.boons?.length || 0), 0)).toBeGreaterThan(0)
  })
  it('✨ solo aparece en enemigos desde el piso 10', () => {
    for (let sd = 1; sd <= 30; sd++) for (let fl = 1; fl < 10; fl++) expect(R.encounterAt(sd, fl).entries.some((e) => e.powers.includes('segunda_oportunidad'))).toBe(false)
  })
  it('forja rival: tras vencer, la forja ofrece las cartas del rival; forjar una la une a tu mazo con la mejora', () => {
    let r = R.winBattle(R.startBattle(fresh())); expect(r.foeChars.length).toBeGreaterThan(0)
    r = R.enterRoom({ ...r, offers: ['forge', 'loot', 'draft'] }, 'forge'); expect(r.room.foes).toEqual(r.foeChars)
    const foe = r.room.foes[0], up = r.room.options.find((k) => UPGRADES[k].mods) , n = r.roster.length
    const g = R.forgeApply(r, up, `${R.FOE_PREFIX}${foe}`)
    expect(g.roster.length).toBe(n + 1); expect(g.roster.at(-1).id).toBe(foe); expect(g.phase).toBe('intro')
    expect(R.forgeApply(r, up, `${R.FOE_PREFIX}zzz`)).toBe(r)
  })
  it('Yunque doble: dos mejoras seguidas; Ojo de reclutador: 4 opciones', () => {
    let r = { ...fresh(), perks: ['yunque', 'ojo'] }; r = R.winBattle(R.startBattle(r)); r = R.enterRoom({ ...r, offers: ['forge', 'loot', 'draft'] }, 'forge')
    expect(r.room.options.length).toBe(4); expect(r.room.uses).toBe(2)
    const [k1, k2] = r.room.options, uid = r.roster[0].uid
    r = R.forgeApply(r, k1, uid); expect(r.phase).toBe('room'); expect(r.room.options).not.toContain(k1)
    r = R.forgeApply(r, k2, uid); expect(r.phase).toBe('intro')
    const d = R.enterRoom({ ...R.winBattle(R.startBattle({ ...fresh(), perks: ['ojo'] })), offers: ['draft', 'loot', 'forge'] }, 'draft'); expect(d.room.options.length).toBe(4)
  })
})

describe('bufos en cuadrícula', () => {
  it('las mejoras de Forja y Santuario se ven como bufos permanentes, y la rejilla fluye en columnas', () => {
    const c = { ...viewOf({ id: ids[0], atk: 2, hp: 6, powers: ['gafas', 'espinas'] }, 'x') }
    const list = badgeList(c); expect(list.map((b) => b.title).join('|')).toMatch(/Forja: \+2 ATK/); expect(list.some((b) => /Forja: \+6 HP/.test(b.title))).toBe(true); expect(list.length).toBeGreaterThanOrEqual(4)
    render(<StatusBadges card={c} />)
    const grid = screen.getByTestId('badge-grid'); expect(grid.style.gridAutoFlow).toBe('column'); expect(grid.style.gridTemplateRows).toContain('auto-fill'); expect(grid.children.length).toBe(list.length)
  })
})

describe('rarezas con probabilidad real', () => {
  it('las ofertas se sortean por peso: lo común sale mucho más que lo épico/legendario', async () => {
    const { RARITY, rarityOf } = await import('./data/rogue.js')
    expect(Object.values(RARITY).reduce((t, r) => t + r.w, 0)).toBe(100)
    let rng = (() => { let a = 7; return () => (a = (a * 1664525 + 1013904223) % 4294967296) / 4294967296 })()
    const count = { common: 0, rare: 0, epic: 0, legendary: 0 }
    const keys = Object.keys(UPGRADES)
    for (let i = 0; i < 3000; i++) count[rarityOf(UPGRADES[R.pickWeighted(rng, keys, (k) => RARITY[rarityOf(UPGRADES[k])].w, 1)[0]])]++
    expect(count.common).toBeGreaterThan(count.rare); expect(count.rare).toBeGreaterThan(count.epic); expect(count.epic).toBeGreaterThan(count.legendary); expect(count.legendary).toBeGreaterThan(0)
    for (const k of keys) expect(RARITY[rarityOf(UPGRADES[k])]).toBeTruthy()
  })
})

describe('protector y mazo rival', () => {
  it('el protector de «No puede sin su novio» sale del banquillo (handOf), no se puede sacar y da 2 acciones', () => {
    const s0 = initialState({ p1: { fixed: { team: [ids[0], ids[1], ids[2]], items: ['53'], deck: [] } }, p2: { fixed: { team: [ids[5]], items: [], deck: [] } } })
    const item = s0.players.p1.items[0], g = handOf(s0.players.p1)[1]
    const s = reducer(s0, { type: 'ITEM', uid: item.uid, guardUid: g.uid, rand: rand(), key: 1 })
    expect(s.players.p1.guardUid).toBe(g.uid); expect(handOf(s.players.p1).some((c) => c.uid === g.uid)).toBe(false)
    expect(reducer({ ...s, turn: 'p1' }, { type: 'SWAP', uid: g.uid, rand: rand(), key: 2 })).toEqual({ ...s, turn: 'p1' }) // intocable
    // sin personajes en la mano no se puede jugar
    const solo = initialState({ p1: { fixed: { team: [ids[0]], items: ['53'], deck: [] } } })
    expect(reducer(solo, { type: 'ITEM', uid: solo.players.p1.items[0].uid, rand: rand(), key: 1 })).toBe(solo)
  })
})

describe('bufos en combate normal', () => {
  it('liveAttack suma bonus de estados, Rabia con ≤ ½ vida y multiplicador', async () => {
    const { liveAttack } = await import('./engine/combat.js')
    const c = { attack: 5, hp: 10, maxHp: 10, statuses: [{ id: 'atk_up', bonusAtk: 3, turns: 2 }] }
    expect(liveAttack(c)).toMatchObject({ base: 5, bonus: 3, total: 8 })
    expect(liveAttack({ ...c, statuses: [{ id: 'rage', turns: 99 }], hp: 4 }).total).toBe(8); expect(liveAttack({ ...c, statuses: [{ id: 'rage', turns: 99 }] }).total).toBe(5)
    expect(liveAttack({ ...c, statuses: [{ id: 'atk_double', mult: 2, turns: 1 }] }).total).toBe(10)
  })
})
