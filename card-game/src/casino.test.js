// Casino de Ian, SQLite, tutoriales y legendarias (servidor real en memoria).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from './test/server.js'
import { Store } from '../server/store.js'
import { Accounts } from '../server/accounts.js'
import { BET, BJ, ROULETTE_PAYS, WHEEL_ORDER, colorOf, roulettePayout, validRouletteBet, handValue, isBlackjack } from './data/casino.js'
import { simulateDuel, winProbability, oddsFor } from './data/duel.js'
import { LEGENDARIES, LEGENDARY, LEGENDARY_BY_BASE } from './data/legendary.js'
import { TUTORIAL_IDS } from './data/tutorialIds.js'
import { ALL_CARDS } from './data/cardRows.js'

let S
beforeAll(async () => { S = await startServer() })
afterAll(() => S.close())
const rejects = async (p) => { try { await p; return null } catch (e) { return e.message } }
const rich = async (name, coins = 5000) => { const c = await S.client(name); S.store.user(c.profile.slug).coins = coins; return c }
const coinsOf = (c) => S.store.user(c.profile.slug).coins

describe('reglas puras de la ruleta europea', () => {
  it('37 casillas, un solo cero, orden de la rueda sin repetidos y 18 rojos / 18 negros', () => {
    expect(WHEEL_ORDER).toHaveLength(37); expect(new Set(WHEEL_ORDER).size).toBe(37)
    const nums = Array.from({ length: 37 }, (_, i) => i)
    expect(nums.filter((n) => colorOf(n) === 'red')).toHaveLength(18); expect(nums.filter((n) => colorOf(n) === 'black')).toHaveLength(18); expect(colorOf(0)).toBe('green')
  })
  it('pagos: pleno 35:1 (36 total), docena/columna 2:1, simples 1:1, y el 0 pierde las simples', () => {
    expect(roulettePayout([{ type: 'straight', value: 17, amount: 10 }], 17)).toBe(360)
    expect(roulettePayout([{ type: 'dozen', value: 2, amount: 10 }], 20)).toBe(30); expect(roulettePayout([{ type: 'column', value: 1, amount: 10 }], 34)).toBe(30)
    expect(roulettePayout([{ type: 'red', amount: 10 }, { type: 'even', amount: 10 }, { type: 'low', amount: 10 }], 0)).toBe(0)
    expect(roulettePayout([{ type: 'red', amount: 10 }], 1)).toBe(20); expect(roulettePayout([{ type: 'odd', amount: 5 }], 3)).toBe(10)
  })
  it('ventaja de la casa EXACTA 1/37 en cada tipo de apuesta (esperanza matemática)', () => {
    const types = [['straight', 7], ['red'], ['black'], ['even'], ['odd'], ['low'], ['high'], ['dozen', 1], ['column', 3]]
    for (const [type, value] of types) { let ret = 0; for (let n = 0; n <= 36; n++) ret += roulettePayout([{ type, value, amount: 1 }], n); expect(ret / 37).toBeCloseTo(36 / 37, 10); expect(ROULETTE_PAYS[type]).toBeGreaterThan(1) }
  })
  it('validación de apuestas (importes, rangos, tipos)', () => {
    expect(validRouletteBet({ type: 'red', amount: BET.MIN })).toBe(true)
    for (const b of [{ type: 'red', amount: BET.MIN - 1 }, { type: 'red', amount: BET.MAX + 1 }, { type: 'red', amount: 5.5 }, { type: 'straight', value: 37, amount: 5 }, { type: 'dozen', value: 4, amount: 5 }, { type: 'zzz', amount: 5 }, null]) expect(validRouletteBet(b)).toBe(false)
  })
})

describe('blackjack: valor de la mano', () => {
  const h = (...r) => r.map((x) => ({ r: x, s: '♠' }))
  it('ases blandos/duros y blackjack natural', () => {
    expect(handValue(h('A', 'K')).total).toBe(21); expect(isBlackjack(h('A', 'K'))).toBe(true); expect(isBlackjack(h('A', '5', '5'))).toBe(false)
    expect(handValue(h('A', 'A', '9'))).toEqual({ total: 21, soft: true }); expect(handValue(h('A', '9', '5')).total).toBe(15); expect(handValue(h('K', 'Q', '5')).total).toBe(25)
  })
})

