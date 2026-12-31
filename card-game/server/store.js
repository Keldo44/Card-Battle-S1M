// Almacén de cuentas en SQLite (módulo integrado `node:sqlite`, Node ≥ 22.5: sin dependencias nativas que compilar).
// file = null → base en memoria (pruebas). Modo WAL + escritura inmediata por usuario (`save`): ya no hay «debounce» ni ventana de pérdida.
// MIGRACIÓN: si junto al archivo .sqlite existe el antiguo `db.json` y la base está vacía, se importa una vez y se renombra a `db.json.migrated`.
// La interfaz pública es la misma que antes (user, byTokenHash, create, secret, flush) + `save(user)`, `logTutorial`, `logCasino`, `close`.
import { createRequire } from 'node:module'
import { readFileSync, renameSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') // (require, no import: Vite/Vitest no resuelve `node:sqlite`)

export const SCHEMA_VERSION = 4 // v4: users.display (nombre tal cual lo escribió el jugador) y users.pass (hash scrypt de la contraseña; null en cuentas antiguas hasta que la migran)
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (slug TEXT PRIMARY KEY, coins INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL, rogue_run REAL);
CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS album (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, card_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (slug, card_id));
CREATE TABLE IF NOT EXISTS campaign (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, level INTEGER NOT NULL, PRIMARY KEY (slug, level));
CREATE TABLE IF NOT EXISTS rogue_floors (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, floor INTEGER NOT NULL, PRIMARY KEY (slug, floor));
CREATE TABLE IF NOT EXISTS tutorials (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, id TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (slug, id));
CREATE TABLE IF NOT EXISTS legendaries (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, id TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (slug, id));
CREATE TABLE IF NOT EXISTS user_state (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (slug, key));
CREATE TABLE IF NOT EXISTS tournaments (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, code TEXT, owner TEXT, status TEXT NOT NULL, max_players INTEGER NOT NULL, fill_bots INTEGER NOT NULL DEFAULT 1,\n  size INTEGER NOT NULL DEFAULT 0, round INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, started INTEGER, finished INTEGER, champion INTEGER);
CREATE TABLE IF NOT EXISTS tournament_players (tid TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE, pid INTEGER NOT NULL, slug TEXT, bot INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, pos INTEGER, PRIMARY KEY (tid, pid));
CREATE TABLE IF NOT EXISTS tournament_matches (tid TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE, round INTEGER NOT NULL, idx INTEGER NOT NULL, a INTEGER, b INTEGER, winner INTEGER, status TEXT NOT NULL,\n  ready_a INTEGER NOT NULL DEFAULT 0, ready_b INTEGER NOT NULL DEFAULT 0, deadline INTEGER, started_at INTEGER, PRIMARY KEY (tid, round, idx));
CREATE TABLE IF NOT EXISTS daily_claims (slug TEXT NOT NULL REFERENCES users(slug) ON DELETE CASCADE, day TEXT NOT NULL, PRIMARY KEY (slug, day));
CREATE TABLE IF NOT EXISTS casino_log (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, game TEXT NOT NULL, bet INTEGER NOT NULL, payout INTEGER NOT NULL, ts INTEGER NOT NULL);
`

export class Store {
  constructor(file = null) {
    this.file = file; this.users = new Map() // caché: los objetos de usuario se mutan en sitio y se persisten con save()
    if (file) mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file || ':memory:')
    if (file) this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;')
    this.db.exec('PRAGMA foreign_keys = ON;'); this.db.exec(SCHEMA)
    const cols = new Set(this.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name)) // migración v3→v4: bases ya existentes
    if (!cols.has('display')) this.db.exec('ALTER TABLE users ADD COLUMN display TEXT')
    if (!cols.has('pass')) this.db.exec('ALTER TABLE users ADD COLUMN pass TEXT')
    const tcols = new Set(this.db.prepare('PRAGMA table_info(tournaments)').all().map((c) => c.name)) // premios (NULL = torneo anterior: reglas antiguas)
    for (const c of ['prize_winner', 'prize_finalist', 'match_coins']) if (!tcols.has(c)) this.db.exec(`ALTER TABLE tournaments ADD COLUMN ${c} INTEGER`)
    const q = (sql) => this.db.prepare(sql)
    this.q = { meta: q('SELECT value FROM meta WHERE key = ?'), setMeta: q('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'),
      user: q('SELECT * FROM users WHERE slug = ?'), byToken: q('SELECT slug FROM tokens WHERE hash = ?'),
      album: q('SELECT card_id, qty FROM album WHERE slug = ?'), campaign: q('SELECT level FROM campaign WHERE slug = ? ORDER BY level'), floors: q('SELECT floor FROM rogue_floors WHERE slug = ? ORDER BY floor'),
      tut: q('SELECT id FROM tutorials WHERE slug = ?'), leg: q('SELECT id FROM legendaries WHERE slug = ?'), count: q('SELECT COUNT(*) AS n FROM users'),
      upUser: q('INSERT INTO users (slug, coins, wins, losses, created, rogue_run) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET coins = excluded.coins, wins = excluded.wins, losses = excluded.losses, rogue_run = excluded.rogue_run'),
      delAlbum: q('DELETE FROM album WHERE slug = ?'), insAlbum: q('INSERT INTO album (slug, card_id, qty) VALUES (?, ?, ?)'),
      insCamp: q('INSERT OR IGNORE INTO campaign (slug, level) VALUES (?, ?)'), delFloors: q('DELETE FROM rogue_floors WHERE slug = ?'), insFloor: q('INSERT OR IGNORE INTO rogue_floors (slug, floor) VALUES (?, ?)'),
      insTok: q('INSERT INTO tokens (hash, slug) VALUES (?, ?)'), delTok: q('DELETE FROM tokens WHERE hash = ?'), delAllTok: q('DELETE FROM tokens WHERE slug = ?'), setAuth: q('UPDATE users SET display = ?, pass = ? WHERE slug = ?'), insTut: q('INSERT OR IGNORE INTO tutorials (slug, id, ts) VALUES (?, ?, ?)'), insLeg: q('INSERT OR IGNORE INTO legendaries (slug, id, ts) VALUES (?, ?, ?)'),
      insLog: q('INSERT INTO casino_log (slug, game, bet, payout, ts) VALUES (?, ?, ?, ?, ?)'),
      state: q('SELECT key, value FROM user_state WHERE slug = ?'), setState: q('INSERT OR REPLACE INTO user_state (slug, key, value) VALUES (?, ?, ?)'), delState: q('DELETE FROM user_state WHERE slug = ? AND key = ?') }
    let s = this.q.meta.get('secret')?.value
    if (!s) { s = randomBytes(32).toString('hex'); this.q.setMeta.run('secret', s) }
    this.secret = s; this.q.setMeta.run('schema', String(SCHEMA_VERSION))
    if (file) this.#migrateJson(join(dirname(file), 'db.json'))
  }

  #tx(fn) { this.db.exec('BEGIN'); try { const r = fn(); this.db.exec('COMMIT'); return r } catch (e) { try { this.db.exec('ROLLBACK') } catch { /* nada */ } throw e } }

  /** Importa el antiguo data/db.json (una sola vez, solo si la base está vacía). */
  #migrateJson(json) {
    if (!existsSync(json) || this.q.count.get().n > 0) return
    try {
      const old = JSON.parse(readFileSync(json, 'utf8'))
      this.#tx(() => {
        if (old.secret) this.q.setMeta.run('secret', old.secret) // el mismo secreto: los tokens antiguos siguen valiendo
        for (const u of Object.values(old.users || {})) this.#write({ tutorials: [], legendaries: [], ...u, rogue: u.rogue || { run: null, floors: [] } }, true)
        for (const [h, slug] of Object.entries(old.tokens || {})) if (old.users?.[slug]) this.q.insTok.run(h, slug)
      })
      this.secret = this.q.meta.get('secret').value
      renameSync(json, json + '.migrated'); console.log(`[db] ${json} importado a SQLite (copia: db.json.migrated)`)
    } catch (e) { console.error('[db] no se pudo migrar db.json (se conserva):', e.message) }
  }

  #read(slug) {
    const r = this.q.user.get(slug); if (!r) return null
    const album = {}; for (const a of this.q.album.all(slug)) album[a.card_id] = a.qty
    return { slug, coins: r.coins, album, stats: { wins: r.wins, losses: r.losses }, campaign: this.q.campaign.all(slug).map((x) => x.level),
      rogue: { run: r.rogue_run, floors: this.q.floors.all(slug).map((x) => x.floor) }, tutorials: this.q.tut.all(slug).map((x) => x.id), legendaries: this.q.leg.all(slug).map((x) => x.id), state: this.#readState(slug), created: r.created, display: r.display || null, pass: r.pass || null }
  }
  #readState(slug) {
    const out = {}
    for (const r of this.q.state.all(slug)) { try { out[r.key] = JSON.parse(r.value) } catch { /* fila corrupta: se ignora */ } }
    return out
  }
  #write(u, inTx = false) {
    const go = () => {
      this.q.upUser.run(u.slug, u.coins, u.stats.wins, u.stats.losses, u.created, u.rogue?.run ?? null)
      this.q.delAlbum.run(u.slug); for (const [id, n] of Object.entries(u.album)) if (n > 0) this.q.insAlbum.run(u.slug, id, n)
      for (const l of u.campaign) this.q.insCamp.run(u.slug, l)
      this.q.delFloors.run(u.slug); for (const f of u.rogue?.floors || []) this.q.insFloor.run(u.slug, f)
      for (const id of u.tutorials || []) this.q.insTut.run(u.slug, id, Date.now())
      for (const id of u.legendaries || []) this.q.insLeg.run(u.slug, id, Date.now())
    }
    inTx ? go() : this.#tx(go)
  }

  user(slug) { if (!this.users.has(slug)) { const u = this.#read(slug); if (!u) return null; this.users.set(slug, u) } return this.users.get(slug) }
  byTokenHash(h) { const r = this.q.byToken.get(h); return r ? this.user(r.slug) : null }
  create(user, tokenHash) { this.#tx(() => { this.#write(user, true); this.q.insTok.run(tokenHash, user.slug); if (user.pass) this.q.setAuth.run(user.display ?? null, user.pass, user.slug) }); this.users.set(user.slug, user) }
  /** Guarda nombre visible y hash de contraseña de una cuenta (alta o migración de una antigua). */
  setCredentials(user, display, passHash) { user.display = display; user.pass = passHash; this.q.setAuth.run(display, passHash, user.slug) }
  addToken(hash, slug) { this.q.insTok.run(hash, slug) }
  delToken(hash) { this.q.delTok.run(hash) }
  /** Borra TODAS las sesiones y códigos antiguos de una cuenta (al migrarla o cambiar su contraseña). */
  delTokensOf(slug) { this.q.delAllTok.run(slug) }
  /** Cambia la clave de una cuenta en TODAS las tablas (migración de cuentas antiguas: 'ana-maría' → 'ana_maria'). → false si la nueva ya existe. */
  rename(oldSlug, newSlug) {
    if (oldSlug === newSlug) return true
    if (this.q.user.get(newSlug)) return false
    this.db.exec('PRAGMA foreign_keys = OFF;') // no se puede cambiar dentro de una transacción
    try {
      this.#tx(() => {
        for (const [tbl, col] of [['users', 'slug'], ['tokens', 'slug'], ['album', 'slug'], ['campaign', 'slug'], ['rogue_floors', 'slug'], ['tutorials', 'slug'], ['legendaries', 'slug'], ['user_state', 'slug'], ['casino_log', 'slug'], ['daily_claims', 'slug'], ['tournament_players', 'slug'], ['tournaments', 'owner']]) this.db.prepare(`UPDATE ${tbl} SET ${col} = ? WHERE ${col} = ?`).run(newSlug, oldSlug)
      })
    } finally { this.db.exec('PRAGMA foreign_keys = ON;') }
    const u = this.users.get(oldSlug); if (u) { this.users.delete(oldSlug); u.slug = newSlug; this.users.set(newSlug, u) }
    return true
  }
  /** Persiste YA los cambios de un usuario (monedas, álbum, progreso…). */
  save(user) { if (user) this.#write(user) }
  /** Compatibilidad con la API antigua: sin usuario, guarda todos los de la caché. */
  touch(user) { if (user) this.save(user); else for (const u of this.users.values()) this.save(u) }
  /** Guarda (o borra, si `value` es null) UN dato de estado del usuario (mazo, progreso, partida de Rogue, skins…) al instante. */
  setState(user, key, value) {
    user.state ||= {}
    if (value === null || value === undefined) { delete user.state[key]; this.q.delState.run(user.slug, key) }
    else { user.state[key] = value; this.q.setState.run(user.slug, key, JSON.stringify(value)) }
  }
  resetTutorials(slug) { this.db.prepare('DELETE FROM tutorials WHERE slug = ?').run(slug) }
  /** Sobres diarios: último día cobrado y alta atómica (la clave primaria impide cobrar dos veces el mismo día). */
  lastDaily(slug) { return this.db.prepare('SELECT MAX(day) AS d FROM daily_claims WHERE slug = ?').get(slug)?.d ?? null }
  claimDaily(slug, day) { return this.db.prepare('INSERT OR IGNORE INTO daily_claims (slug, day) VALUES (?, ?)').run(slug, day).changes === 1 }
  logCasino(slug, game, bet, payout) { this.q.insLog.run(slug, game, bet, payout, Date.now()) }
  // ── Torneos: se guardan enteros (cuadro, jugadores y partidas) en cada cambio; pocas filas, así que se reescribe el torneo en una transacción ──
  saveTournament(t) {
    this.#tx(() => {
      this.db.prepare('INSERT INTO tournaments (id, kind, name, code, owner, status, max_players, fill_bots, size, round, created, started, finished, champion) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, code=excluded.code, status=excluded.status, max_players=excluded.max_players, fill_bots=excluded.fill_bots, size=excluded.size, round=excluded.round, started=excluded.started, finished=excluded.finished, champion=excluded.champion')
        .run(t.id, t.kind, t.name, t.code ?? null, t.owner ?? null, t.status, t.maxPlayers, t.fillBots ? 1 : 0, t.size, t.round, t.created, t.started ?? null, t.finished ?? null, t.champion ?? null)
      this.db.prepare('UPDATE tournaments SET prize_winner = ?, prize_finalist = ?, match_coins = ? WHERE id = ?').run(t.prize?.winner ?? null, t.prize?.finalist ?? null, t.matchCoins ? 1 : 0, t.id)
      this.db.prepare('DELETE FROM tournament_players WHERE tid = ?').run(t.id); this.db.prepare('DELETE FROM tournament_matches WHERE tid = ?').run(t.id)
      const ip = this.db.prepare('INSERT INTO tournament_players (tid, pid, slug, bot, name, pos) VALUES (?,?,?,?,?,?)')
      for (const p of t.players) ip.run(t.id, p.pid, p.slug ?? null, p.bot ? 1 : 0, p.name, p.pos ?? null)
      const im = this.db.prepare('INSERT INTO tournament_matches (tid, round, idx, a, b, winner, status, ready_a, ready_b, deadline, started_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      for (const m of t.matches) im.run(t.id, m.round, m.idx, m.a ?? null, m.b ?? null, m.winner ?? null, m.status, m.readyA ? 1 : 0, m.readyB ? 1 : 0, m.deadline ?? null, m.startedAt ?? null)
    })
  }
  /** Torneos aún vivos (abiertos o en marcha) para reconstruir la memoria al arrancar el servidor. */
  loadTournaments(statuses = ['open', 'running']) {
    const rows = this.db.prepare(`SELECT * FROM tournaments WHERE status IN (${statuses.map(() => '?').join(',')})`).all(...statuses)
    return rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, code: r.code, owner: r.owner, status: r.status, maxPlayers: r.max_players, fillBots: !!r.fill_bots, size: r.size, round: r.round, created: r.created, started: r.started, finished: r.finished, champion: r.champion,
      prize: r.prize_winner == null ? null : { winner: r.prize_winner, finalist: r.prize_finalist }, matchCoins: !!r.match_coins,
      players: this.db.prepare('SELECT * FROM tournament_players WHERE tid = ? ORDER BY pid').all(r.id).map((p) => ({ pid: p.pid, slug: p.slug, bot: !!p.bot, name: p.name, pos: p.pos })),
      matches: this.db.prepare('SELECT * FROM tournament_matches WHERE tid = ? ORDER BY round, idx').all(r.id).map((m) => ({ round: m.round, idx: m.idx, a: m.a, b: m.b, winner: m.winner, status: m.status, readyA: !!m.ready_a, readyB: !!m.ready_b, deadline: m.deadline, startedAt: m.started_at })) }))
  }
  deleteTournament(id) { this.db.prepare('DELETE FROM tournaments WHERE id = ?').run(id) }
  flush() { if (this.file) try { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)') } catch { /* cerrada */ } }
  close() { try { this.flush(); this.db.close() } catch { /* ya cerrada */ } }
}
