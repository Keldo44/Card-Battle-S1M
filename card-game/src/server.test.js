// Servidor de juego: cuentas, token de emojis, álbum, sobres, recompensas (online y PvE), validación de mazos, límites y persistencia.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer, fastForward } from './test/server.js'
import { wait } from './test/helpers.js'
import { connect } from './net/connection.js'
import { userKey, cleanName, passwordOk, displayName, parseToken } from './data/account.js'
import { TOKEN_EMOJIS } from '../server/config.js'
import * as C from '../server/config.js'
import { drawPack, drawProduct, POOLS } from '../server/packs.js'
import { Store } from '../server/store.js'
import { Accounts } from '../server/accounts.js'
import { CARD_BY_ID, ALL_CARDS } from './data/cardRows.js'
import { SHOP, SHOP_BY_ID, AI_REWARD, CARD_PRICE, PACK_PRICE, groupCards } from './data/shop.js'
import { randomDeckFromAlbum, validateDeckForAlbum, validateDeck } from './data/deckRules.js'
import { LEVELS } from './data/survival.js'
import { FLOORS } from './data/rogue.js'

let S, ff
beforeAll(async () => { S = await startServer() })
afterAll(() => S.close())
afterEach(() => { ff?.restore(); ff = null })
const rejects = async (p) => { try { await p; return null } catch (e) { return e.message } }
const give = (slug, coins) => { S.store.user(slug).coins = coins }

describe('usuario y contraseña', () => {
  it('el usuario se respeta al mostrarlo; por dentro: sin acentos, sin mayúsculas y con «_» en vez de espacios', () => {
    expect(userKey('  Ana   María ')).toBe('ana_maria'); expect(cleanName('  Ana   María ')).toBe('Ana María')
    expect(userKey('ÁNGEL Núñez')).toBe('angel_nunez'); expect(cleanName('ÁNGEL Núñez')).toBe('ÁNGEL Núñez'); expect(userKey('ñandú')).toBe('nandu')
    expect(userKey('Pepe.Luis')).toBe('pepe.luis'); expect(userKey('José-María')).toBe('jose-maria')
    expect(userKey('ab')).toBeNull(); expect(userKey('a'.repeat(17))).toBeNull(); expect(userKey('x<y>')).toBeNull(); expect(userKey('_ana')).toBeNull(); expect(cleanName('Ana!')).toBeNull()
    expect(displayName('ana-maría')).toBe('Ana maría') // solo para cuentas antiguas sin nombre guardado
  })
  it('contraseña: 6 a 64 caracteres', () => { expect(passwordOk('12345')).toBe(false); expect(passwordOk('123456')).toBe(true); expect(passwordOk('x'.repeat(65))).toBe(false); expect(passwordOk(undefined)).toBe(false) })
  it('el código de 4 emojis (solo para migrar cuentas antiguas) tolera espacios y selectores de variación', () => {
    const t = '🐶🐱🐭🐹'; expect(parseToken(t)).toBe(t); expect(parseToken('🐶 🐱 🐭 🐹\uFE0F')).toBe(t); expect(parseToken('🐶🐱🐭')).toBeNull(); expect(parseToken('abcd')).toBeNull()
    expect(TOKEN_EMOJIS.every((e) => [...e].length === 1)).toBe(true)
  })
})