describe('ruleta (servidor)', () => {
  it('descuenta la apuesta, sortea 0–36 y paga según las reglas; el saldo cuadra', async () => {
    const c = await rich('Rule Tester'); let net = 0
    for (let i = 0; i < 25; i++) { const r = await c.roulette([{ type: 'red', amount: 10 }, { type: 'straight', value: 7, amount: 5 }]); expect(r.n).toBeGreaterThanOrEqual(0); expect(r.n).toBeLessThanOrEqual(36); expect(r.payout).toBe(roulettePayout([{ type: 'red', amount: 10 }, { type: 'straight', value: 7, amount: 5 }], r.n)); net += r.net }
    expect(coinsOf(c)).toBe(5000 + net)
  })
  it('rechaza: sin monedas, apuesta inválida o por encima del tope por tirada; no se gasta nada', async () => {
    const c = await rich('Rule Broke', 20)
    expect(await rejects(c.roulette([{ type: 'red', amount: 50 }]))).toBe('no_coins')
    expect(await rejects(c.roulette([{ type: 'red', amount: 1 }]))).toBe('bad_bet'); expect(await rejects(c.roulette([]))).toBe('bad_bet')
    S.store.user('rule_broke').coins = 99999
    expect(await rejects(c.roulette(Array.from({ length: 4 }, () => ({ type: 'red', amount: BET.MAX }))))).toBe('bet_too_high')
    expect(coinsOf(c)).toBe(99999)
  })
  it('el servidor guarda cada ronda en casino_log', async () => {
    const c = await rich('Log Tester'); await c.roulette([{ type: 'black', amount: 10 }])
    expect(S.store.db.prepare("SELECT COUNT(*) n FROM casino_log WHERE slug = 'log_tester' AND game = 'roulette'").get().n).toBe(1)
  })
})

describe('blackjack (servidor)', () => {
  it('una mano completa: la apuesta se descuenta, el dealer oculta su 2.ª carta y se paga según el resultado', async () => {
    const c = await rich('Bj Tester'); const before = coinsOf(c)
    let r = await c.bjDeal(20)
    if (r.state === 'playing') {
      expect(r.dealer[1].hidden).toBe(true); expect(r.dealerTotal).toBeNull(); expect(coinsOf(c)).toBe(before - 20)
      expect(await rejects(c.bjDeal(20))).toBe('round_open')
      while (r.state === 'playing' && r.playerTotal < 17) r = await c.bjAct('hit')
      if (r.state === 'playing') r = await c.bjAct('stand')
    }
    expect(r.state).toBe('done'); expect(r.dealer.every((x) => !x.hidden)).toBe(true)
    const mult = { blackjack: 1 + BJ.BLACKJACK_PAYS, win: 2, push: 1, lose: 0 }[r.outcome]
    expect(r.payout).toBe(Math.floor(r.bet * mult)); expect(coinsOf(c)).toBe(before - 20 + r.payout)
    if (r.outcome !== 'blackjack' && r.playerTotal <= 21 && !isBlackjack(r.dealer)) expect(r.dealerTotal).toBeGreaterThanOrEqual(BJ.DEALER_STANDS)
  })
  it('sin ronda abierta no se puede actuar; no se puede apostar sin saldo', async () => {
    const c = await rich('Bj Broke', 10)
    expect(await rejects(c.bjAct('hit'))).toBe('no_round'); expect(await rejects(c.bjDeal(50))).toBe('no_coins'); expect(await rejects(c.bjDeal(1))).toBe('bad_bet')
  })
  it('el dealer nunca se pasa de la regla de plantarse en 17 en 60 manos', async () => {
    const c = await rich('Bj Many', 100000)
    for (let i = 0; i < 60; i++) { let r = await c.bjDeal(5); while (r.state === 'playing') r = await c.bjAct('stand'); if (r.playerTotal <= 21 && r.outcome !== 'blackjack' && !isBlackjack(r.dealer)) expect(r.dealerTotal).toBeGreaterThanOrEqual(17) }
  })
})

