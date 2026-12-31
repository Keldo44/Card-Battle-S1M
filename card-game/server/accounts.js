// Cuentas: usuario (se muestra como lo escribió; por dentro `slug` = clave sin acentos/mayúsculas y con «_») + contraseña (scrypt) + sesión por token, álbum { id: cantidad }, monedas, progreso y recompensas.
import { createHmac, randomInt, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { ALL_CARDS, CARD_BY_ID } from '../src/data/cardRows.js'
import { TOKEN_EMOJIS, TOKEN_LEN, PACK_PRICE, SHOP, SHOP_BY_ID, STARTER, CAMPAIGN, TUTORIAL_IDS, LEGENDARY, LEGENDARY_BY_BASE, LEGENDARY_BY_ID, ADMINS, BULK_MAX, DAILY, SEASON_FORCE } from './config.js'
import { dayKey, msUntilNextDay } from '../src/data/dayKey.js'
import { activeSeasonId } from '../src/data/seasons.js'
import { userKey, cleanName, passwordOk, slugify, displayName, parseToken } from '../src/data/account.js'
import { validateState } from '../src/data/userState.js'
export { userKey, cleanName, passwordOk, slugify, displayName, parseToken }

// CONTRASEÑAS: scrypt con sal aleatoria por cuenta → 's1$sal$hash' (hex). Se compara en tiempo constante; nunca se guarda ni se devuelve la contraseña.
const hashPassword = (pw) => { const salt = randomBytes(16); return `s1$${salt.toString('hex')}$${scryptSync(pw.normalize('NFC'), salt, 64).toString('hex')}` }
const DUMMY = hashPassword('sin-cuenta') // si el usuario no existe se hace igual el cálculo: no se distingue «usuario inexistente» de «contraseña mala» por el tiempo
const checkPassword = (pw, stored) => {
  const [v, salt, hash] = String(stored || DUMMY).split('$'); if (v !== 's1' || !salt || !hash) return false
  const a = scryptSync(String(pw ?? '').normalize('NFC'), Buffer.from(salt, 'hex'), 64), b = Buffer.from(hash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b) && stored !== undefined && stored !== null
}
import { drawProduct } from './packs.js'

const sample = (arr, n) => { const a = [...arr], out = []; while (out.length < n && a.length) out.push(a.splice(randomInt(a.length), 1)[0]); return out }

export class Accounts {
  constructor(store) { this.store = store }
  hash(token) { return createHmac('sha256', this.store.secret).update(token).digest('hex') }

  /** Cartas de bienvenida: STARTER.CHARS personajes distintos (al azar, sin repetir personaje) y STARTER.ITEMS objetos. Sin rarezas: todos pueden salir. */
  starterAlbum() {
    const album = {}
    const chars = ALL_CARDS.filter((c) => c.kind === 'creature' && c.base === c.id)
    for (const c of sample(chars, STARTER.CHARS)) album[c.id] = 1
    for (const c of sample(ALL_CARDS.filter((c) => c.kind === 'item'), STARTER.ITEMS)) album[c.id] = 1
    return album
  }

  /** Sesión nueva: token aleatorio que el navegador guarda (no es la contraseña). En la base solo queda su hash. */
  newSession(user) { const token = randomBytes(24).toString('hex'); this.store.addToken(this.hash(token), user.slug); return token }

  /** Alta con usuario y contraseña. → { ok:true, token (sesión), user } | { ok:false, reason:'name_invalid'|'pass_invalid'|'name_taken' } */
  register(rawName, password) {
    const slug = userKey(rawName), display = cleanName(rawName)
    if (!slug || !display) return { ok: false, reason: 'name_invalid' }
    if (!passwordOk(password)) return { ok: false, reason: 'pass_invalid' }
    if (this.store.user(slug)) return { ok: false, reason: 'name_taken' }
    const token = randomBytes(24).toString('hex')
    const user = { slug, display, pass: hashPassword(password), coins: STARTER.COINS, album: this.starterAlbum(), stats: { wins: 0, losses: 0 }, campaign: [], rogue: { run: null, floors: [] }, tutorials: [], legendaries: [], state: {}, created: Date.now() }
    this.store.create(user, this.hash(token))
    return { ok: true, token, user }
  }

  /** Entrar con usuario (como lo escriba: se normaliza) y contraseña. → { ok, token, user } | { ok:false, reason:'bad_credentials' } */
  login(rawName, password) {
    const user = this.store.user(userKey(rawName) || '')
    const good = checkPassword(password, user?.pass)   // se calcula siempre (aunque no exista la cuenta) para no dar pistas por el tiempo
    return user && user.pass && good ? { ok: true, token: this.newSession(user), user } : { ok: false, reason: 'bad_credentials' }
  }

  /** Recupera la sesión guardada en el navegador: token de sesión, o el código de 4 emojis de una cuenta antigua. → { ok, user } | { ok:false, reason:'bad_token' } */
  resume(rawToken) {
    const t = parseToken(rawToken) || (typeof rawToken === 'string' && /^[0-9a-f]{48}$/.test(rawToken) ? rawToken : null)
    const user = t && this.store.byTokenHash(this.hash(t)); return user ? { ok: true, user } : { ok: false, reason: 'bad_token' }
  }
  logout(rawToken) { if (typeof rawToken === 'string') this.store.delToken(this.hash(parseToken(rawToken) || rawToken)) }

  /** Migra una cuenta antigua (sin contraseña): elige su usuario (puede cambiar de «ana-maría» a «Ana María») y su contraseña. Se invalidan los códigos antiguos y se abre sesión nueva.
   *  → { ok, token, user } | { ok:false, reason:'name_invalid'|'pass_invalid'|'name_taken'|'already' } */
  claim(user, rawName, password) {
    if (user.pass) return { ok: false, reason: 'already' }
    const slug = userKey(rawName), display = cleanName(rawName)
    if (!slug || !display) return { ok: false, reason: 'name_invalid' }
    if (!passwordOk(password)) return { ok: false, reason: 'pass_invalid' }
    if (slug !== user.slug && !this.store.rename(user.slug, slug)) return { ok: false, reason: 'name_taken' }
    this.store.setCredentials(user, display, hashPassword(password)); this.store.delTokensOf(user.slug)
    return { ok: true, token: this.newSession(user), user }
  }

  /** Lo que ve el cliente. Nunca incluye el hash del token. */
  profile(user) {
    return { slug: user.slug, name: user.display || displayName(user.slug), legacy: !user.pass, coins: user.coins, album: user.album, stats: user.stats, campaign: user.campaign, packPrice: PACK_PRICE, shop: SHOP,
      owned: Object.keys(user.album).length, total: ALL_CARDS.length, tutorials: user.tutorials, legendaries: user.legendaries,
      state: user.state || {}, isAdmin: this.isAdmin(user), bulkMax: BULK_MAX,
      daily: this.dailyStatus(user), season: activeSeasonId(dayKey(Date.now(), DAILY.TZ), { force: SEASON_FORCE }) }
  }

  isAdmin(user) { return ADMINS.includes(user.slug) }

  /** Guarda un dato de estado de la cuenta (mazo, progreso, partida de Rogue, skins…) en la base de datos. → { ok, value } | { ok:false, reason } */
  setState(user, key, value) {
    const r = validateState(key, value, { user, legendaryById: LEGENDARY_BY_ID })
    if (!r.ok) return r
    this.store.setState(user, key, r.value); return r
  }

  addCoins(user, n) { if (n > 0) { user.coins += n; this.store.save(user) } return n }
  /** Cobra/paga una cantidad ya validada (casino): nunca deja el saldo en negativo. */
  adjust(user, delta) { user.coins = Math.max(0, user.coins + delta); this.store.save(user); return user.coins }
  addCards(user, ids) { for (const id of ids) if (CARD_BY_ID.has(id)) user.album[id] = (user.album[id] || 0) + 1; this.store.save(user) }

  /** Compra un producto de la tienda: descuenta su precio y añade las cartas al álbum. → { ok, cards:[{id,isNew}], product } | { ok:false, reason:'no_coins'|'bad_item' } */
  buy(user, itemId, rng, legRoll = Math.random, qty = 1) {
    const p = SHOP_BY_ID[itemId]; if (!p) return { ok: false, reason: 'bad_item' }
    qty = Math.floor(Number(qty)); if (!(qty >= 1 && qty <= BULK_MAX)) return { ok: false, reason: 'bad_qty' }
    const total = p.price * qty
    if (user.coins < total) return { ok: false, reason: 'no_coins' }
    user.coins -= total
    const cards = this.#grant(user, p, rng, legRoll, qty)
    return { ok: true, cards, product: p.id, price: total, qty }
  }
  #grant(user, p, rng, legRoll, qty) {
    const ids = Array.from({ length: qty }, () => drawProduct(p.id, rng)).flat(), seen = new Set() // compra masiva: `qty` productos de golpe (apertura «bulk»)
    const cards = ids.map((id) => { // legendaria camuflada: la carta cuenta como la normal, pero puede ser su sprite único
      const isNew = !user.album[id] && !seen.has(id); seen.add(id)
      const leg = LEGENDARY_BY_BASE.get(id), hit = leg && LEGENDARY.CHANCE > 0 && legRoll() < LEGENDARY.CHANCE
      if (!hit) return { id, isNew }
      const firstLeg = !user.legendaries.includes(leg.id); if (firstLeg) user.legendaries.push(leg.id)
      return { id, isNew, legendary: leg.id, firstLegendary: firstLeg }
    })
    this.addCards(user, ids)
    return cards
  }
  dailyStatus(user, now = Date.now()) {
    const day = dayKey(now, DAILY.TZ), last = this.store.lastDaily(user.slug)
    return { available: !last || day > last, day, tz: DAILY.TZ, msToReset: msUntilNextDay(now, DAILY.TZ) } // (day > last: si el reloj del servidor retrocede no se vuelve a cobrar)
  }
  claimDaily(user, rng, legRoll = Math.random, now = Date.now()) {
    const s = this.dailyStatus(user, now)
    if (!s.available || !this.store.claimDaily(user.slug, s.day)) return { ok: false, reason: 'already_claimed' }
    const p = SHOP_BY_ID[DAILY.PRODUCT]
    return { ok: true, cards: this.#grant(user, p, rng, legRoll, 1), product: p.id, price: 0 }
  }
  /** Compatibilidad: un sobre normal. */
  buyPack(user, rng) { return this.buy(user, 'pack', rng) }

  /** Marca un tutorial como visto (solo ids conocidos). → true si era nuevo. */
  markTutorial(user, id) { if (!TUTORIAL_IDS.includes(id) || user.tutorials.includes(id)) return false; user.tutorials.push(id); this.store.save(user); return true }
  /** Vuelve a activar todos los tutoriales (opción «ver de nuevo»). */
  resetTutorials(user) { user.tutorials = []; this.store.resetTutorials?.(user.slug); this.store.save(user) }

  recordResult(user, won) { user.stats[won ? 'wins' : 'losses']++; this.store.save(user) }
  /** Campaña: ¿cobra este nivel? (la primera vez, o siempre si CAMPAIGN.REPEAT) y lo marca. */
  claimCampaign(user, level) {
    const first = !user.campaign.includes(level)
    if (first) { user.campaign.push(level); this.store.save(user) }
    return first || CAMPAIGN.REPEAT
  }
  /** Rogue: cada piso de cada run se cobra una vez. */
  claimRogue(user, run, floor) {
    if (user.rogue.run !== run) user.rogue = { run, floors: [] }
    if (user.rogue.floors.includes(floor)) return false
    user.rogue.floors.push(floor); this.store.save(user); return true
  }
}