describe('cuentas', () => {
  it('registro con usuario y contraseña: el nombre se muestra como se escribió y la clave interna es la normalizada', async () => {
    const a = await S.client(), r = await a.register('Pepe  Luis Ñu', 'secret1')
    expect(r.profile.name).toBe('Pepe Luis Ñu'); expect(r.profile.slug).toBe('pepe_luis_nu'); expect(r.profile.legacy).toBe(false)
    expect(r.token).toMatch(/^[0-9a-f]{48}$/); expect(JSON.stringify(r)).not.toMatch(/secret1|scrypt|s1\$/)
    const b = await S.client()
    expect(await rejects(b.register('PEPE luis NU', 'otra-clave'))).toBe('name_taken')   // misma clave aunque cambien mayúsculas, acentos y espacios
    expect(await rejects(b.register('x', 'secret1'))).toBe('name_invalid'); expect(await rejects(b.register('Nuevo Usuario', '123'))).toBe('pass_invalid')
  })
  it('login con usuario (da igual cómo lo escriba) y contraseña; falla con contraseña mala o usuario inexistente (mismo error)', async () => {
    const a = await S.client(), { token } = await a.register('Login Test', 'clave-buena')
    const b = await S.client(), r = await b.login('  LOGIN   test ', 'clave-buena')
    expect(r.profile.slug).toBe('login_test'); expect(r.profile.name).toBe('Login Test'); expect(r.token).not.toBe(token) // cada login abre su propia sesión
    expect(await rejects((await S.client()).login('Login Test', 'clave-MALA'))).toBe('bad_credentials')
    expect(await rejects((await S.client()).login('No Existo', 'clave-buena'))).toBe('bad_credentials')
    expect(await rejects((await S.client()).request('buy_pack'))).toBe('auth')
  })
  it('la sesión guardada en el navegador (token) recupera la cuenta; cerrar sesión la invalida', async () => {
    const a = await S.client(), { token } = await a.register('Sesion Test', 'secret1')
    const b = await S.client(); expect((await b.request('resume', { token })).profile.slug).toBe('sesion_test')
    expect(await rejects((await S.client()).request('resume', { token: 'f'.repeat(48) }))).toBe('bad_token')
    await a.request('logout', { token }); expect(await rejects((await S.client()).request('resume', { token }))).toBe('bad_token')
  })
  it('las contraseñas se guardan con scrypt + sal (nunca en claro) y dos cuentas con la misma contraseña tienen hashes distintos', () => {
    const acc = new Accounts(new Store(null)), u1 = acc.register('Cuenta Uno', 'misma-clave').user, u2 = acc.register('Cuenta Dos', 'misma-clave').user
    expect(u1.pass).toMatch(/^s1\$[0-9a-f]{32}\$[0-9a-f]{128}$/); expect(u1.pass).not.toContain('misma-clave'); expect(u1.pass).not.toBe(u2.pass)
  })
  it('los tokens de sesión no se repiten (300 cuentas)', () => {
    const acc = new Accounts(new Store(null)), seen = new Set()
    for (let i = 0; i < 300; i++) { const r = acc.register('jugador' + i, 'secret1'); expect(seen.has(r.token)).toBe(false); seen.add(r.token) }
  })
  it('cuenta ANTIGUA (código de 4 emojis, sin contraseña): entra con su código, queda `legacy` y migra eligiendo usuario y contraseña sin perder nada; el código deja de valer', async () => {
    const T = await startServer()
    const old = { slug: 'ana-maría', coins: 123, album: { '03': 2 }, stats: { wins: 4, losses: 1 }, campaign: [1, 2], rogue: { run: null, floors: [] }, tutorials: ['menu'], legendaries: [], state: { deck: ['03'] }, created: 1 }
    T.store.create(old, T.accounts.hash('🐶🐱🐭🐹'))
    const c = await T.client(); const r = await c.request('resume', { token: '🐶🐱🐭🐹' })
    expect(r.profile.legacy).toBe(true); expect(r.profile.name).toBe('Ana maría')
    const m = await c.request('claim', { name: 'Ana María', password: 'nueva-clave' })
    expect(m.profile.legacy).toBe(false); expect(m.profile.slug).toBe('ana_maria'); expect(m.profile.name).toBe('Ana María'); expect(m.profile.coins).toBe(123); expect(m.profile.album['03']).toBe(2); expect(m.profile.campaign).toEqual([1, 2])
    expect(T.store.user('ana-maría')).toBeNull(); expect(T.store.user('ana_maria').state.deck).toEqual(['03'])
    expect(await rejects((await T.client()).request('resume', { token: '🐶🐱🐭🐹' }))).toBe('bad_token')   // el código antiguo ya no entra
    expect((await (await T.client()).login('ANA maria', 'nueva-clave')).profile.coins).toBe(123)        // ahora entra con usuario y contraseña
    expect(await rejects(c.request('claim', { name: 'Otra Cosa', password: 'secret1' }))).toBe('already')
    await T.close()
  })
  it('migrar una cuenta antigua a un usuario ya cogido falla sin tocar nada', async () => {
    const T = await startServer(); await (await T.client()).register('Ocupado', 'secret1')
    T.store.create({ slug: 'viejo', coins: 5, album: {}, stats: { wins: 0, losses: 0 }, campaign: [], rogue: { run: null, floors: [] }, tutorials: [], legendaries: [], state: {}, created: 1 }, T.accounts.hash('🐱🐱🐱🐱'))
    const c = await T.client(); await c.request('resume', { token: '🐱🐱🐱🐱' })
    expect(await rejects(c.request('claim', { name: 'OCUPADO', password: 'secret1' }))).toBe('name_taken'); expect(T.store.user('viejo').coins).toBe(5)
    await T.close()
  })
  it('cada cuenta empieza con un álbum jugable: ≥ 8 personajes distintos y un mazo aleatorio válido', async () => {
    const c = await S.client('Starter Test'), album = c.profile.album
    expect(Object.values(album).every((n) => n === 1)).toBe(true)
    const deck = randomDeckFromAlbum(album); expect(deck).not.toBeNull(); expect(validateDeckForAlbum(deck, album).ok).toBe(true)
  })
  it('límite de intentos: tras muchos intentos fallidos desde la misma IP se bloquea el login (servidor aparte para no contaminar a los demás)', async () => {
    const T = await startServer(); const c = await T.client(); let last
    for (let i = 0; i < C.LIMITS.loginFails + 2; i++) last = await rejects(c.login('Nadie Aqui', 'mala-' + i))
    expect(last).toBe('rate_limited'); await T.close()
  })
})