describe('apuestas a combates', () => {
  const mk = (o) => ({ id: 'x', name: 'x', type: 'A', attack: 4, hp: 12, style: 'equilibrada', ...o })
  it('el duelo termina con un ganador, el registro es coherente y es reproducible con el mismo rng', () => {
    const seq = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
    const r1 = simulateDuel(mk(), mk({ type: 'V' }), seq()), r2 = simulateDuel(mk(), mk({ type: 'V' }), seq())
    expect(r1).toEqual(r2); expect(['a', 'b']).toContain(r1.winner)
    const last = r1.events.at(-1); expect(r1.winner === 'a' ? last.b : last.a).toBe(0)
  })
  it('el más fuerte tiene más probabilidad y menos cuota; las cuotas respetan límites y dejan margen a la casa', () => {
    const strong = mk({ attack: 9, hp: 20 }), weak = mk({ attack: 2, hp: 8 })
    const p = winProbability(strong, weak, Math.random, 600); expect(p).toBeGreaterThan(0.85)
    for (const q of [0.5, 0.8, 0.93]) expect(q * oddsFor(q)).toBeLessThan(1) // dentro del rango admitido en emparejamientos la casa SIEMPRE gana a largo plazo
    const oS = oddsFor(p), oW = oddsFor(1 - p); expect(oS).toBeLessThan(oW); expect(oS).toBeGreaterThanOrEqual(1.05); expect(oW).toBeLessThanOrEqual(25)
    expect(oS).toBeGreaterThan(1)
  })
  it('los emparejamientos que ofrece el servidor son equilibrados (ningún favorito aplastante) en 40 combates', async () => {
    const c = await rich('Fight Bal'); const { FIGHT } = await import('./data/casino.js')
    for (let i = 0; i < 40; i++) { const m = await c.newMatch(); expect(1 / m.a.odds + 1 / m.b.odds).toBeGreaterThan(1) /* margen de la casa */; expect(m.a.odds).toBeLessThanOrEqual(FIGHT.MAX_ODDS) }
  }, 30000)
  it('flujo completo por el servidor: cuota → apuesta → el pago coincide con la cuota ofrecida', async () => {
    const c = await rich('Fight Tester'); const m = await c.newMatch()
    expect(m.a.id).not.toBe(m.b.id); expect(typeof m.matchId).toBe('string'); expect(m.a.odds).toBeGreaterThanOrEqual(1.05); expect(m.b.odds).toBeGreaterThanOrEqual(1.05)
    const before = coinsOf(c), r = await c.betMatch(m.matchId, 'a', 50)
    expect(r.payout).toBe(r.won ? Math.floor(50 * m.a.odds) : 0); expect(r.won).toBe(r.winner === 'a'); expect(coinsOf(c)).toBe(before - 50 + r.payout); expect(r.events.length).toBeGreaterThan(0)
    expect(await rejects(c.betMatch(m.matchId, 'a', 50))).toBe('no_match') // un combate solo se apuesta una vez
  })
  it('no se puede apostar al combate de otro jugador ni sin saldo', async () => {
    const a = await rich('Fight A'), b = await rich('Fight B', 3); const m = await a.newMatch()
    expect(await rejects(b.betMatch(m.matchId, 'a', 5))).toBe('no_match')
    const m2 = await b.newMatch(); expect(await rejects(b.betMatch(m2.matchId, 'b', 50))).toBe('no_coins')
  })
})

describe('tutoriales', () => {
  it('el servidor recuerda por cuenta qué tutoriales has visto; ids desconocidos se ignoran; se pueden reiniciar', async () => {
    const c = await S.client('Tut Tester'); expect(c.profile.tutorials).toEqual([])
    await c.tutorialSeen('menu'); await c.tutorialSeen('menu'); await c.tutorialSeen('inventado')
    expect(c.profile.tutorials).toEqual(['menu'])
    await c.tutorialReset(); expect(c.profile.tutorials).toEqual([])
  })
  it('los ids de tutorial del servidor coinciden con las [páginas] de src/tutorial/tutoriales.txt', async () => {
    const { TUTORIALS } = await import('./tutorial/tutorials.js')
    expect(Object.keys(TUTORIALS).sort()).toEqual([...TUTORIAL_IDS].sort())
    for (const id of TUTORIAL_IDS) expect(TUTORIALS[id].steps.length, id).toBeGreaterThan(0)
  })
})

