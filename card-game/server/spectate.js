// ─────────────────────────────────────────────────────────────────────────────
// ESPECTADOR de torneos (solo administradores). Los jugadores publican el estado de SU partida (`tour_snap`); aquí se guarda
// EN MEMORIA la última copia en el marco canónico (p1 = lado «a» del cuadro) y se reenvía filtrada según la perspectiva elegida.
// Nunca se envía la mano/mazo del jugador que no se está mirando. Nueva vista (p. ej. «ambos») = una entrada en PERSPECTIVES.
// ─────────────────────────────────────────────────────────────────────────────
import { mirror, redactFor } from '../src/engine/view.js'

export const PERSPECTIVES = {
  a: (state) => redactFor(state, 'p1'),
  b: (state) => mirror(redactFor(state, 'p2')),
}

const remoteUrl = /^\s*(https?:|\/\/)/i
/** Los estados llegan de un cliente: se exige la forma mínima, se quita lo innecesario y no se admiten imágenes remotas. */
function clean(state) {
  const card = (c) => (c && typeof c === 'object' ? { ...c, image: typeof c.image === 'string' && !remoteUrl.test(c.image) ? c.image : null } : null)
  const player = (p) => {
    if (!p || ![p.team, p.items, p.deck, p.discard].every((l) => Array.isArray(l) && l.length <= 80)) throw new Error('bad_state')
    return { ...p, team: p.team.map(card).filter(Boolean), items: p.items.map(card).filter(Boolean), deck: p.deck.map(card).filter(Boolean), discard: p.discard.map(card).filter(Boolean) }
  }
  const { log, banner, lastHit, revive, ...rest } = state // (el registro podría revelar cartas ocultas)
  return { ...rest, flags: state.flags || { p1: {}, p2: {} }, players: { p1: player(state.players?.p1), p2: player(state.players?.p2) } }
}

export class Spectate {
  constructor(tournaments, accounts, store, send) {
    this.t = tournaments; this.accounts = accounts; this.store = store; this.send = send
    this.snaps = new Map(); this.watchers = new Map() // ws → { tid, round, idx, perspective }
  }
  #key(tid, m) { return `${tid}:${m.round}:${m.idx}` }
  /** Un participante publica el estado de su partida en curso (p1 = él). */
  publish(user, tid, state) {
    const found = this.t.playingMatchOf(user.slug, tid); if (!found) return false
    const { m, side, vsBot } = found
    if (!vsBot && side !== 'a') return false // humano vs humano: solo publica el anfitrión (lado a)
    try { const c = clean(state); this.snaps.set(this.#key(tid, m), { startedAt: m.startedAt, state: side === 'a' ? c : mirror(c) }) } catch { return false }
    for (const [ws, w] of this.watchers) if (w.tid === tid && w.round === m.round && w.idx === m.idx) this.#push(ws, w)
    if (this.snaps.size > 64) this.snaps.delete(this.snaps.keys().next().value)
    return true
  }
  /** → { ok, view } | { ok:false, reason } */
  watch(ws, user, { tid, round, idx, perspective = 'a' }) {
    const w = { tid: String(tid), round: Number(round), idx: Number(idx), perspective: Object.hasOwn(PERSPECTIVES, perspective) ? perspective : 'a' }
    const why = this.#denied(user, w.tid); if (why) return { ok: false, reason: why }
    const view = this.#view(w); if (!view) return { ok: false, reason: 'not_found' }
    this.watchers.set(ws, w)
    return { ok: true, view }
  }
  unwatch(ws) { this.watchers.delete(ws) }
  /** Se llama cuando cambia un torneo: actualiza a quien lo esté mirando (p. ej. partida terminada). */
  refresh(tid) { for (const [ws, w] of this.watchers) if (w.tid === tid) this.#push(ws, w) }
  #denied(user, tid) {
    if (!user || !this.accounts.isAdmin(user)) return 'not_admin'
    return this.t.isAlive(user.slug, tid) ? 'playing_in_it' : null // quien aún compite no puede mirar manos ajenas
  }
  #view(w) {
    const t = this.t.map.get(w.tid), m = t?.matches.find((x) => x.round === w.round && x.idx === w.idx)
    if (!m || m.a == null || m.b == null) return null
    const snap = this.snaps.get(this.#key(w.tid, m))
    const fresh = snap && (m.winner != null || snap.startedAt === m.startedAt)
    const names = [t.players[m.a].name, t.players[m.b].name]
    return { ...w, status: m.status, names, winner: m.winner == null ? null : m.winner === m.a ? 'a' : 'b', state: fresh ? PERSPECTIVES[w.perspective](snap.state) : null }
  }
  #push(ws, w) {
    if (this.#denied(this.store.user(ws.slug), w.tid)) return this.unwatch(ws)
    const view = this.#view(w); if (view) this.send(ws, { t: 'spectate', view })
  }
}