describe('tienda y sobres', () => {
  it('el sobre cuesta 100 (5 × 20): descuenta monedas, suma al álbum y marca las cartas nuevas', async () => {
    const c = await S.client('Sobres Test'); give(c.profile.slug, 250)
    const before = { ...c.profile.album }, r = await c.buyPack()
    expect(PACK_PRICE).toBe(CARD_PRICE * C.PACK_SIZE); expect(C.PACK_SIZE).toBe(5)
    expect(r.cards).toHaveLength(C.PACK_SIZE); expect(r.profile.coins).toBe(150)
    for (const { id, isNew } of r.cards) expect(isNew).toBe(!before[id] ? isNew : false)
    expect(Object.values(r.profile.album).reduce((a, b) => a + b, 0)).toBe(Object.values(before).reduce((a, b) => a + b, 0) + C.PACK_SIZE)
    await c.buyPack(); expect(await rejects(c.buyPack())).toBe('no_coins'); expect(c.profile.coins).toBe(50)
  })
  it('el perfil trae el catálogo de la tienda con el precio de cada producto', async () => {
    const c = await S.client('Catalogo Test'); expect(c.profile.shop).toEqual(SHOP)
    expect(SHOP.map((p) => p.id)).toEqual(['card', 'pack', 'pack_chars', 'pack_items']); expect(SHOP_BY_ID.card.price).toBe(20)
  })
  it('cada producto cobra SU precio y da SU número y tipo de cartas; un producto inexistente se rechaza', async () => {
    const c = await S.client('Productos Test'); give(c.profile.slug, 1000); let coins = 1000
    for (const p of SHOP) {
      const r = await c.shopBuy(p.id); coins -= p.price
      expect(r.cards).toHaveLength(p.count); expect(r.profile.coins).toBe(coins); expect(r.product).toBe(p.id)
      if (p.pool !== 'all') expect(r.cards.every((x) => CARD_BY_ID.get(x.id).kind === p.pool)).toBe(true)
    }
    expect(await rejects(c.shopBuy('oro_gratis'))).toBe('bad_item'); expect(c.profile.coins).toBe(coins)
  })
  it('SIN RAREZAS: todas las cartas del pool tienen la misma probabilidad (chi-cuadrado) y solo salen cartas del catálogo', () => {
    let seed = 12345; const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) // LCG determinista
    for (const pool of ['all', 'creature', 'item']) {
      const N = POOLS[pool].length, draws = 400 * N, count = new Map(POOLS[pool].map((c) => [c.id, 0]))
      for (let k = 0; k < draws / 5; k++) for (const id of drawProduct(pool === 'all' ? 'pack' : pool === 'creature' ? 'pack_chars' : 'pack_items', rng)) { expect(CARD_BY_ID.has(id)).toBe(true); count.set(id, count.get(id) + 1) }
      const exp = draws / N, chi = [...count.values()].reduce((a, o) => a + (o - exp) ** 2 / exp, 0)
      expect(chi).toBeLessThan(N - 1 + 5 * Math.sqrt(2 * (N - 1))) // ≈ 5 σ por encima de la media de una χ²(N−1): sin sesgos de rareza
      expect(Math.min(...count.values())).toBeGreaterThan(exp * 0.6); expect(Math.max(...count.values())).toBeLessThan(exp * 1.4)
    }
    expect(drawPack()).toHaveLength(C.PACK_SIZE)
  })
  it('groupCards agrupa repetidas con su cantidad (xN) y conserva el orden y la marca de nueva', () => {
    expect(groupCards([{ id: 'a', isNew: false }, { id: 'b', isNew: true }, { id: 'a', isNew: false }, { id: 'a', isNew: false }])).toEqual([{ id: 'a', n: 3, isNew: false }, { id: 'b', n: 1, isNew: true }])
  })
})

