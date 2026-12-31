// Servidor de juego (WebSocket). Responsabilidades:
//   · CUENTAS: registro (solo el nombre → token de 4 emojis), login por token, álbum, monedas, sobres.
//   · SALAS online: empareja a dos jugadores identificados (por código o partida rápida), VALIDA el mazo de cada uno contra su álbum y reparte ambos mazos.
//     NO ejecuta las reglas: los clientes corren el mismo motor determinista y solo se mandan INSTRUCCIONES (`relay`). El recurso gráfico lo carga cada cliente.
//   · RECOMPENSAS: online → el servidor mide la duración y cruza los informes de ambos clientes (`finish`); PvE → sesiones `fight_start`/`fight_end`.
// Protocolo (todo JSON). Peticiones con `id` → respuesta {t:'res', id, ok, ...}. Eventos del servidor: joined, queued, ready, peer_left, relay, match_result, profile, error.
import { WebSocketServer } from 'ws'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Store } from './store.js'
import { Accounts } from './accounts.js'
import { Casino } from './casino.js'
import { Tournaments } from './tournaments.js'
import { Spectate } from './spectate.js'
import { randomDeckFromAlbum, validateDeckForAlbum, MIN_CHARS } from '../src/data/deckRules.js'
import * as C from './config.js'

export const CODE_RE = /^[A-Z0-9]{4}$/
const defaultFile = () => process.env.DATA_FILE || fileURLToPath(new URL('../' + C.DB_FILE_DEFAULT, import.meta.url)) // (perezoso: solo si no se pasa un almacén)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function attachRelay(httpServer, { path = '/ws', store = null, limits = C.LIMITS, idle = {} } = {}) {
  store ||= new Store(defaultFile())
  const idleCfg = { ...C.PVP_IDLE, ...idle }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 }) // tope de mensaje: el servidor queda expuesto a Internet
  const accounts = new Accounts(store), casino = new Casino(accounts, store)
  let spectate = null
  let tournaments = null // (se crea más abajo: necesita `send`, `rooms` y `begin`)
  const rooms = new Map()      // código → room
  const matchOf = new Map()    // slug → room de su partida EN CURSO (o recién resuelta): permite volver a entrar tras suspender la pantalla o recargar
  const queue = []             // partida rápida: sockets esperando rival
  const online = new Map()     // slug → Set<ws>
  const fights = new Map()     // sid → sesión PvE
  const hits = { login: new Map(), register: new Map() } // ip → [timestamps]
  const send = (ws, msg) => ws && ws.readyState === 1 && ws.send(JSON.stringify(msg))
  const unqueue = (ws) => { const i = queue.indexOf(ws); if (i >= 0) queue.splice(i, 1) }
  const freshCode = () => { for (;;) { const c = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * 32)]).join(''); if (!rooms.has(c)) return c } }
  const userOf = (ws) => (ws.slug ? store.user(ws.slug) : null)
  const pushProfile = (slug) => { const u = store.user(slug); for (const w of online.get(slug) || []) send(w, { t: 'profile', profile: accounts.profile(u) }) }

  /** Limitador sencillo por IP: ¿puede hacer otro intento? `record` lo cuenta. */
  const limited = (kind, ip, max, windowMs, record) => {
    const now = Date.now(), arr = (hits[kind].get(ip) || []).filter((t) => now - t < windowMs)
    if (record) arr.push(now)
    hits[kind].set(ip, arr)
    return arr.length > max
  }

  const login = (ws, user) => {
    if (ws.slug !== user.slug) logout(ws); ws.slug = user.slug // (misma cuenta en el mismo socket: no se «sale» de su partida)
    if (!online.has(user.slug)) online.set(user.slug, new Set())
    online.get(user.slug).add(ws)
    rejoin(ws, user.slug)
  }
  const logout = (ws) => {
    spectate?.unwatch(ws)
    leave(ws)
    if (ws.slug) { const u = store.user(ws.slug); if (u && !(online.get(ws.slug)?.size > 1)) casino.abandon(u) } // mano de blackjack abierta: se resuelve
    if (ws.slug) { online.get(ws.slug)?.delete(ws); if (!online.get(ws.slug)?.size) online.delete(ws.slug); ws.slug = null }
  }

  // ───────────── Salas ─────────────
  const rival = (room, ws) => (room.host.ws === ws ? room.guest : room.host)
  const roleOf = (room, ws) => (room.host.ws === ws ? 'host' : 'guest')
  const begin = (room) => {
    room.state = 'playing'; room.startedAt = Date.now(); room.active = { host: room.startedAt, guest: room.startedAt }; room.warned = null; room.snap = null; room.results = {}; room.delivered = {}
    matchOf.set(room.host.slug, room); matchOf.set(room.guest.slug, room)
    const decks = { host: room.host.deck, guest: room.guest.deck }
    for (const [role, me, you] of [['host', room.host, room.guest], ['guest', room.guest, room.host]]) {
      send(me.ws, { t: 'joined', role, code: room.code })
      send(me.ws, { t: 'ready', role, decks, rival: { name: accounts.profile(store.user(you.slug)).name, slug: you.slug } })
    }
  }
  /** Valida el mazo contra el ÁLBUM de la cuenta. Sin mazo → aleatorio del álbum. → { deck } | { error, message } */
  const resolveDeck = (ws, raw) => {
    const user = userOf(ws)
    if (raw == null) { const d = randomDeckFromAlbum(user.album); return d ? { deck: d } : { error: 'few_cards', message: `Necesitas al menos ${MIN_CHARS} personajes distintos en tu álbum.` } }
    const v = validateDeckForAlbum(raw, user.album)
    return v.ok ? { deck: raw } : { error: 'bad_deck', message: v.error }
  }

  const settle = (room, winnerRole, why) => {
    if (room.state === 'done') return
    room.state = 'done'; clearTimeout(room.timer)
    const secs = (Date.now() - room.startedAt) / 1000
    const tour = room.tour, win = C.pvpWinReward(secs), valid = winnerRole && secs >= C.PVP_MIN_SECS
    for (const role of ['host', 'guest']) {
      const p = room[role], user = store.user(p.slug)
      let coins = 0
      if (winnerRole && (!tour || tour.matchCoins)) { const won = role === winnerRole; if (!tour) accounts.recordResult(user, won); if (valid) coins = accounts.addCoins(user, won ? win : C.loserReward(win)) } // (torneos anteriores a las reglas nuevas: sin monedas por partida)
      const msg = { t: 'match_result', won: winnerRole ? role === winnerRole : null, coins, minutes: C.minutesPlayed(secs), reason: !winnerRole ? 'disputed' : tour && !tour.matchCoins ? why : valid ? why : 'too_short', profile: accounts.profile(user) }
      room.results[role] = msg; room.delivered[role] = !!(p.ws && p.ws.readyState === 1) // si el jugador estaba fuera, el resultado se le entrega cuando vuelva
      send(p.ws, msg)
      pushProfile(p.slug)
    }
    if (room.warned) { room.warned = null; for (const p of [room.host, room.guest]) send(p.ws, { t: 'idle', who: null }) }
    const forget = setTimeout(() => { for (const p of [room.host, room.guest]) if (matchOf.get(p.slug) === room) matchOf.delete(p.slug) }, idleCfg.DONE_KEEP_MS ?? C.PVP_DONE_KEEP_MS); forget.unref?.()
    if (tour) tournaments.reportRoom(tour.tid, tour.round, tour.idx, winnerRole ? room[winnerRole].slug : null) // el ganador avanza en el cuadro
  }
  /** Cruza los informes de ambos clientes. `final` = ya no se espera más. */
  const evaluate = (room, final) => {
    if (room.state !== 'playing') return
    const { host: h, guest: g } = room.reports
    if (h !== undefined && g !== undefined) return settle(room, h !== g ? (h ? 'host' : 'guest') : null, 'report')
    const one = h !== undefined ? ['host', h] : g !== undefined ? ['guest', g] : null
    if (!final) return
    if (one) return settle(room, one[1] ? one[0] : one[0] === 'host' ? 'guest' : 'host', 'report')
    settle(room, null, 'disputed')
  }
  const armTimer = (room) => { if (!room.timer) { room.timer = setTimeout(() => { room.timer = null; evaluate(room, true) }, C.PVP_REPORT_WAIT_MS); room.timer.unref?.() } }

  /** El socket se cortó (pantalla apagada, navegador minimizado, recarga, red…) en plena partida: NO es una retirada. La sala sigue; el jugador puede volver (rejoin)
   *  y mientras no toque nada cuenta como inactivo (ver tickIdle). Fuera de una partida en curso (sala en espera, ya resuelta) se comporta como siempre: leave(). */
  function detach(ws) {
    const room = ws.room
    if (!room || room.state !== 'playing') return leave(ws)
    const me = roleOf(room, ws), other = rival(room, ws)
    ws.room = null; room.gone[me] = true
    if (other?.ws && other.ws.readyState === 1 && !room.gone[me === 'host' ? 'guest' : 'host']) send(other.ws, { t: 'peer_away' })
  }
  /** Devuelve al jugador `slug` a su partida en curso (la que dejó al cortarse la conexión) o le entrega el resultado si se resolvió mientras estaba fuera. */
  function rejoin(ws, slug) {
    const room = matchOf.get(slug); if (!room) return
    const role = room.host.slug === slug ? 'host' : 'guest', me = room[role], other = room[role === 'host' ? 'guest' : 'host']
    if (room.state === 'done') { const r = room.results?.[role]; if (r && !room.delivered?.[role]) { room.delivered[role] = true; send(ws, r) } return }
    if (room.state !== 'playing') return
    const old = me.ws; if (old && old !== ws) { old.room = null; if (old.readyState === 1) send(old, { t: 'replaced' }) } // otra pestaña/conexión zombi: la nueva manda
    me.ws = ws; ws.room = room; room.gone[role] = false; room.active[role] = Date.now()
    send(ws, { t: 'rejoined', role, code: room.code, decks: { host: room.host.deck, guest: room.guest.deck }, rival: { name: accounts.profile(store.user(other.slug)).name, slug: other.slug }, tour: room.tour ? { tid: room.tour.tid } : null, snap: room.snap })
    if (other?.ws && other.ws.readyState === 1) send(other.ws, { t: 'peer_back' })
  }
  /** Inactividad: cada segundo se mira cuánto lleva cada jugador sin tocar nada. Al entrar en la ventana de aviso los DOS reciben la cuenta atrás; al agotarse pierde el inactivo. */
  function tickIdle() {
    const now = Date.now()
    for (const room of new Set(matchOf.values())) {
      if (room.state !== 'playing') continue
      const idle = { host: now - room.active.host, guest: now - room.active.guest }
      const over = ['host', 'guest'].filter((r) => idle[r] >= idleCfg.MS)
      if (over.length) { settle(room, over.length === 2 ? null : over[0] === 'host' ? 'guest' : 'host', 'idle'); continue }
      const who = idle.host >= idle.guest ? 'host' : 'guest', left = idleCfg.MS - idle[who]
      if (left <= idleCfg.WARN_MS) { room.warned = who; for (const p of [room.host, room.guest]) send(p.ws, { t: 'idle', who, left }) }
      else if (room.warned) { room.warned = null; for (const p of [room.host, room.guest]) send(p.ws, { t: 'idle', who: null }) }
    }
  }
  const idleTimer = setInterval(tickIdle, idleCfg.TICK_MS); idleTimer.unref?.()

  function leave(ws) {
    unqueue(ws)
    const room = ws.room; if (!room) return
    ws.room = null
    const me = roleOf(room, ws), other = rival(room, ws)
    if (rooms.get(room.code) === room) rooms.delete(room.code)
    if (room.state === 'playing') {
      room.gone[me] = true
      const claimed = room.reports.host !== undefined || room.reports.guest !== undefined
      if (!claimed) settle(room, other ? (me === 'host' ? 'guest' : 'host') : null, 'forfeit') // se fue en plena partida sin resultado: gana el otro
      else if (other) armTimer(room) // ya hay un informe: se espera (poco) el del que queda
      else evaluate(room, true)
    }
    if (other) { send(other.ws, { t: 'peer_left' }); if (room.state === 'done') other.ws.room = null }
  }

  const enter = (ws, code, deck, quick) => {
    const user = userOf(ws); if (!user) return send(ws, { t: 'error', reason: 'auth' })
    if (ws.room || queue.includes(ws)) return
    if (matchOf.get(ws.slug)?.state === 'playing') return send(ws, { t: 'error', reason: 'in_match' }) // ya tienes una partida en curso (vuelve a ella)
    const d = resolveDeck(ws, deck); if (d.error) return send(ws, { t: 'error', reason: d.error, message: d.message })
    const me = { ws, slug: ws.slug, deck: d.deck }
    const make = (host, guest, c) => { const room = { code: c, host, guest, state: 'waiting', reports: {}, gone: {}, timer: null }; rooms.set(c, room); host.ws.room = room; if (guest) { guest.ws.room = room; begin(room) } return room }
    if (quick) {
      while (queue.length && (queue[0].readyState !== 1 || queue[0].room)) queue.shift() // descarta conexiones caídas
      const idx = queue.findIndex((w) => w.slug !== ws.slug)
      if (queue.some((w) => w.slug === ws.slug) && idx < 0) return send(ws, { t: 'error', reason: 'self' })
      if (idx < 0) { ws.pending = me; queue.push(ws); return send(ws, { t: 'queued' }) }
      const [other] = queue.splice(idx, 1)
      return void make({ ws: other, slug: other.slug, deck: other.pending.deck }, me, freshCode())
    }
    const room = rooms.get(code)
    if (!room) { make(me, null, code); return send(ws, { t: 'joined', role: 'host', code }) }
    if (room.guest || room.state !== 'waiting') return send(ws, { t: 'error', reason: 'full' })
    if (room.host.slug === ws.slug) return send(ws, { t: 'error', reason: 'self' })
    room.guest = me; ws.room = room; begin(room)
  }

  // ───────────── Torneos ─────────────
  const emit = (slug, msg) => { for (const w of online.get(slug) || []) send(w, msg) }
  const tourWs = new Map() // `${tid}:${slug}` → socket con el que pulsó «Jugar» (la sala se abre sobre esa conexión)
  tournaments = new Tournaments(store, accounts, {
    emit, pushProfile,
    changed: (tid) => spectate?.refresh(tid),
    startRoom: (t, m, aSlug, bSlug, decks) => {
      const wa = tourWs.get(`${t.id}:${aSlug}`), wb = tourWs.get(`${t.id}:${bSlug}`)
      if (!wa || !wb || wa.readyState !== 1 || wb.readyState !== 1) return false
      for (const w of [wa, wb]) if (w.room) leave(w)
      const room = { code: freshCode(), host: { ws: wa, slug: aSlug, deck: decks.host }, guest: { ws: wb, slug: bSlug, deck: decks.guest }, state: 'waiting', reports: {}, gone: {}, timer: null, tour: { tid: t.id, round: m.round, idx: m.idx, matchCoins: t.matchCoins } }
      rooms.set(room.code, room); wa.room = room; wb.room = room; begin(room); return true
    },
    abortRoom: (t, m) => { for (const room of rooms.values()) if (room.tour?.tid === t.id && room.tour.round === m.round && room.tour.idx === m.idx) { room.state = 'done'; clearTimeout(room.timer); rooms.delete(room.code); for (const p of [room.host, room.guest]) { if (p.ws.room === room) p.ws.room = null; send(p.ws, { t: 'peer_left' }) } } },
  }).startTimer()
  spectate = new Spectate(tournaments, accounts, store, send)

  // ───────────── PvE (recompensas por sesión) ─────────────
  const fightStart = (ws, m) => {
    const kinds = ['ai', 'campaign', 'rogue']
    if (!kinds.includes(m.kind)) return { reason: 'bad_request' }
    const level = Math.floor(Number(m.level)), floor = Math.floor(Number(m.floor))
    const tier = m.tier === undefined ? 2 : Math.floor(Number(m.tier)) // combate suelto: dificultad de la IA elegida (por defecto «Normal»)
    if (m.kind === 'ai' && !(tier >= 0 && tier < C.AI_TIER_COUNT)) return { reason: 'bad_request' }
    if (m.kind === 'campaign' && !(level >= 0 && level < C.CAMPAIGN.LEVELS)) return { reason: 'bad_request' }
    if (m.kind === 'rogue' && !(floor >= 1 && floor <= C.ROGUE_FLOORS && Number.isFinite(Number(m.run)))) return { reason: 'bad_request' }
    for (const [k, f] of fights) if (Date.now() - f.t0 > 6 * 3600_000) fights.delete(k) // limpieza
    const sid = randomBytes(9).toString('hex')
    fights.set(sid, { slug: ws.slug, kind: m.kind, level, floor, tier, run: Number(m.run), t0: Date.now() })
    return { sid }
  }
  const fightEnd = (ws, m) => {
    const f = fights.get(String(m.sid)); const user = userOf(ws)
    if (!f || f.slug !== ws.slug) return { reason: 'bad_session' }
    fights.delete(String(m.sid))
    const won = !!m.won, secs = (Date.now() - f.t0) / 1000
    let coins = 0, reason = null
    if (secs < C.PVE_MIN_SECS) reason = 'too_fast'
    else if (f.kind === 'ai') { accounts.recordResult(user, won); if (won) coins = C.AI_REWARD[f.tier]; else reason = 'ai_lost' } // cantidad fija por dificultad; perder no paga
    else if (f.kind === 'campaign') { if (won) { if (accounts.claimCampaign(user, f.level)) coins = C.campaignReward(f.level); else reason = 'already_cleared' } }
    else if (won) { if (accounts.claimRogue(user, f.run, f.floor)) coins = C.rogueReward(f.floor); else reason = 'already_claimed' }
    accounts.addCoins(user, coins); pushProfile(ws.slug)
    return { coins, reason, profile: accounts.profile(user) }
  }

  // ───────────── Mensajes ─────────────
  httpServer.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith(path)) return // otros upgrades (HMR de Vite) no se tocan
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })

  wss.on('connection', (ws, req) => {
    ws.isAlive = true; ws.slug = null; ws.room = null
    ws.ip = (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?'
    ws.on('pong', () => { ws.isAlive = true })
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw) } catch { return }
      if (!m || typeof m.t !== 'string') return
      const ok = (data = {}) => send(ws, { t: 'res', id: m.id, ok: true, ...data })
      const no = (reason, extra = {}) => send(ws, { t: 'res', id: m.id, ok: false, reason, ...extra })
      const needAuth = () => { if (userOf(ws)) return true; no('auth'); return false }

      try { handle() } catch (e) { console.error('[relay] error en', m.t, e); if (m.id !== undefined) no('server_error') } // un fallo nunca deja la petición colgada ni tumba el servidor
      function handle() {
      switch (m.t) {
        case 'register': { // usuario + contraseña → cuenta nueva y sesión abierta
          if (limited('register', ws.ip, limits.registers, limits.registerWindowMs, true)) return no('rate_limited')
          const r = accounts.register(m.name, m.password); if (!r.ok) return no(r.reason)
          login(ws, r.user); return ok({ token: r.token, profile: accounts.profile(r.user) })
        }
        case 'login': { // usuario + contraseña
          if (limited('login', ws.ip, limits.loginFails, limits.loginWindowMs, false)) return no('rate_limited')
          const r = accounts.login(m.name, m.password)
          if (!r.ok) { limited('login', ws.ip, limits.loginFails, limits.loginWindowMs, true); return no(r.reason) } // solo cuentan los fallos
          login(ws, r.user); return ok({ token: r.token, profile: accounts.profile(r.user) })
        }
        case 'resume': { // recupera la sesión guardada en el navegador (token de sesión; o el código de 4 emojis de una cuenta antigua, que quedará pendiente de migrar)
          if (limited('login', ws.ip, limits.loginFails, limits.loginWindowMs, false)) return no('rate_limited')
          const r = accounts.resume(m.token)
          if (!r.ok) { limited('login', ws.ip, limits.loginFails, limits.loginWindowMs, true); return no(r.reason) }
          login(ws, r.user); return ok({ profile: accounts.profile(r.user) })
        }
        case 'claim': { // cuenta antigua (sin contraseña): elige usuario y contraseña
          if (!needAuth()) return
          const r = accounts.claim(userOf(ws), m.name, m.password); if (!r.ok) return no(r.reason)
          login(ws, r.user); return ok({ token: r.token, profile: accounts.profile(r.user) })
        }
        case 'logout': accounts.logout(m.token); logout(ws); return ok()
        case 'me': if (needAuth()) ok({ profile: accounts.profile(userOf(ws)) }); return
        case 'buy_pack': case 'shop_buy': { // `buy_pack` (sin `item`) = el sobre normal, por compatibilidad con clientes antiguos
          if (!needAuth()) return
          const r = accounts.buy(userOf(ws), m.t === 'buy_pack' ? 'pack' : String(m.item), undefined, undefined, m.qty ?? 1); if (!r.ok) return no(r.reason)
          pushProfile(ws.slug); return ok({ cards: r.cards, product: r.product, price: r.price, qty: r.qty, profile: accounts.profile(userOf(ws)) })
        }
        case 'tutorial_seen': { if (!needAuth()) return; accounts.markTutorial(userOf(ws), String(m.tut)); return ok({ profile: accounts.profile(userOf(ws)) }) }
        case 'tutorial_reset': { if (!needAuth()) return; accounts.resetTutorials(userOf(ws)); return ok({ profile: accounts.profile(userOf(ws)) }) }
        // ── Casino de Ian: el servidor sortea y paga; cada respuesta lleva el perfil con el saldo nuevo ──
        case 'casino_roulette': case 'casino_bj_deal': case 'casino_bj_act': case 'casino_match': case 'casino_bet': {
          if (!needAuth()) return
          const u = userOf(ws)
          const r = m.t === 'casino_roulette' ? casino.roulette(u, m.bets) : m.t === 'casino_bj_deal' ? casino.blackjackDeal(u, m.bet) : m.t === 'casino_bj_act' ? casino.blackjackAct(u, String(m.act))
            : m.t === 'casino_match' ? casino.newMatch(u) : casino.betMatch(u, m.matchId, m.side, m.amount)
          if (r.reason) return no(r.reason, r.view ? { view: r.view } : {})
          pushProfile(ws.slug); return ok({ ...r, profile: accounts.profile(u) })
        }
        // ── Estado de la cuenta en la base de datos (mazo, progreso, partida de Rogue, skins…) ──
        case 'state_set': {
          if (!needAuth()) return
          const r = accounts.setState(userOf(ws), String(m.key), m.value === undefined ? null : m.value); if (!r.ok) return no(r.reason)
          pushProfile(ws.slug); return ok({ profile: accounts.profile(userOf(ws)) })
        }
        // ── Torneos ──
        case 'tour_lobby': { if (!needAuth()) return; return ok(tournaments.lobby(ws.slug)) }
        case 'tour_get': { if (!needAuth()) return; const v = tournaments.get(m.tid, ws.slug); return v ? ok({ tournament: v }) : no('not_found') }
        case 'tour_create': case 'tour_join': case 'tour_casual': case 'tour_leave': case 'tour_start': case 'tour_cancel': {
          if (!needAuth()) return
          const u = userOf(ws)
          const r = m.t === 'tour_create' ? tournaments.create(u, m) : m.t === 'tour_casual' ? tournaments.joinCasual(u) : m.t === 'tour_join' ? tournaments.join(u, { id: m.tid, code: m.code })
            : m.t === 'tour_leave' ? tournaments.leave(u, m.tid) : m.t === 'tour_start' ? tournaments.start(u, m.tid) : tournaments.cancel(u, m.tid)
          if (!r.ok) return no(r.reason)
          return ok(r.tournament ? { tournament: r.tournament } : {})
        }
        case 'tour_play': {
          if (!needAuth()) return
          const key = `${m.tid}:${ws.slug}`; tourWs.set(key, ws) // la sala humano–humano se abre sobre este socket cuando el rival también esté listo (antes de `ready`: puede abrirse ya)
          const r = tournaments.ready(userOf(ws), m.tid)
          if (!r.ok || r.mode !== 'wait') tourWs.delete(key)
          return r.ok ? ok(r) : no(r.reason)
        }
        case 'tour_report': { if (!needAuth()) return; const r = tournaments.reportBot(userOf(ws), m.tid, !!m.won); return r.ok ? ok({ coins: r.coins }) : no(r.reason) }
        case 'tour_snap': { if (userOf(ws) && m.state) spectate.publish(userOf(ws), String(m.tid), m.state); return }
        case 'tour_watch': { if (!needAuth()) return; const r = spectate.watch(ws, userOf(ws), m); return r.ok ? ok({ view: r.view }) : no(r.reason) }
        case 'tour_unwatch': spectate.unwatch(ws); return
        case 'daily_claim': {
          if (!needAuth()) return
          const r = accounts.claimDaily(userOf(ws)); if (!r.ok) return no(r.reason)
          pushProfile(ws.slug); return ok({ cards: r.cards, product: r.product, profile: accounts.profile(userOf(ws)) })
        }
        case 'fight_start': { if (!needAuth()) return; const r = fightStart(ws, m); return r.reason ? no(r.reason) : ok(r) }
        case 'fight_end': { if (!needAuth()) return; const r = fightEnd(ws, m); return r.reason && !('coins' in r) ? no(r.reason) : ok(r) }
        case 'join': {
          const code = String(m.code || '').toUpperCase()
          if (!CODE_RE.test(code)) return send(ws, { t: 'error', reason: 'bad_code' })
          return enter(ws, code, m.deck, false)
        }
        case 'quick': return enter(ws, null, m.deck, true)
        case 'cancel': unqueue(ws); ws.pending = null; return
        case 'leave': return leave(ws)
        case 'finish': { // el cliente informa del resultado visto en SU motor: { won: boolean }
          const room = ws.room; if (!room || room.state !== 'playing' || typeof m.won !== 'boolean') return
          room.reports[roleOf(room, ws)] = m.won; armTimer(room); evaluate(room, false); return
        }
        case 'relay': {
          const room = ws.room, other = room && rival(room, ws)
          if (room && room.state === 'playing' && other) { if (m.data?.t === 'act' && !m.data.action?.auto) room.active[roleOf(room, ws)] = Date.now(); if (!room.gone[roleOf(room, ws) === 'host' ? 'guest' : 'host']) send(other.ws, { t: 'relay', data: m.data }) }
          return
        }
        case 'active': { // el jugador ha tocado la pantalla (o está presente esperando su turno): reinicia su contador de inactividad
          const room = ws.room; if (!room || room.state !== 'playing') return
          const role = roleOf(room, ws); room.active[role] = Date.now()
          if (room.warned === role) { room.warned = null; for (const p of [room.host, room.guest]) send(p.ws, { t: 'idle', who: null }) }
          return
        }
        case 'snap': { // copia de seguridad del estado de la partida (la manda el anfitrión): solo se usa si los DOS jugadores pierden su estado a la vez
          const room = ws.room; if (!room || room.state !== 'playing' || roleOf(room, ws) !== 'host') return
          if (Number.isFinite(m.seq) && m.state && typeof m.state === 'object' && (!room.snap || m.seq >= room.snap.seq)) room.snap = { seq: m.seq, state: m.state }
          return
        }
      }
      }
    })
    const drop = () => { spectate.unwatch(ws); detach(ws); logout(ws) } // (detach: si estaba en plena partida, no se retira: solo se desconecta)
    ws.on('close', drop); ws.on('error', drop)
  })

  const beat = setInterval(() => { // detecta conexiones muertas y mantiene vivos los proxies
    for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue } ws.isAlive = false; ws.ping() }
  }, 25000)
  beat.unref?.()
  wss.on('close', () => { clearInterval(beat); clearInterval(idleTimer); tournaments.stopTimer(); store.flush() })
  wss.accounts = accounts; wss.store = store; wss.tournaments = tournaments
  return wss
}
