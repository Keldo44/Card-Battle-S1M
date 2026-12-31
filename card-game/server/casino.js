// Casino (autoridad del SERVIDOR): ruleta, blackjack y apuestas a combates. Cada jugada descuenta la apuesta ANTES de sortear y paga después;
// los sorteos usan `crypto.randomInt`. Todas las cifras viven en src/data/casino.js. Cada ronda cerrada queda en la tabla `casino_log`.
import { randomInt, randomBytes } from 'node:crypto'
import { ALL_CARDS } from '../src/data/cardRows.js'
import { BET, BJ, SUITS, RANKS, FIGHT, validRouletteBet, roulettePayout, handValue, isBlackjack } from '../src/data/casino.js'
import { simulateDuel, winProbability, oddsFor } from '../src/data/duel.js'

const rngCrypto = () => randomInt(0, 2 ** 31) / 2 ** 31
const pick = (a) => a[randomInt(a.length)]
const publicCard = (c) => ({ id: c.id, name: c.name, type: c.type, attack: c.attack, hp: c.hp, rank: c.rank })

export class Casino {
  constructor(accounts, store) { this.accounts = accounts; this.store = store; this.bj = new Map(); this.matches = new Map() }
  #log(user, game, bet, payout) { try { this.store.logCasino(user.slug, game, bet, payout) } catch { /* el registro nunca debe romper la jugada */ } }

  // ── Ruleta ──
  roulette(user, bets) {
    if (!Array.isArray(bets) || !bets.length || bets.length > 40 || !bets.every(validRouletteBet)) return { reason: 'bad_bet' }
    const total = bets.reduce((s, b) => s + b.amount, 0)
    if (total > BET.MAX_PER_SPIN) return { reason: 'bet_too_high' }
    if (user.coins < total) return { reason: 'no_coins' }
    this.accounts.adjust(user, -total)
    const n = randomInt(37), payout = roulettePayout(bets, n)
    if (payout) this.accounts.adjust(user, payout)
    this.#log(user, 'roulette', total, payout)
    return { n, bet: total, payout, net: payout - total }
  }