describe('combates online: recompensas', () => {
  const duel = async (n1, n2, code) => {
    const [a, b] = [await S.client(n1), await S.client(n2)], ea = [], eb = []
    const la = connect(a, code, { onReady: (i) => ea.push(i) }, { deck: null }); await wait(150)
    const lb = connect(b, code, { onReady: (i) => eb.push(i) }, { deck: null }); await wait(300)
    expect(ea).toHaveLength(1); expect(eb).toHaveLength(1)
    return { a, b, la, lb }
  }
  it('el ganador cobra 40 + 2 por minuto (7 min → 54) y el perdedor un tercio redondeado a la baja (18)', async () => {
    const { a, b, la, lb } = await duel('Duelo Uno', 'Duelo Dos', 'D001'); ff = fastForward(); ff.add(7 * 60 + 20)
    la.finish(true); lb.finish(false); await wait(200)
    expect(a.snap.matchResult).toMatchObject({ won: true, coins: 54, minutes: 7 }); expect(b.snap.matchResult).toMatchObject({ won: false, coins: 18 })
    expect(a.profile.coins).toBe(54); expect(b.profile.coins).toBe(18); expect(a.profile.stats.wins).toBe(1); expect(b.profile.stats.losses).toBe(1)
    la.close(); lb.close()
  })
  it('tope de 60 monedas al ganador (y 20 al perdedor) aunque dure una hora', async () => {
    const { a, b, la, lb } = await duel('Tope Uno', 'Tope Dos', 'D002'); ff = fastForward(); ff.add(3600)
    la.finish(false); lb.finish(true); await wait(200)
    expect(b.snap.matchResult.coins).toBe(60); expect(a.snap.matchResult.coins).toBe(20)
    la.close(); lb.close()
  })
  it('una partida de menos de 30 s no da monedas', async () => {
    const { a, b, la, lb } = await duel('Corta Uno', 'Corta Dos', 'D003')
    la.finish(true); lb.finish(false); await wait(200)
    expect(a.snap.matchResult).toMatchObject({ coins: 0, reason: 'too_short' }); expect(b.profile.coins).toBe(0)
    la.close(); lb.close()
  })
  it('informes que se contradicen (los dos dicen que ganaron) → sin monedas para nadie', async () => {
    const { a, b, la, lb } = await duel('Disp Uno', 'Disp Dos', 'D004'); ff = fastForward(); ff.add(600)
    la.finish(true); lb.finish(true); await wait(200)
    expect(a.snap.matchResult.reason).toBe('disputed'); expect(a.profile.coins + b.profile.coins).toBe(0)
    la.close(); lb.close()
  })
  it('si uno se marcha en plena partida pierde: el que se queda gana', async () => {
    const { a, b, la } = await duel('Huye Uno', 'Huye Dos', 'D005'); ff = fastForward(); ff.add(5 * 60 + 5)
    la.close(); await wait(250)
    expect(b.snap.matchResult).toMatchObject({ won: true, coins: 50, reason: 'forfeit' }); expect(a.profile.coins).toBe(16) // 1/3 de 50 = 16
  })
  it('no se puede jugar contra uno mismo (dos pestañas de la misma cuenta)', async () => {
    const a = await S.client('Solo Yo'), b = await S.client(); await b.request('resume', { token: a.token })
    const errs = []; const la = connect(a, 'SELF', {}, { deck: null }); await wait(150); const lb = connect(b, 'SELF', { onError: (e) => errs.push(e) }, { deck: null }); await wait(200)
    expect(errs).toEqual(['self']); la.close(); lb.close()
  })
})

