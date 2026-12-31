// ─────────────────────────────────────────────────────────────────────────────
// CLIENTE DEL SERVIDOR (una sola conexión WebSocket persistente por pestaña): cuenta, álbum, monedas, sobres, recompensas y salas online.
//   · Acceso con USUARIO + CONTRASEÑA; el servidor devuelve un token de SESIÓN (en localStorage solo vive ese token, nunca la contraseña). Al abrir la web entra solo con él; si el servidor se cae, reconecta y vuelve a identificarse.
//   · Cuentas antiguas (código de 4 emojis): entran con su código y quedan en `profile.legacy` hasta que eligen usuario y contraseña (`claim`).
//   · request(t, datos) → Promise (rechaza con Error(motivo)); los eventos del servidor llegan a las suscripciones y a la sala activa.
//   · Las salas (ver net/connection.js) usan esta misma conexión: por ella solo viajan INSTRUCCIONES de la partida; los recursos los carga cada cliente.
// ─────────────────────────────────────────────────────────────────────────────
export const TOKEN_KEY = 'cardbattle.token.v1'
// REGLA: en localStorage SOLO vive el token de sesión. El resto del estado (mazo, progreso, Rogue, skins…) está en la base de datos (profile.state).
// Claves antiguas: se leen UNA vez tras entrar para subirlas a la cuenta y se borran (migración de quien jugaba con la versión anterior).
const LEGACY = { deck: (slug) => `cardbattle.deck.v1.${slug}`, rogue_save: 'cardbattle.rogue.v1', rogue_best: 'cardbattle.rogue.best', survival_progress: 'cardbattle.survival.v1' }

