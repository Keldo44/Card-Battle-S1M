// ─────────────────────────────────────────────────────────────────────────────
// MOTOR DE AUDIO (Web Audio). Un único objeto (`audio`) para toda la app.
//   · Los archivos salen de src/audio/files/ (import.meta.glob): mp3 > ogg > wav. Se cargan perezosamente la primera vez que hacen falta.
//   · Efectos: una fuente por reproducción (pueden solaparse) con ligera variación de tono. Música: playlist aleatoria (playlist.js).
//   · Una pista con capa de tensión corre a la vez que ella, sincronizadas; «tensión» solo funde de una a otra (CROSSFADE_MS).
//   · Si el navegador no tiene Web Audio (o estamos en pruebas/jsdom) todo es inerte: nunca lanza.
//   · Autoplay: el contexto se crea suspendido y se reanuda en el primer gesto del usuario. Con la pestaña oculta (minimizada/pantalla apagada) se suspende.
// ─────────────────────────────────────────────────────────────────────────────
import { SOUNDS, AUDIO } from './sounds.js'
import { TRACKS, PLAYLIST_CONFIG, createShuffle } from './playlist.js'
import { readPrefs, writePrefs } from './localPrefs.js'


const FILES = import.meta.glob('./files/*.{mp3,ogg,wav}', { eager: true, query: '?url', import: 'default' })
const RANK = { mp3: 3, ogg: 2, wav: 1 }
/** id → url (si hay varios formatos del mismo sonido, el de mayor rango). */
export const URL_OF = (() => {
  const best = {}
  for (const [p, url] of Object.entries(FILES)) {
    const m = p.match(/\/([^/]+)\.(mp3|ogg|wav)$/); if (!m) continue
    if (!best[m[1]] || RANK[m[2]] > best[m[1]].r) best[m[1]] = { r: RANK[m[2]], url }
  }
  return Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.url]))
})()

const clamp01 = (n, d) => (Number.isFinite(Number(n)) ? Math.min(1, Math.max(0, Number(n))) : d)