describe('mazos: el servidor valida contra el álbum', () => {
  it('un mazo con cartas que no tienes (o más copias de las que tienes) se rechaza con motivo', async () => {
    const c = await S.client('Trampa Test'), album = c.profile.album
    const missing = [...CARD_BY_ID.keys()].filter((id) => !album[id] && CARD_BY_ID.get(id).kind === 'creature').slice(0, 8)
    const errs = []; const l = connect(c, 'TR01', { onError: (e, m) => errs.push([e, m]) }, { deck: Object.fromEntries(missing.map((id) => [id, 1])) }); await wait(200)
    expect(errs[0][0]).toBe('bad_deck'); expect(errs[0][1]).toMatch(/álbum|desconocidas/); l.close()
    const own = Object.keys(album).filter((id) => CARD_BY_ID.get(id).kind === 'creature').slice(0, 8), over = Object.fromEntries(own.map((id) => [id, 2]))
    const errs2 = []; const l2 = connect(c, 'TR02', { onError: (e, m) => errs2.push([e, m]) }, { deck: over }); await wait(200)
    expect(errs2[0][0]).toBe('bad_deck'); expect(errs2[0][1]).toMatch(/No tienes 2/); l2.close()
    expect(validateDeck({ [own[0]]: 1 }).ok).toBe(false)
  })
})

