// ─────────────────────────────────────────────────────────────────────────────
// TORNEOS (servidor = autoridad). Cuadros eliminatorios por fases, TODO persistido en SQLite (tablas tournaments / tournament_players / tournament_matches).
//   · casual  → sala pública de 8; arranca sola al llenarse.        · admin → lo crea un admin; «Empezar» aleatoriza y rellena con bots hasta la potencia de 2.
//   · private → sala con código de 4 caracteres; la arranca su creador (bots opcionales).
// Partidas: humano vs humano → sala online normal (la crea el relé con `hooks.startRoom`); humano vs bot → el cliente juega contra la IA y lo informa (`reportBot`);
// bot vs bot → se simulan aquí. Plazos: cada jugador tiene READY_MS para pulsar «Jugar»; quien no aparece pierde. Una partida que dura más de MATCH_MAX_MS se decide al azar.
// El módulo no sabe nada de WebSockets: recibe `hooks` ({ emit(slug, msg), pushProfile(slug), startRoom(t, m, aSlug, bSlug, decks) → boolean, abortRoom(t, m) }).
// ─────────────────────────────────────────────────────────────────────────────
import { randomBytes, randomInt } from 'node:crypto'
import { ALL_CARDS } from '../src/data/cardRows.js'
import { randomDeckFromAlbum, validateDeckForAlbum, MIN_CHARS } from '../src/data/deckRules.js'
import { simulateDuel } from '../src/data/duel.js'
import { FIGHT } from '../src/data/casino.js'
import { displayName } from '../src/data/account.js'
import { TOURNAMENT as T, isPow2, bracketSize, roundsFor, roundName, shuffle, BOT_NAMES } from '../src/data/tournament.js'
import { PVE_MIN_SECS, AI_REWARD } from './config.js'

const FULL_ALBUM = Object.fromEntries(ALL_CARDS.map((c) => [c.id, 3])) // los bots llevan un mazo aleatorio de TODO el catálogo
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const cleanName = (s, fb) => { const n = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, T.NAME_MAX); return n || fb }