export class GameAudio {
  constructor({ tracks = TRACKS } = {}) {
    this.tracks = tracks; this.shuffle = null; this.now = null
    this.ctx = null; this.buffers = new Map(); this.loading = new Map(); this.last = new Map()
    const { music = AUDIO.DEFAULTS.music, sfx = AUDIO.DEFAULTS.sfx, muted = false } = readPrefs()
    this.settings = { music, sfx, muted }; this.subs = new Set(); this.snap = this.settings
    this.music = null // { track, nodes:{ battle:{src,g,vol}, tension } }
    this.tense = false
    this.subscribe = this.subscribe.bind(this); this.getSnapshot = this.getSnapshot.bind(this); this.getNowPlaying = this.getNowPlaying.bind(this)
  }
  get available() { return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext) }

  // ── Ajustes (los guarda la cuenta; ver useAudioSync) ──
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn) }
  getSnapshot() { return this.snap }
  /** Aplica ajustes (parciales). Valores no válidos se ignoran. */
  configure(patch = {}) {
    const cur = this.settings
    const next = { music: clamp01(patch.music ?? cur.music, cur.music), sfx: clamp01(patch.sfx ?? cur.sfx, cur.sfx), muted: patch.muted === undefined ? cur.muted : !!patch.muted }
    if (next.music === cur.music && next.sfx === cur.sfx && next.muted === cur.muted) return
    this.settings = next; this.snap = { ...next }; this._levels()
    writePrefs(next)
    for (const f of [...this.subs]) f()
  }

  // ── Contexto ──
  _ensure() {
    if (this.ctx || !this.available) return this.ctx
    try {
      const AC = window.AudioContext || window.webkitAudioContext, ctx = this.ctx = new AC()
      this.master = ctx.createGain(); this.master.connect(ctx.destination)
      this.musicBus = ctx.createGain(); this.musicBus.connect(this.master)
      this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master)
      this._levels()
      if (!this._wired) {
        this._wired = true
        const wake = () => { this.ctx?.state === 'suspended' && !document.hidden && this.ctx.resume().catch(() => {}) }
        for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, wake, { passive: true })
        document.addEventListener('visibilitychange', () => { if (!this.ctx) return; document.hidden ? this.ctx.suspend().catch(() => {}) : this.ctx.resume().catch(() => {}) }) // pantalla apagada o minimizado: silencio
      }
    } catch { this.ctx = null }
    return this.ctx
  }
  _levels() {
    if (!this.ctx) return
    const t = this.ctx.currentTime, m = this.settings.muted
    this.sfxBus.gain.setTargetAtTime(m ? 0 : this.settings.sfx, t, 0.02)
    this.musicBus.gain.setTargetAtTime(m ? 0 : this.settings.music, t, 0.05)
  }
  /** Llamar desde un gesto (clic/tecla) si hace falta asegurar el desbloqueo; el resto del tiempo se encarga el propio motor. */
  unlock() { const c = this._ensure(); if (c?.state === 'suspended' && !document.hidden) c.resume().catch(() => {}) }

  // ── Carga ──
  _load(id) {
    if (this.buffers.has(id)) return Promise.resolve(this.buffers.get(id))
    if (this.loading.has(id)) return this.loading.get(id)
    const url = URL_OF[id] || this.tracks.find((t) => t.id === id)?.url, ctx = this._ensure()
    if (!url || !ctx) return Promise.resolve(null)
    const p = fetch(url).then((r) => r.arrayBuffer()).then((ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
      .then((b) => { this.buffers.set(id, b); return b }).catch(() => null).finally(() => this.loading.delete(id))
    this.loading.set(id, p); return p
  }
  /** Precarga (p. ej. al entrar en una partida) para que el primer golpe no llegue tarde. */
  preload(ids = Object.keys(SOUNDS).filter((id) => SOUNDS[id].kind === 'sfx')) { if (this._ensure()) for (const id of ids) this._load(id) }

  // ── Efectos ──
  play(id, { gain = 1, delay = 0 } = {}) {
    const def = SOUNDS[id]; if (!def || def.kind !== 'sfx' || !this._ensure() || this.settings.muted) return
    const now = Date.now(); if (now - (this.last.get(id) || 0) < AUDIO.MIN_GAP_MS) return; this.last.set(id, now)
    const go = (buf) => {
      if (!buf || !this.ctx) return
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain()
      src.buffer = buf; src.playbackRate.value = 1 + (def.jitter ? (Math.random() * 2 - 1) * def.jitter : 0); g.gain.value = (def.vol ?? 1) * gain
      src.connect(g); g.connect(this.sfxBus); src.start(this.ctx.currentTime + delay / 1000)
    }
    const b = this.buffers.get(id); if (b) go(b); else this._load(id).then(go)
  }

  // ── Música (playlist) ──
  getNowPlaying() { return this.now }
  _announce(track) { const next = track ? { id: track.id, title: track.title } : null; if (next?.id === this.now?.id) return; this.now = next; for (const f of [...this.subs]) f() }
  _pick() {
    this.shuffle ||= createShuffle(this.tracks.map((t) => t.id), { last: readPrefs().last })
    const id = this.shuffle()
    if (id) writePrefs({ last: id })
    return this.tracks.find((t) => t.id === id)
  }
  /** Elige la siguiente canción y la hace sonar. Sin efecto si ya hay una en marcha (no hay duplicados). `tries` salta archivos rotos. */
  async startBattle(tries = 0) {
    if (!this._ensure() || this.music) return
    const track = this._pick(); if (!track) return
    const m = this.music = { track, nodes: null }
    const [a, b] = await Promise.all([this._load(track.id), track.tension ? this._load(track.tension) : null])
    if (this.music !== m) return // paró mientras cargaba
    if (!a) { this.music = null; if (tries + 1 < this.tracks.length) await this.startBattle(tries + 1); return }
    for (const t of this.tracks) if (t.id !== track.id) this.buffers.delete(t.id) // solo una canción decodificada en memoria
    const ctx = this.ctx, t = ctx.currentTime + 0.05
    const mk = (buf, vol, level) => {
      if (!buf) return null
      const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; src.loop = true; g.gain.value = 0
      src.connect(g); g.connect(this.musicBus); src.start(t); g.gain.setTargetAtTime(level, t, AUDIO.FADE_MS / 3000); return { src, g, vol }
    }
    const tension = mk(b, b && SOUNDS[track.tension].vol, this.tense && b ? SOUNDS[track.tension].vol : 0)
    m.nodes = { battle: mk(a, track.vol, this.tense && tension ? 0 : track.vol), tension }
    this._announce(track)
    if (this.tracks.length > 1 && a.duration) { // al terminar sus vueltas, pasa a la siguiente (reloj del AudioContext: aguanta suspensiones)
      const end = t + a.duration * Math.max(1, Math.ceil(PLAYLIST_CONFIG.MIN_PLAY_S / a.duration))
      m.nodes.battle.src.onended = () => { if (this.music !== m) return; this.music = null; try { tension?.src.stop() } catch { /* ya parada */ } this.startBattle() }
      for (const x of [m.nodes.battle, tension]) x?.src.stop(end)
    }
  }
  /** Funde entre la música de pelea (false) y la tensa (true). */
  setTension(on) {
    on = !!on; if (on === this.tense) return; this.tense = on
    const n = this.music?.nodes; if (!n?.tension || !this.ctx) return // la pista sin capa de tensión no cambia
    const t = this.ctx.currentTime, k = AUDIO.CROSSFADE_MS / 3000
    n.battle?.g.gain.setTargetAtTime(on ? 0 : n.battle.vol, t, k); n.tension?.g.gain.setTargetAtTime(on ? n.tension.vol : 0, t, k)
  }
  stopMusic() {
    const m = this.music; this.music = null; this.tense = false; this._announce(null)
    const n = m?.nodes; if (!n || !this.ctx) return
    const t = this.ctx.currentTime
    for (const x of [n.battle, n.tension]) if (x) { x.g.gain.setTargetAtTime(0, t, AUDIO.FADE_MS / 3000); try { x.src.stop(t + AUDIO.FADE_MS / 1000 + 0.3) } catch { /* ya parada */ } }
  }
}

export const audio = new GameAudio()