  // ── Blackjack ── (sin dividir ni seguro; una mano por ronda; baraja nueva de BJ.DECKS mazos en cada mano)
  #shoe() { const s = []; for (let d = 0; d < BJ.DECKS; d++) for (const su of SUITS) for (const r of RANKS) s.push({ r, s: su }); for (let i = s.length - 1; i > 0; i--) { const j = randomInt(i + 1); [s[i], s[j]] = [s[j], s[i]] } return s }
  #view(g, reveal) {
    const dealer = reveal ? g.dealer : [g.dealer[0], { hidden: true }]
    return { state: g.done ? 'done' : 'playing', bet: g.bet, player: g.player, dealer, playerTotal: handValue(g.player).total, dealerTotal: reveal ? handValue(g.dealer).total : null,
      canDouble: !g.done && g.player.length === 2 && BJ.DOUBLE_ON.includes(handValue(g.player).total), ...(g.done ? { outcome: g.outcome, payout: g.payout, net: g.payout - g.bet } : {}) }
  }
  #finish(user, g, outcome) {
    const mult = { blackjack: 1 + BJ.BLACKJACK_PAYS, win: 2, push: 1, lose: 0 }[outcome]
    g.done = true; g.outcome = outcome; g.payout = Math.floor(g.bet * mult)
    if (g.payout) this.accounts.adjust(user, g.payout)
    this.bj.delete(user.slug); this.#log(user, 'blackjack', g.bet, g.payout)
    return { ok: true, ...this.#view(g, true) }
  }
  #settle(user, g) {
    while (handValue(g.dealer).total < BJ.DEALER_STANDS) g.dealer.push(g.shoe.pop())
    const p = handValue(g.player).total, d = handValue(g.dealer).total
    return this.#finish(user, g, d > 21 || p > d ? 'win' : p === d ? 'push' : 'lose')
  }
  blackjackDeal(user, bet) {
    if (this.bj.has(user.slug)) return { reason: 'round_open', ...{ view: this.#view(this.bj.get(user.slug), false) } }
    if (!Number.isInteger(bet) || bet < BET.MIN || bet > BET.MAX) return { reason: 'bad_bet' }
    if (user.coins < bet) return { reason: 'no_coins' }
    this.accounts.adjust(user, -bet)
    const shoe = this.#shoe(), g = { bet, shoe, player: [shoe.pop(), shoe.pop()], dealer: [shoe.pop(), shoe.pop()], done: false }
    this.bj.set(user.slug, g)
    const pb = isBlackjack(g.player), db = isBlackjack(g.dealer)
    if (pb || db) return this.#finish(user, g, pb && db ? 'push' : pb ? 'blackjack' : 'lose')
    return { ok: true, ...this.#view(g, false) }
  }
  blackjackAct(user, act) {
    const g = this.bj.get(user.slug); if (!g) return { reason: 'no_round' }
    if (act === 'hit') { g.player.push(g.shoe.pop()); const t = handValue(g.player).total; return t > 21 ? this.#finish(user, g, 'lose') : t === 21 ? this.#settle(user, g) : { ok: true, ...this.#view(g, false) } }
    if (act === 'stand') return this.#settle(user, g)
    if (act === 'double') {
      if (!(g.player.length === 2 && BJ.DOUBLE_ON.includes(handValue(g.player).total))) return { reason: 'cant_double' }
      if (user.coins < g.bet) return { reason: 'no_coins' }
      this.accounts.adjust(user, -g.bet); g.bet *= 2; g.player.push(g.shoe.pop())
      return handValue(g.player).total > 21 ? this.#finish(user, g, 'lose') : this.#settle(user, g)
    }
    return { reason: 'bad_request' }
  }
  /** Si el jugador se marcha a media mano, la mano se resuelve (se planta): no se puede huir para no perder. */
  abandon(user) { const g = this.bj.get(user.slug); if (g) this.#settle(user, g) }

  // ── Apuestas a combates ──
  newMatch(user) {
    const now = Date.now(); for (const [k, m] of this.matches) if (now - m.t0 > FIGHT.MATCH_TTL_MS) this.matches.delete(k)
    const pool = ALL_CARDS.filter((c) => c.kind === 'creature' && !c.alt && c.base === c.id)
    const styles = Object.keys(FIGHT.STYLES)
    // Emparejamiento EQUILIBRADO: se descartan duelos con favorito aplastante (p fuera de [BALANCE, 1-BALANCE]) para que la cuota mínima nunca dé ventaja al jugador.
    let A, B, p
    for (let tries = 0; tries < FIGHT.MATCH_TRIES; tries++) {
      const a = pick(pool); let b; do { b = pick(pool) } while (b.id === a.id)
      A = { ...a, style: pick(styles) }; B = { ...b, style: pick(styles) }; p = winProbability(A, B, rngCrypto)
      if (p >= FIGHT.BALANCE && p <= 1 - FIGHT.BALANCE) break
    }
    const id = randomBytes(8).toString('hex')
    this.matches.set(id, { slug: user.slug, A, B, pA: p, t0: now })
    return { matchId: id, a: { ...publicCard(A), style: A.style, odds: oddsFor(p) }, b: { ...publicCard(B), style: B.style, odds: oddsFor(1 - p) } }
  }
  /** Coloca la apuesta (side 'a'|'b'); el combate se simula AHORA y se devuelve entero para que el cliente lo reproduzca. */
  betMatch(user, id, side, amount) {
    const m = this.matches.get(String(id))
    if (!m || m.slug !== user.slug) return { reason: 'no_match' }
    if (side !== 'a' && side !== 'b') return { reason: 'bad_request' }
    if (!Number.isInteger(amount) || amount < BET.MIN || amount > BET.MAX) return { reason: 'bad_bet' }
    if (user.coins < amount) return { reason: 'no_coins' }
    this.matches.delete(String(id))
    this.accounts.adjust(user, -amount)
    const r = simulateDuel(m.A, m.B, rngCrypto), won = r.winner === side
    const odds = oddsFor(side === 'a' ? m.pA : 1 - m.pA), payout = won ? Math.floor(amount * odds) : 0
    if (payout) this.accounts.adjust(user, payout)
    this.#log(user, 'fight', amount, payout)
    return { winner: r.winner, events: r.events, won, odds, bet: amount, payout, net: payout - amount }
  }
}