export class ServerClient {
  /** @param {{ storageKey?: string|null, url?: string, reconnect?: boolean }} o  storageKey:null → no se guarda el token (pruebas) */
  constructor({ storageKey = TOKEN_KEY, url = null, reconnect = true } = {}) {
    this.storageKey = storageKey; this.url = url; this.autoReconnect = reconnect
    this.ws = null; this.pending = new Map(); this.nextId = 1; this.subs = new Set(); this.room = null; this.retry = 0; this.timer = null; this.disposed = false
    this.token = this._read()
    this.snap = { status: 'connecting', auth: this.token ? 'unknown' : 'out', profile: null, matchResult: null, tournament: undefined, tournamentClosed: null, resumeMatch: null, spectate: null }
    this.subscribe = this.subscribe.bind(this); this.getSnapshot = this.getSnapshot.bind(this)
  }
  _read() { try { return this.storageKey ? localStorage.getItem(this.storageKey) : null } catch { return null } }
  _write(t) { this.token = t; try { if (this.storageKey) t ? localStorage.setItem(this.storageKey, t) : localStorage.removeItem(this.storageKey) } catch { /* sin almacenamiento */ } }
  /** Sube a la cuenta lo que quedó en localStorage de versiones anteriores (solo si la base aún no lo tiene) y lo borra. Solo si hay almacenamiento legado. */
  async _migrateLegacy() {
    if (!this.storageKey || !this.snap.profile) return
    const slug = this.snap.profile.slug, state = this.snap.profile.state || {}
    const parse = (k) => { try { const v = localStorage.getItem(k); return v == null ? undefined : v } catch { return undefined } }
    const jobs = []
    for (const [key, name] of Object.entries(LEGACY)) {
      const lk = typeof name === 'function' ? name(slug) : name, raw = parse(lk); if (raw === undefined) continue
      let value; try { value = key === 'rogue_best' ? Math.floor(Number(raw)) || 0 : key === 'survival_progress' ? Math.floor(Number(JSON.parse(raw).cleared)) || 0 : JSON.parse(raw) } catch { value = undefined }
      if (value !== undefined && state[key] === undefined && value !== 0) jobs.push(this.saveState(key, value).catch(() => null))
      try { localStorage.removeItem(lk) } catch { /* nada */ }
    }
    await Promise.all(jobs)
  }
  _set(patch) { this.snap = { ...this.snap, ...patch }; for (const f of [...this.subs]) f() }
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn) }
  getSnapshot() { return this.snap }
  get profile() { return this.snap.profile }

  /** Abre la conexión (idempotente). */
  start() {
    if (this.disposed || (this.ws && this.ws.readyState <= 1)) return this
    const url = this.url || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
    const ws = this.ws = new WebSocket(url)
    ws.onopen = () => {
      this.retry = 0; this._set({ status: 'online' })
      if (this.token) this.request('resume', { token: this.token }).then((r) => {
        this._set({ auth: 'in', profile: r.profile }); this._migrateLegacy()
        const room = this.room // volvimos a entrar con una partida en curso: el servidor ya nos habrá devuelto a ella (`rejoined`, que llega ANTES de esta respuesta); si no, la partida ya no existe
        if (room?.live && room.offline && !room.done) { room.done = true; room.h.onClose?.() }
      }).catch((e) => { if (e.message === 'bad_token') this._write(null); if (e.message !== 'network') { this._set({ auth: 'out', profile: null }); const room = this.room; if (room?.live && !room.done) { room.done = true; room.h.onClose?.() } } })
      else this._set({ auth: 'out' })
    }
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data) } catch { return } this._on(m) }
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null; this._set({ status: 'offline' })
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('network')) }
      this.pending.clear()
      const r = this.room // un corte en PLENA PARTIDA no la cancela: se queda «sin conexión» y se vuelve a entrar al reconectar. Antes de empezar (cola, sala en espera) sí se aborta.
      if (r && !r.done) { if (r.live && this.autoReconnect) { r.offline = true; r.h.onLink?.(false) } else { r.done = true; r.h.onClose?.() } }
      if (this.autoReconnect && !this.disposed) { this.timer = setTimeout(() => this.start(), Math.min(8000, 1000 * 2 ** this.retry++)) }
    }
    ws.onerror = () => { /* onclose se encarga */ }
    return this
  }
  dispose() { this.disposed = true; clearTimeout(this.timer); try { this.ws?.close() } catch { /* ya cerrado */ } }

  _on(m) {
    if (m.t === 'res') { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); clearTimeout(p.timer); return m.ok ? p.resolve(m) : p.reject(Object.assign(new Error(m.reason || 'error'), { reason: m.reason })) }
    if (m.t === 'profile') return this._set({ profile: m.profile })
    if (m.t === 'tournament') return this._set({ tournament: m.closed ? null : m.tournament, tournamentClosed: m.closed || null }) // el servidor empuja los cambios del torneo en el que estás
    if (m.t === 'match_result') return this._set({ profile: m.profile, matchResult: m }) // recompensa de la partida online que acaba de terminar
    if (m.t === 'spectate') return this._set({ spectate: m.view })
    if (m.t === 'rejoined') return this._rejoined(m)
    const r = this.room; if (!r) return
    if (m.t === 'joined') r.h.onRole?.(m.role, m.code)
    else if (m.t === 'queued') r.h.onQueued?.()
    else if (m.t === 'ready') { r.live = true; r.h.onReady?.(m) }
    else if (m.t === 'error') r.h.onError?.(m.reason, m.message)
    else if (m.t === 'peer_left') r.h.onClose?.()
    else if (m.t === 'peer_away') r.h.onAway?.(true)
    else if (m.t === 'peer_back') r.h.onAway?.(false)
    else if (m.t === 'idle') r.h.onIdle?.(m)
    else if (m.t === 'replaced') { r.done = true; r.h.onClose?.() } // la misma cuenta entró en otro sitio y se llevó la partida
    else if (m.t === 'relay') (r.sub ? r.sub(m.data) : r.queue.push(m.data))
  }

  /** El servidor nos devuelve a una partida en curso. Con la sala aún viva en esta pestaña (pantalla apagada, red caída) se sigue donde estaba; tras recargar la página
   *  no hay sala: se deja en `resumeMatch` para que la app abra la partida (se pide el estado al rival o a la copia del servidor). */
  _rejoined(m) {
    const r = this.room
    if (r && !r.done && r.live) { r.offline = false; r.snap = m.snap || null; r.h.onLink?.(true); r.h.onRejoin?.(m); return }
    this._set({ resumeMatch: m })
  }
  /** La app ya abrió la partida recuperada. */
  consumeResume() { const m = this.snap.resumeMatch; if (m) this._set({ resumeMatch: null }); return m }

  /** Petición con respuesta. Rechaza con Error(motivo): 'network' | 'auth' | 'name_taken' | 'bad_token' | 'no_coins' | … */
  request(t, data = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) return reject(new Error('network'))
      const id = this.nextId++, timer = setTimeout(() => { this.pending.delete(id); reject(new Error('network')) }, 10000)
      this.pending.set(id, { resolve, reject, timer })
      this.ws.send(JSON.stringify({ t, id, ...data }))
    })
  }
  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)) }

  // ── Cuenta ──
  /** Crea la cuenta. → { token, profile }. Rechaza con 'name_invalid' | 'pass_invalid' | 'name_taken' | 'rate_limited' | 'network'. El token de sesión se guarda en este navegador. */
  async register(name, password) { const r = await this.request('register', { name, password }); this._write(r.token); this._set({ auth: 'in', profile: r.profile }); return r }
  /** Entra con usuario (como lo escriba) y contraseña. Rechaza con 'bad_credentials' | 'rate_limited' | 'network'. */
  async login(name, password) { const r = await this.request('login', { name, password }); this._write(r.token); this._set({ auth: 'in', profile: r.profile }); return r }
  /** Cuenta antigua: elige usuario y contraseña (el código de emojis deja de valer). Rechaza con 'name_invalid' | 'pass_invalid' | 'name_taken' | 'already' | 'network'. */
  async claim(name, password) { const r = await this.request('claim', { name, password }); this._write(r.token); this._set({ profile: r.profile }); return r }
  async logout() { try { await this.request('logout', { token: this.token }) } catch { /* da igual: se borra en local */ } this._write(null); this._set({ auth: 'out', profile: null }) }
  /** Compra un producto de la tienda (`item`: 'card' | 'pack' | 'pack_chars' | 'pack_items' …) → { cards:[{id,isNew}], product, price, profile }. Rechaza con 'no_coins' | 'bad_item' | 'network'. */
  async shopBuy(item, qty = 1) { const r = await this.request('shop_buy', { item, qty }); this._set({ profile: r.profile }); return r }
  async buyPack() { return this.shopBuy('pack') }

  // ── Estado de la cuenta (base de datos): mazo, progreso de Campaña, partida de Rogue, mejor piso, skins ──
  /** Estado guardado en el servidor (solo lectura). */
  get state() { return this.snap.profile?.state || {} }
  /** Guarda `value` (o borra con null) bajo `key`. Optimista: el perfil local se actualiza al instante y el servidor confirma (o se corrige con su perfil). */
  async saveState(key, value) {
    const prev = this.snap.profile
    if (prev) this._set({ profile: { ...prev, state: { ...(prev.state || {}), ...(value === null || value === undefined ? { [key]: undefined } : { [key]: value }) } } })
    try { const r = await this.request('state_set', { key, value: value ?? null }); this._set({ profile: r.profile }); return r }
    catch (e) { if (prev && this.snap.profile) this._set({ profile: { ...this.snap.profile, state: { ...(this.snap.profile.state || {}), [key]: prev.state?.[key] } } }); throw e }
  }

  // ── Torneos (el servidor lleva el cuadro; ver server/tournaments.js) ──
  tourLobby() { return this.request('tour_lobby') }
  tourGet(id) { return this.request('tour_get', { tid: id }) }
  tourCasual() { return this.request('tour_casual') }
  tourCreate(opts) { return this.request('tour_create', opts) }
  tourJoin({ id, code } = {}) { return this.request('tour_join', { tid: id, code }) } // (`id` es el de la petición: el torneo viaja como `tid`)
  tourLeave(id) { return this.request('tour_leave', { tid: id }) }
  tourStart(id) { return this.request('tour_start', { tid: id }) }
  tourCancel(id) { return this.request('tour_cancel', { tid: id }) }
  /** «Jugar» mi partida: → { mode:'bot', decks, aiLevel, rivalName, round } | { mode:'wait' } */
  tourPlay(id) { return this.request('tour_play', { tid: id }) }
  /** Resultado de mi partida contra un bot (las partidas entre humanos las informa el servidor por la sala). */
  async tourReport(id, won) { try { return await this.request('tour_report', { tid: id, won: !!won }) } catch { return null } }
  // ── Espectador (admin) ──
  async tourWatch(tid, round, idx, perspective) { const r = await this.request('tour_watch', { tid, round, idx, perspective }); this._set({ spectate: r.view }); return r }
  tourUnwatch() { this.send({ t: 'tour_unwatch' }); this._set({ spectate: null }) }
  // ── Sobre diario ──
  async claimDaily() { const r = await this.request('daily_claim'); this._set({ profile: r.profile }); return r }
  async refreshProfile() { try { const r = await this.request('me'); this._set({ profile: r.profile }) } catch { /* sin conexión */ } }

  // ── Tutoriales (qué ha visto esta cuenta se guarda en el servidor) ──
  async tutorialSeen(id) { try { const r = await this.request('tutorial_seen', { tut: id }); this._set({ profile: r.profile }) } catch { /* sin conexión: se verá otra vez */ } }
  async tutorialReset() { const r = await this.request('tutorial_reset'); this._set({ profile: r.profile }) }

  // ── Casino de Ian (el servidor sortea y paga; todas rechazan con 'no_coins' | 'bad_bet' | 'bet_too_high' | … ) ──
  async casino(t, data) { const r = await this.request(t, data); this._set({ profile: r.profile }); return r }
  roulette(bets) { return this.casino('casino_roulette', { bets }) }
  bjDeal(bet) { return this.casino('casino_bj_deal', { bet }) }
  bjAct(act) { return this.casino('casino_bj_act', { act }) }
  newMatch() { return this.request('casino_match') }
  betMatch(matchId, side, amount) { return this.casino('casino_bet', { matchId, side, amount }) }

  // ── Recompensas de combates contra la IA (el servidor mide el tiempo y paga una sola vez por sesión) ──
  /** kind: 'ai' {tier: dificultad 0–4} | 'campaign' {level} | 'rogue' {floor, run} → sid (o null si no hay conexión: se juega igual, sin recompensa) */
  async fightStart(info) { try { return (await this.request('fight_start', info)).sid } catch { return null } }
  /** → { coins, reason, profile } | null */
  async fightEnd(sid, won) { if (!sid) return null; try { const r = await this.request('fight_end', { sid, won }); this._set({ profile: r.profile }); return r } catch { return null } }
}

/** Cliente compartido de la app (las pruebas crean los suyos con `new ServerClient({ storageKey: null })`). */
let shared = null
export const sharedClient = () => (shared ||= new ServerClient())