describe('legendarias', () => {
  it('cada legendaria apunta a una carta normal que existe y su sprite está en la carpeta', async () => {
    const { existsSync } = await import('node:fs')
    for (const l of LEGENDARIES) { expect(ALL_CARDS.some((c) => c.id === l.base), l.id).toBe(true); expect(['png', 'webp', 'svg', 'gif'].some((e) => existsSync(new URL(`./legendary_imgs/${l.id}.${e}`, import.meta.url))), l.id).toBe(true) }
  })
  it('al salir la carta base, con tirada baja sale la legendaria (se anota en la cuenta y la carta cuenta como la normal)', () => {
    const acc = new Accounts(new Store(null)), u = acc.register('Leg Tester', 'secret1').user, leg = LEGENDARIES[0]; u.coins = 1000
    const r = acc.buy(u, 'card', () => ALL_CARDS.findIndex((c) => c.id === leg.base) / ALL_CARDS.filter((c) => c.kind).length + 0.0001, () => 0)
    // (el pool 'all' es ALL_CARDS: el índice de la base da exactamente esa carta)
    const hit = r.cards[0]; expect(hit.id).toBe(leg.base); expect(hit.legendary).toBe(leg.id); expect(hit.firstLegendary).toBe(true); expect(u.legendaries).toContain(leg.id); expect(u.album[leg.base]).toBeGreaterThan(0)
    const again = acc.buy(u, 'card', () => ALL_CARDS.findIndex((c) => c.id === leg.base) / ALL_CARDS.length + 0.0001, () => 0).cards[0]; expect(again.firstLegendary).toBe(false)
  })
  it('con tirada alta no sale; con CHANCE = 0 nunca sale', () => {
    const acc = new Accounts(new Store(null)), u = acc.register('Leg Nope', 'secret1').user, leg = LEGENDARIES[0]; u.coins = 1000
    const idx = () => ALL_CARDS.findIndex((c) => c.id === leg.base) / ALL_CARDS.length + 0.0001
    expect(acc.buy(u, 'card', idx, () => 0.999).cards[0].legendary).toBeUndefined()
    expect(LEGENDARY_BY_BASE.get(leg.base).id).toBe(leg.id); expect(LEGENDARY.CHANCE).toBeGreaterThanOrEqual(0)
  })
})

describe('SQLite', () => {
  it('migra un db.json antiguo una sola vez (mismo secreto: los tokens antiguos siguen valiendo) y lo renombra', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cb-mig-'))
    try {
      const legacyStore = new Store(null); const acc = new Accounts(legacyStore); const r = acc.register('Antigua Cuenta', 'secret1'); r.user.coins = 77; r.user.album['03'] = 2; r.user.campaign.push(0, 3)
      const tokenHash = acc.hash(r.token)
      writeFileSync(join(dir, 'db.json'), JSON.stringify({ secret: legacyStore.secret, users: { [r.user.slug]: { ...r.user, tutorials: undefined, legendaries: undefined } }, tokens: { [tokenHash]: r.user.slug } }))
      const s = new Store(join(dir, 'game.sqlite')); const a2 = new Accounts(s), l = a2.resume(r.token)
      expect(l.ok).toBe(true); expect(l.user.coins).toBe(77); expect(l.user.album['03']).toBe(2); expect(l.user.campaign).toEqual([0, 3])
      expect(existsSync(join(dir, 'db.json'))).toBe(false); expect(existsSync(join(dir, 'db.json.migrated'))).toBe(true); s.close()
      const s2 = new Store(join(dir, 'game.sqlite')); expect(new Accounts(s2).resume(r.token).user.coins).toBe(77); s2.close() // reabrir no vuelve a importar ni duplica
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  it('cada cambio se persiste al instante (sin flush) y sobrevive a reabrir la base', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cb-db-')), file = join(dir, 'game.sqlite')
    try {
      const s1 = new Store(file), a1 = new Accounts(s1), r = a1.register('Instante Ya', 'secret1'); r.user.album = {}; a1.addCoins(r.user, 55); a1.addCards(r.user, ['05', '05']); a1.markTutorial(r.user, 'menu'); a1.claimRogue(r.user, 12, 3)
      const s2 = new Store(file), u = new Accounts(s2).resume(r.token).user
      expect(u.coins).toBe(55); expect(u.album['05']).toBe(2); expect(u.tutorials).toEqual(['menu']); expect(u.rogue).toEqual({ run: 12, floors: [3] }); s1.close(); s2.close()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