describe('combates contra la IA: recompensas por sesión', () => {
  it('campaña: 15 → 95 (+10 por nivel) y 200 el último, solo la primera vez que lo superas (695 en total)', async () => {
    const c = await S.client('Campa Test'); ff = fastForward()
    const win = async (level) => { const sid = await c.fightStart({ kind: 'campaign', level }); ff.add(20); return c.fightEnd(sid, true) }
    expect((await win(0)).coins).toBe(15); expect(c.profile.coins).toBe(15)
    expect(await win(0)).toMatchObject({ coins: 0, reason: 'already_cleared' })
    expect((await win(1)).coins).toBe(25); expect((await win(C.CAMPAIGN.LEVELS - 1)).coins).toBe(200)
    const sid = await c.fightStart({ kind: 'campaign', level: 2 }); ff.add(20)
    expect((await c.fightEnd(sid, false)).coins).toBe(0) // derrota: nada
    expect(C.CAMPAIGN.LEVELS).toBe(LEVELS.length)
    expect(Array.from({ length: C.CAMPAIGN.LEVELS }, (_, l) => C.campaignReward(l)).reduce((a, b) => a + b, 0)).toBe(695)
  })
  it('rogue: 5 + 3 por piso (jefes ×2: 5, 10, 15) y cada piso de cada run se cobra una vez; una run completa = 540', async () => {
    const c = await S.client('Rogue Test'); ff = fastForward()
    const win = async (floor, run = 111) => { const sid = await c.fightStart({ kind: 'rogue', floor, run }); ff.add(20); return c.fightEnd(sid, true) }
    expect((await win(1)).coins).toBe(8); expect((await win(3)).coins).toBe(14); expect((await win(5)).coins).toBe(40); expect((await win(15)).coins).toBe(100)
    expect(await win(3)).toMatchObject({ coins: 0, reason: 'already_claimed' }); expect((await win(3, 222)).coins).toBe(14) // otra run, otro cobro
    expect(C.ROGUE_FLOORS).toBe(FLOORS); expect(C.rogueReward(14)).toBeGreaterThan(C.rogueReward(2))
    expect(Array.from({ length: FLOORS }, (_, f) => C.rogueReward(f + 1)).reduce((a, b) => a + b, 0)).toBe(540)
  })
  it('combate suelto contra la IA: cantidad FIJA según la dificultad (10/20/30/40/50) solo si ganas; perder no paga', async () => {
    const c = await S.client('Libre Test'); ff = fastForward(); let total = 0
    for (let tier = 0; tier < AI_REWARD.length; tier++) {
      const sid = await c.fightStart({ kind: 'ai', tier }); ff.add(20 + tier * 600) // la duración NO influye
      const r = await c.fightEnd(sid, true); expect(r.coins).toBe(10 * (tier + 1)); total += r.coins
    }
    expect(c.profile.coins).toBe(total); expect(AI_REWARD).toEqual(C.AI_REWARD)
    const lost = await c.fightStart({ kind: 'ai', tier: 4 }); ff.add(300); expect(await c.fightEnd(lost, false)).toMatchObject({ coins: 0, reason: 'ai_lost' })
    const dflt = await c.fightStart({ kind: 'ai' }); ff.add(60); expect((await c.fightEnd(dflt, true)).coins).toBe(30) // sin dificultad → Normal
  })
  it('IA: un combate «instantáneo» no cuenta; sesión ajena o repetida, tampoco; dificultad o nivel inválidos se rechazan', async () => {
    const c = await S.client('Libre Test2'); ff = fastForward()
    let sid = await c.fightStart({ kind: 'ai', tier: 1 }); ff.add(30); expect((await c.fightEnd(sid, true)).coins).toBe(20)
    expect(await c.fightEnd(sid, true)).toBeNull() // la sesión ya se cobró
    sid = await c.fightStart({ kind: 'ai', tier: 4 }); expect(await c.fightEnd(sid, true)).toMatchObject({ coins: 0, reason: 'too_fast' })
    const other = await S.client('Libre Otro'); sid = await c.fightStart({ kind: 'ai', tier: 0 }); ff.add(300)
    expect(await rejects(other.request('fight_end', { sid, won: true }))).toBe('bad_session')
    expect(await rejects(c.request('fight_start', { kind: 'campaign', level: 99 }))).toBe('bad_request')
    expect(await rejects(c.request('fight_start', { kind: 'ai', tier: 9 }))).toBe('bad_request')
  })
})

describe('persistencia', () => {
  it('las cuentas, el álbum y las monedas sobreviven a un reinicio del servidor', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cb-')), file = join(dir, 'game.sqlite')
    try {
      const s1 = new Store(file), a1 = new Accounts(s1), r = a1.register('Guardada Test', 'secret1'); r.user.coins = 321; a1.addCards(r.user, ['77']); s1.flush()
      expect(existsSync(file)).toBe(true)
      const a2 = new Accounts(new Store(file)), l = a2.resume(r.token)
      expect(l.ok).toBe(true); expect(l.user.coins).toBe(321); expect(l.user.album['77']).toBeGreaterThan(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