export class Tournaments {
  constructor(store, accounts, hooks = {}, { now = Date.now, rng = Math.random } = {}) {
    this.store = store; this.accounts = accounts; this.now = now; this.rng = rng
    this.hooks = { emit() {}, pushProfile() {}, startRoom: () => false, abortRoom() {}, ...hooks }
    this.map = new Map()
    for (const t of store.loadTournaments(['open', 'running', 'done'])) {
      for (const m of t.matches) if (m.status === 'playing') { m.status = 'ready'; m.readyA = this.#bot(t, m.a); m.readyB = this.#bot(t, m.b); m.deadline = this.now() + T.READY_MS } // las salas en curso se pierden al reiniciar: se vuelve a pedir «Jugar»
      this.map.set(t.id, t)
    }
    const done = [...this.map.values()].filter((t) => t.status === 'done').sort((a, b) => b.finished - a.finished)
    for (const t of done.slice(T.KEEP_DONE)) this.map.delete(t.id)
    this.timer = null
  }
  /** Revisión periódica de plazos (el relé la arranca; en pruebas se llama a mano con `tick()`). */
  startTimer() { if (!this.timer) { this.timer = setInterval(() => this.tick(), T.TICK_MS); this.timer.unref?.() } return this }
  stopTimer() { clearInterval(this.timer); this.timer = null }

  // ───────────── utilidades ─────────────
  #bot(t, pid) { return pid != null && !!t.players[pid]?.bot }
  #save(t) { this.store.saveTournament(t) }
  #nameOf(slug) { return this.store.user(slug)?.display || displayName(slug) } // nombre tal cual lo escribió el jugador
  #code() { for (;;) { const c = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); if (![...this.map.values()].some((t) => t.code === c && t.status !== 'done')) return c } }
  #id() { return randomBytes(6).toString('hex') }
  #humans(t) { return t.players.filter((p) => !p.bot) }
  #pidOf(t, slug) { return t.players.find((p) => p.slug === slug)?.pid ?? null }
  #matchOf(t, m) { return t.matches.find((x) => x.round === m.round && x.idx === m.idx) }
  #current(t, pid) { return t.matches.find((m) => (m.a === pid || m.b === pid) && m.winner == null && m.a != null && m.b != null && ['ready', 'playing'].includes(m.status)) || null }
  /** Torneo vivo en el que está esta cuenta (abierto, o en marcha y sin haber sido eliminada). */
  activeOf(slug) {
    for (const t of this.map.values()) {
      if (t.status === 'done') continue
      const pid = this.#pidOf(t, slug); if (pid == null) continue
      if (t.status === 'open') return t
      if (!this.#eliminated(t, pid)) return t
    }
    return null
  }
  #eliminated(t, pid) { return t.matches.some((m) => m.winner != null && (m.a === pid || m.b === pid) && m.winner !== pid) }
  #notify(t) { this.hooks.changed?.(t.id); for (const p of this.#humans(t)) this.hooks.emit(p.slug, { t: 'tournament', tournament: this.view(t, p.slug) }) }

  /** Mazo de una cuenta: el guardado en la base de datos si está activado y es válido para su álbum; si no, uno aleatorio de su álbum. */
  deckFor(user) {
    const saved = user.state?.deck
    if (saved?.enabled && saved.counts && validateDeckForAlbum(saved.counts, user.album).ok) return saved.counts
    return randomDeckFromAlbum(user.album, this.rng)
  }
  #botDeck() { return randomDeckFromAlbum(FULL_ALBUM, this.rng) }

  // ───────────── crear / entrar / salir ─────────────
  /** → { ok, tournament } | { ok:false, reason: 'not_admin'|'busy'|'bad_size'|… } */
  create(user, { kind, name, size, fillBots, prize, finalistPrize, organizer } = {}) {
    if (!['admin', 'private'].includes(kind)) return { ok: false, reason: 'bad_kind' }
    if (kind === 'admin' && !this.accounts.isAdmin(user)) return { ok: false, reason: 'not_admin' }
    // PREMIO EXTRA: exclusivo de admins (regla autoritativa; el cliente solo oculta el campo).
    const isAdmin = this.accounts.isAdmin(user), asked = [prize, finalistPrize].filter((v) => v != null)
    if (!isAdmin && asked.length) return { ok: false, reason: 'prize_not_admin' }
    if (asked.some((v) => !Number.isInteger(v) || v < 0 || v > T.PRIZE_MAX)) return { ok: false, reason: 'bad_prize' }
    const reward = isAdmin ? { winner: prize ?? T.PRIZE.WINNER, finalist: finalistPrize ?? (prize == null ? T.PRIZE.FINALIST : 0) } : { winner: 0, finalist: 0 }
    const plays = !(kind === 'admin' && organizer === true) // organizador: no juega (para proyectar)
    if (plays && this.activeOf(user.slug)) return { ok: false, reason: 'busy' }
    let maxPlayers = T.MAX_SIZE
    if (kind === 'private') { maxPlayers = Math.floor(Number(size)); if (!T.PRIVATE_SIZES.includes(maxPlayers)) return { ok: false, reason: 'bad_size' } }
    const t = { id: this.#id(), kind, name: cleanName(name, kind === 'admin' ? 'Torneo oficial' : `Torneo de ${user.display || displayName(user.slug)}`), code: kind === 'private' ? this.#code() : null, owner: user.slug, status: 'open',
      maxPlayers, fillBots: kind === 'admin' ? true : fillBots !== false, size: 0, round: 0, created: this.now(), started: null, finished: null, champion: null, players: [], matches: [], prize: reward, matchCoins: true }
    if (plays) t.players.push({ pid: 0, slug: user.slug, bot: false, name: user.display || displayName(user.slug), pos: null })
    this.map.set(t.id, t); this.#save(t); this.#notify(t)
    return { ok: true, tournament: this.view(t, user.slug) }
  }

  /** Casual: entra en la primera sala casual con hueco (o crea una nueva). */
  joinCasual(user) {
    if (this.activeOf(user.slug)) return { ok: false, reason: 'busy' }
    let t = [...this.map.values()].find((x) => x.kind === 'casual' && x.status === 'open' && x.players.length < T.CASUAL_SIZE)
    if (!t) { t = { id: this.#id(), kind: 'casual', name: 'Torneo casual', code: null, owner: null, status: 'open', maxPlayers: T.CASUAL_SIZE, fillBots: false, size: 0, round: 0, created: this.now(), started: null, finished: null, champion: null, players: [], matches: [], prize: { winner: 0, finalist: 0 }, matchCoins: true }; this.map.set(t.id, t) }
    return this.#add(t, user)
  }
  /** Entra por id (torneos públicos) o por código (privados). */
  join(user, { id, code } = {}) {
    if (this.activeOf(user.slug)) return { ok: false, reason: 'busy' }
    const c = code ? String(code).toUpperCase() : null
    const t = c ? [...this.map.values()].find((x) => x.code === c && x.status !== 'done') : this.map.get(String(id))
    if (!t) return { ok: false, reason: c ? 'bad_code' : 'not_found' }
    if (!c && t.kind === 'private') return { ok: false, reason: 'not_found' }
    return this.#add(t, user)
  }
  #add(t, user) {
    if (t.status !== 'open') return { ok: false, reason: 'already_started' }
    if (this.#pidOf(t, user.slug) != null) return { ok: false, reason: 'already_in' }
    if (t.players.length >= t.maxPlayers) return { ok: false, reason: 'full' }
    t.players.push({ pid: t.players.length, slug: user.slug, bot: false, name: user.display || displayName(user.slug), pos: null })
    if (t.kind === 'casual' && t.players.length >= T.CASUAL_SIZE) { this.#begin(t) } else { this.#save(t); this.#notify(t) }
    return { ok: true, tournament: this.view(t, user.slug) }
  }
  /** Sale de un torneo aún abierto. Si se va el creador (admin/privado) la sala se cierra.
   *  Si el torneo ya está TERMINADO, no hay nada que «dejar» en el servidor: solo se marca, para ESTA cuenta, como cerrado
   *  de forma definitiva (t.acked), para que `lobby()` deje de devolverlo como «mi torneo» — impide volver a entrar en él
   *  (incluso tras recargar la página, donde se perdería cualquier marca puramente local del cliente). */
  leave(user, id) {
    const t = this.map.get(String(id)); if (!t) return { ok: false, reason: 'not_found' }
    const pid = this.#pidOf(t, user.slug); if (pid == null) return { ok: false, reason: 'not_in' }
    if (t.status === 'done') { (t.acked || (t.acked = new Set())).add(user.slug); return { ok: true } }
    if (t.status !== 'open') return { ok: false, reason: 'already_started' }
    if (t.owner === user.slug) return this.cancel(user, id)
    t.players = t.players.filter((p) => p.pid !== pid).map((p, i) => ({ ...p, pid: i }))
    if (t.kind === 'casual' && !t.players.length) { this.map.delete(t.id); this.store.deleteTournament(t.id) } else { this.#save(t); this.#notify(t) }
    return { ok: true }
  }
  cancel(user, id) {
    const t = this.map.get(String(id)); if (!t) return { ok: false, reason: 'not_found' }
    if (t.owner !== user.slug && !this.accounts.isAdmin(user)) return { ok: false, reason: 'not_owner' }
    if (t.status === 'done') return { ok: false, reason: 'already_done' }
    const humans = this.#humans(t); t.status = 'cancelled'
    for (const m of t.matches) if (m.status === 'playing') this.hooks.abortRoom(t, m)
    this.map.delete(t.id); this.store.deleteTournament(t.id)
    for (const p of humans) this.hooks.emit(p.slug, { t: 'tournament', tournament: null, closed: t.id })
    return { ok: true }
  }

  /** Empieza el cuadro (admin / privado). → { ok } | { ok:false, reason: 'not_owner'|'already_started'|'need_pow2'|'few_players' } */
  start(user, id) {
    const t = this.map.get(String(id)); if (!t) return { ok: false, reason: 'not_found' }
    if (t.kind === 'casual') return { ok: false, reason: 'not_owner' }
    if (t.owner !== user.slug) return { ok: false, reason: 'not_owner' }
    if (t.status !== 'open') return { ok: false, reason: 'already_started' }
    const n = t.players.length
    if (!t.fillBots && !isPow2(n)) return { ok: false, reason: 'need_pow2' }
    if (n < (t.fillBots ? 1 : 2)) return { ok: false, reason: 'few_players' }
    this.#begin(t); return { ok: true }
  }

  // ───────────── cuadro ─────────────
  /** Cierra la inscripción: tamaño del cuadro, bots hasta la potencia de 2, posiciones al azar y primera fase. */
  #begin(t) {
    const n = t.players.length
    t.size = t.fillBots ? bracketSize(n) : n // sin bots el cuadro es exactamente el nº de jugadores (casual: 8; privado sin bots: potencia de 2)
    const names = shuffle(BOT_NAMES, this.rng)
    for (let i = n; i < t.size; i++) t.players.push({ pid: i, slug: null, bot: true, name: names[(i - n) % names.length], pos: null })
    shuffle(t.players.map((p) => p.pid), this.rng).forEach((pid, pos) => { t.players[pid].pos = pos }) // posiciones aleatorias
    const byPos = [...t.players].sort((a, b) => a.pos - b.pos)
    t.matches = []
    for (let r = 0; r < roundsFor(t.size); r++) for (let i = 0; i < t.size / 2 ** (r + 1); i++) t.matches.push({ round: r, idx: i, a: null, b: null, winner: null, status: 'pending', readyA: false, readyB: false, deadline: null, startedAt: null })
    for (let i = 0; i < t.size / 2; i++) { const m = t.matches[i]; m.a = byPos[2 * i].pid; m.b = byPos[2 * i + 1].pid }
    t.status = 'running'; t.started = this.now(); t.round = 0
    for (let i = 0; i < t.size / 2; i++) this.#activate(t, t.matches[i])
    this.#save(t); this.#notify(t)
  }

  /** Una partida con sus dos jugadores ya conocidos pasa a «ready» (o se simula si son dos bots). */
  #activate(t, m) {
    if (m.a == null || m.b == null || m.status !== 'pending') return
    if (this.#bot(t, m.a) && this.#bot(t, m.b)) return this.#finish(t, m, this.#simulateDecks(this.#botDeck(), this.#botDeck()), false)
    m.status = 'ready'; m.readyA = this.#bot(t, m.a); m.readyB = this.#bot(t, m.b); m.deadline = this.now() + T.READY_MS
  }
  /** Bot vs bot: hasta 5 duelos entre criaturas de sus mazos (simulador del casino); gana quien gane más. → 'a' | 'b' */
  #simulateDecks(dA, dB) {
    const pickTeam = (d) => shuffle(Object.entries(d).filter(([id]) => ALL_CARDS.find((c) => c.id === id)?.kind === 'creature').flatMap(([id, n]) => Array(n).fill(ALL_CARDS.find((c) => c.id === id))), this.rng).slice(0, 5)
    const styles = Object.keys(FIGHT.STYLES), A = pickTeam(dA), B = pickTeam(dB); let a = 0, b = 0
    for (let i = 0; i < Math.min(A.length, B.length); i++) simulateDuel({ ...A[i], style: styles[Math.floor(this.rng() * styles.length)] }, { ...B[i], style: styles[Math.floor(this.rng() * styles.length)] }, this.rng, { log: false }).winner === 'a' ? a++ : b++
    return a === b ? (this.rng() < 0.5 ? 'a' : 'b') : a > b ? 'a' : 'b'
  }

  /** Fija el ganador (`side` 'a'|'b' o pid), lo adelanta a la siguiente ronda y activa lo que quede listo. */
  #finish(t, m, side, persist = true) {
    if (m.winner != null) return
    const winner = side === 'a' ? m.a : side === 'b' ? m.b : side
    if (winner !== m.a && winner !== m.b) return
    m.winner = winner; m.status = 'done'; m.deadline = null
    const last = roundsFor(t.size) - 1
    if (m.round === last) {
      t.champion = winner; t.status = 'done'; t.finished = this.now(); t.round = last
      const loser = m.a === winner ? m.b : m.a
      for (const [pid, prize] of [[winner, this.prizeOf(t).winner], [loser, this.prizeOf(t).finalist]]) { const p = t.players[pid]; if (p && !p.bot && prize > 0) { const u = this.store.user(p.slug); if (u) { this.accounts.addCoins(u, prize); this.hooks.pushProfile(p.slug) } } }
    } else {
      const next = t.matches.find((x) => x.round === m.round + 1 && x.idx === m.idx >> 1)
      next[m.idx % 2 ? 'b' : 'a'] = winner
      this.#activate(t, next)
    }
    t.round = Math.min(last, t.matches.filter((x) => x.winner == null).reduce((r, x) => Math.min(r, x.round), last))
    if (persist) { this.#save(t); this.#notify(t) }
    if (t.status === 'done') this.#prune()
  }
  /** Torneos anteriores a esta versión (prize = null) conservan sus reglas: premio fijo y sin monedas por partida. */
  prizeOf(t) { return t.prize ?? { winner: T.PRIZE.WINNER, finalist: T.PRIZE.FINALIST } }
  /** ¿Sigue esta cuenta compitiendo en el torneo? */
  isAlive(slug, tid) { const t = this.map.get(String(tid)), pid = t ? this.#pidOf(t, slug) : null; return pid != null && t.status !== 'done' && !this.#eliminated(t, pid) }
  playingMatchOf(slug, tid) {
    const t = this.map.get(String(tid)); if (!t || t.status !== 'running') return null
    const pid = this.#pidOf(t, slug), m = pid == null ? null : this.#current(t, pid)
    if (!m || m.status !== 'playing') return null
    return { t, m, side: m.a === pid ? 'a' : 'b', vsBot: this.#bot(t, m.a === pid ? m.b : m.a) }
  }
  #prune() {
    const done = [...this.map.values()].filter((t) => t.status === 'done').sort((a, b) => b.finished - a.finished)
    for (const t of done.slice(T.KEEP_DONE)) this.map.delete(t.id)
  }

  // ───────────── jugar ─────────────
  /**
   * El jugador pulsa «Jugar». → { ok, mode:'bot', decks:{p1,p2}, aiLevel, rivalName, round } (juega contra la IA y lo informa con reportBot)
   *                          | { ok, mode:'wait' } (el rival humano aún no ha pulsado; cuando lo haga, el relé abre la sala y manda `ready` a ambos)
   *                          | { ok:false, reason }
   */
  ready(user, tid) {
    const t = this.map.get(String(tid)); if (!t || t.status !== 'running') return { ok: false, reason: 'not_found' }
    const pid = this.#pidOf(t, user.slug); if (pid == null) return { ok: false, reason: 'not_in' }
    const m = this.#current(t, pid); if (!m) return { ok: false, reason: this.#eliminated(t, pid) ? 'eliminated' : 'no_match' }
    const mine = m.a === pid ? 'a' : 'b', foePid = mine === 'a' ? m.b : m.a, foe = t.players[foePid]
    const myDeck = this.deckFor(user); if (!myDeck) return { ok: false, reason: 'few_cards' }
    if (foe.bot) { // humano vs bot: se reinicia si ya estaba «playing» (p. ej. recargó la página)
      m.status = 'playing'; m.startedAt = this.now(); m.deadline = this.now() + T.MATCH_MAX_MS; m[mine === 'a' ? 'readyA' : 'readyB'] = true
      this.#save(t); this.#notify(t)
      return { ok: true, mode: 'bot', decks: { p1: myDeck, p2: this.#botDeck() }, aiLevel: Math.min(4, T.BOT_BASE_TIER + m.round), rivalName: foe.name, round: roundName(m.round, t.size), tid: t.id }
    }
    if (m.status !== 'ready') return { ok: false, reason: 'no_match' }
    m[mine === 'a' ? 'readyA' : 'readyB'] = true
    if (m.readyA && m.readyB) {
      const ua = this.store.user(t.players[m.a].slug), ub = this.store.user(t.players[m.b].slug)
      const da = this.deckFor(ua), db = this.deckFor(ub)
      if (da && db && this.hooks.startRoom(t, m, ua.slug, ub.slug, { host: da, guest: db })) { m.status = 'playing'; m.startedAt = this.now(); m.deadline = this.now() + T.MATCH_MAX_MS }
      else { m[mine === 'a' ? 'readyB' : 'readyA'] = false } // el otro ya no está conectado: sigue esperando (le corre el plazo)
    }
    this.#save(t); this.#notify(t)
    return { ok: true, mode: 'wait' }
  }
  /** El cliente informa del resultado de SU partida contra un bot. → { ok } | { ok:false, reason } */
  reportBot(user, tid, won) {
    const t = this.map.get(String(tid)); if (!t || t.status !== 'running') return { ok: false, reason: 'not_found' }
    const pid = this.#pidOf(t, user.slug); if (pid == null) return { ok: false, reason: 'not_in' }
    const m = this.#current(t, pid); if (!m || m.status !== 'playing') return { ok: false, reason: 'no_match' }
    const foePid = m.a === pid ? m.b : m.a; if (!t.players[foePid].bot) return { ok: false, reason: 'not_bot_match' }
    if ((this.now() - m.startedAt) / 1000 < PVE_MIN_SECS) return { ok: false, reason: 'too_fast' }
    // monedas normales por ganar un combate contra la IA (la dificultad la calcula el servidor)
    const coins = won && t.matchCoins ? this.accounts.addCoins(this.store.user(user.slug), AI_REWARD[Math.min(4, T.BOT_BASE_TIER + m.round)]) : 0
    if (coins) this.hooks.pushProfile(user.slug)
    this.#finish(t, m, won ? pid : foePid); return { ok: true, coins }
  }
  /** Resultado de una sala humano–humano (lo llama el relé al cerrar la partida). `winnerSlug` null = informes en conflicto → al azar. */
  reportRoom(tid, round, idx, winnerSlug) {
    const t = this.map.get(String(tid)); if (!t) return
    const m = t.matches.find((x) => x.round === round && x.idx === idx); if (!m || m.winner != null) return
    const pid = winnerSlug ? this.#pidOf(t, winnerSlug) : null
    this.#finish(t, m, pid != null && (pid === m.a || pid === m.b) ? pid : this.rng() < 0.5 ? m.a : m.b)
  }

  /** Revisa plazos: «Jugar» no pulsado a tiempo → pierde por incomparecencia; partida eterna → al azar. */
  tick() {
    const now = this.now()
    for (const t of [...this.map.values()]) {
      if (t.status !== 'running') continue
      for (const m of t.matches) {
        if (m.winner != null || m.deadline == null || m.deadline > now) continue
        if (m.status === 'ready') {
          if (m.readyA === m.readyB) this.#finish(t, m, this.rng() < 0.5 ? 'a' : 'b') // nadie apareció (o ambos listos pero sin sala): al azar
          else this.#finish(t, m, m.readyA ? 'a' : 'b')
        } else if (m.status === 'playing') {
          const bots = [m.a, m.b].filter((p) => this.#bot(t, p))
          if (bots.length) this.#finish(t, m, bots[0]) // el humano no informó: gana el bot
          else { this.hooks.abortRoom(t, m); this.#finish(t, m, this.rng() < 0.5 ? 'a' : 'b') }
        }
      }
    }
  }

  // ───────────── vistas (lo que ve el cliente) ─────────────
  view(t, slug) {
    const me = slug ? this.#pidOf(t, slug) : null, rounds = t.size ? roundsFor(t.size) : 0
    const cur = me != null && t.status === 'running' ? this.#current(t, me) : null
    const foe = cur ? t.players[cur.a === me ? cur.b : cur.a] : null
    const isOwner = t.owner === slug
    return { prize: this.prizeOf(t), id: t.id, kind: t.kind, name: t.name, code: t.kind === 'private' && (me != null || isOwner) ? t.code : null, status: t.status, size: t.size, maxPlayers: t.maxPlayers, fillBots: t.fillBots, round: t.round, rounds,
      roundName: t.size ? roundName(t.round, t.size) : null, ownerName: t.owner ? this.#nameOf(t.owner) : null, isOwner, count: t.players.length, champion: t.champion, created: t.created, finished: t.finished,
      players: t.players.map((p) => ({ pid: p.pid, name: p.name, bot: p.bot, pos: p.pos, you: p.pid === me })),
      matches: t.matches.map((m) => ({ round: m.round, idx: m.idx, a: m.a, b: m.b, winner: m.winner, status: m.status, readyA: m.readyA, readyB: m.readyB })),
      mine: me == null ? null : { pid: me, eliminated: t.status === 'running' || t.status === 'done' ? this.#eliminated(t, me) : false,
        match: cur ? { round: cur.round, idx: cur.idx, roundName: roundName(cur.round, t.size), status: cur.status, readyMe: cur.a === me ? cur.readyA : cur.readyB, deadline: cur.deadline, foe: { pid: foe.pid, name: foe.name, bot: foe.bot } } : null },
      canStart: isOwner && t.status === 'open' && t.kind !== 'casual' && (t.fillBots ? t.players.length >= 1 : isPow2(t.players.length)) }
  }
  summary(t) { return { id: t.id, kind: t.kind, name: t.name, status: t.status, count: t.players.length, maxPlayers: t.maxPlayers, size: t.size, ownerName: t.owner ? this.#nameOf(t.owner) : null, created: t.created } }
  /** Lobby: torneos públicos (casual y de admin) abiertos o en marcha + el torneo en el que estás. */
  lobby(slug) {
    const pub = [...this.map.values()].filter((t) => t.kind !== 'private' && ['open', 'running'].includes(t.status)).sort((a, b) => (a.status === b.status ? b.created - a.created : a.status === 'open' ? -1 : 1))
    const mine = slug ? [...this.map.values()].filter((t) => this.#pidOf(t, slug) != null && !(t.status === 'done' && t.acked?.has(slug))).sort((a, b) => ((b.finished || b.created) - (a.finished || a.created)))[0] : null
    return { list: pub.slice(0, 30).map((t) => this.summary(t)), mine: mine ? this.view(mine, slug) : null }
  }
  get(id, slug) { const t = this.map.get(String(id)), u = slug && this.store.user(slug); return t && (t.kind !== 'private' || this.#pidOf(t, slug) != null || (u && this.accounts.isAdmin(u))) ? this.view(t, slug) : null }
}
