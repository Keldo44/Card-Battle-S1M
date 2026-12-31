// ─────────────────────────────────────────────────────────────────────────────
// GENERADOR DE SONIDOS PLACEHOLDER →  src/audio/files/<id>.wav          (npm run sounds)
// Sintetiza cada sonido del listado de src/audio/sounds.js con código (sin dependencias ni descargas) y de forma DETERMINISTA (misma semilla = mismos archivos).
// Son provisionales: para poner un sonido de verdad basta con soltar en src/audio/files/ un archivo con el MISMO NOMBRE (.mp3, .ogg o .wav; el formato
// más «moderno» gana: mp3 > ogg > wav). No hace falta tocar código. Ver src/audio/LEEME.txt.
// ─────────────────────────────────────────────────────────────────────────────
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/audio/files')
const SR = 22050, MSR = 16000 // efectos a 22,05 kHz · música a 16 kHz (ocupa menos y para un placeholder da igual)

let seed = 1234567
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const TAU = Math.PI * 2
const wave = { sine: (p) => Math.sin(TAU * p), square: (p) => (p % 1 < 0.5 ? 1 : -1) * 0.6, saw: (p) => ((p % 1) * 2 - 1) * 0.7, tri: (p) => (Math.abs((p % 1) * 4 - 2) - 1) * 0.9 }

const make = (sec, sr = SR) => ({ sr, d: new Float32Array(Math.max(1, Math.floor(sec * sr))) })
const add = (dst, src, at = 0, g = 1) => { const o = Math.floor(at * dst.sr); for (let i = 0; i < src.d.length && o + i < dst.d.length; i++) dst.d[o + i] += src.d[i] * g; return dst }

/** Tono con barrido de frecuencia exponencial f0→f1, ataque a y caída exponencial (decay = cuánto cae). */
function tone({ f0, f1 = f0, dur, type = 'sine', vol = 1, a = 0.004, decay = 5, vib = 0, vibHz = 6, sr = SR }) {
  const o = make(dur, sr); let ph = 0
  for (let i = 0; i < o.d.length; i++) {
    const t = i / sr, k = t / dur, f = f0 * Math.pow(f1 / f0, k) * (1 + vib * Math.sin(TAU * vibHz * t))
    ph += f / sr
    o.d[i] = wave[type](ph) * vol * Math.min(1, t / a) * Math.exp(-decay * k)
  }
  return o
}
/** Ruido filtrado (filtro de variable de estado): modo 'bp' | 'lp' | 'hp', frecuencia c0→c1, q de resonancia. */
function noise({ dur, vol = 1, mode = 'bp', c0 = 1000, c1 = c0, q = 0.9, a = 0.004, decay = 5, sr = SR }) {
  const o = make(dur, sr); let low = 0, band = 0
  for (let i = 0; i < o.d.length; i++) {
    const t = i / sr, k = t / dur, fc = c0 * Math.pow(c1 / c0, k), f = 2 * Math.sin((Math.PI * Math.min(fc, sr * 0.16)) / sr) // (tope de frecuencia: por encima el filtro se vuelve inestable)
    const x = rnd() * 2 - 1, high = x - low - Math.max(0.3, q) * band
    band += f * high; low += f * band
    const y = mode === 'bp' ? band : mode === 'lp' ? low : high
    o.d[i] = y * vol * Math.min(1, t / a) * Math.exp(-decay * k)
  }
  return o
}
/** Campana / metal: parciales inarmónicos que caen a ritmos distintos. */
const bell = (f, dur, vol = 1, ratios = [1, 2.76, 5.4, 8.93], sr = SR) => { const o = make(dur, sr); ratios.forEach((r, j) => add(o, tone({ f0: f * r, dur, vol: vol / (j + 1), decay: 4 + j * 2.5, a: 0.002, sr }))); return o }
const seq = (len, notes, sr = SR) => { const o = make(len, sr); for (const [at, s, g = 1] of notes) add(o, s, at, g); return o }
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12) // n = nota MIDI

// ───────────── Efectos ─────────────
const S = {}
// Cartas
S.card_move = () => seq(0.22, [[0, noise({ dur: 0.16, mode: 'bp', c0: 3500, c1: 1200, q: 0.6, vol: 0.9, decay: 4 })], [0.13, tone({ f0: 520, f1: 380, dur: 0.07, vol: 0.35, decay: 6 })]])
S.card_draw = () => seq(0.2, [[0, noise({ dur: 0.1, mode: 'hp', c0: 2500, c1: 6000, q: 0.5, vol: 0.8, decay: 3 })], [0.09, tone({ f0: 700, f1: 1100, dur: 0.08, vol: 0.4, decay: 5 })]])
S.card_pick = () => seq(0.12, [[0, tone({ f0: 600, f1: 900, dur: 0.07, type: 'tri', vol: 0.5, decay: 5 })], [0, noise({ dur: 0.05, mode: 'hp', c0: 4000, q: 0.5, vol: 0.4, decay: 6 })]])
S.card_drop = () => seq(0.16, [[0, tone({ f0: 260, f1: 150, dur: 0.1, vol: 0.7, decay: 6 })], [0, noise({ dur: 0.07, mode: 'lp', c0: 1800, vol: 0.5, decay: 6 })]])
S.card_shuffle = () => { const o = make(0.62); for (let i = 0; i < 9; i++) add(o, noise({ dur: 0.07, mode: 'bp', c0: 2000 + rnd() * 2500, c1: 900, q: 0.6, vol: 0.7, decay: 3 }), i * 0.058 + rnd() * 0.01); return o }
// Combate
S.attack = () => seq(0.34, [[0, noise({ dur: 0.3, mode: 'bp', c0: 500, c1: 4500, q: 0.45, vol: 1, a: 0.06, decay: 3.2 })]])
S.hit = () => seq(0.26, [[0, tone({ f0: 170, f1: 55, dur: 0.22, vol: 1, decay: 5 })], [0, noise({ dur: 0.1, mode: 'lp', c0: 3000, vol: 0.8, decay: 6 })]])
S.hit_strong = () => seq(0.5, [[0, tone({ f0: 230, f1: 38, dur: 0.42, vol: 1, decay: 4.2 })], [0, noise({ dur: 0.2, mode: 'lp', c0: 5000, c1: 700, vol: 1, decay: 5 })], [0, tone({ f0: 1700, f1: 700, dur: 0.06, type: 'square', vol: 0.4, decay: 6 })], [0.04, bell(900, 0.3, 0.25)]])
S.hit_weak = () => seq(0.16, [[0, tone({ f0: 120, f1: 80, dur: 0.12, vol: 0.55, decay: 6 })], [0, noise({ dur: 0.05, mode: 'lp', c0: 1500, vol: 0.4, decay: 6 })]])
S.defend = () => seq(0.5, [[0, bell(560, 0.45, 0.8, [1, 1.51, 2.3, 3.1])], [0, noise({ dur: 0.05, mode: 'hp', c0: 3000, vol: 0.6, decay: 6 })]])
// Habilidades (genérica + una por tipo: A autista · V víbora · F FFF)
S.ability = () => seq(0.7, [[0, tone({ f0: 330, f1: 1320, dur: 0.5, type: 'tri', vol: 0.7, decay: 2.2 })], [0.1, bell(880, 0.55, 0.45)], [0, noise({ dur: 0.5, mode: 'bp', c0: 800, c1: 5000, q: 0.5, vol: 0.35, decay: 3 })]])
S.ability_A = () => { const o = make(0.7); [0, 4, 7, 12, 16, 19].forEach((n, i) => add(o, tone({ f0: NOTE(76 + n), dur: 0.1, type: 'square', vol: 0.4, decay: 3 }), i * 0.07)); add(o, bell(1760, 0.4, 0.25), 0.4); return o }
S.ability_V = () => seq(0.8, [[0, noise({ dur: 0.7, mode: 'bp', c0: 5500, c1: 1800, q: 0.25, vol: 0.9, a: 0.1, decay: 2.2 })], [0, tone({ f0: 420, f1: 160, dur: 0.7, type: 'saw', vol: 0.45, decay: 2.5, vib: 0.05, vibHz: 14 })]])
S.ability_F = () => seq(0.8, [[0, noise({ dur: 0.75, mode: 'lp', c0: 6000, c1: 900, q: 0.6, vol: 1, a: 0.02, decay: 2.5 })], [0, tone({ f0: 110, f1: 330, dur: 0.6, type: 'saw', vol: 0.5, decay: 2.2 })], [0.05, noise({ dur: 0.4, mode: 'hp', c0: 5000, vol: 0.5, decay: 4 })]])
S.heal = () => { const o = make(0.7); [72, 76, 79, 84].forEach((n, i) => add(o, tone({ f0: NOTE(n), dur: 0.35, vol: 0.5, decay: 4, vib: 0.01, vibHz: 7 }), i * 0.08)); add(o, noise({ dur: 0.5, mode: 'hp', c0: 7000, vol: 0.12, decay: 3 }), 0.1); return o }
S.status_good = () => seq(0.34, [[0, tone({ f0: NOTE(72), dur: 0.14, type: 'tri', vol: 0.6, decay: 3 })], [0.1, tone({ f0: NOTE(79), dur: 0.22, type: 'tri', vol: 0.6, decay: 4 })]])
S.status_bad = () => seq(0.4, [[0, tone({ f0: NOTE(66), dur: 0.16, type: 'saw', vol: 0.5, decay: 3 })], [0.12, tone({ f0: NOTE(60), f1: NOTE(58), dur: 0.26, type: 'saw', vol: 0.5, decay: 4 })]])
// Muerte y resultado
S.death = () => seq(1.0, [[0, tone({ f0: 340, f1: 45, dur: 0.9, type: 'saw', vol: 0.7, decay: 3.2 })], [0, noise({ dur: 0.9, mode: 'lp', c0: 2200, c1: 150, q: 0.7, vol: 0.9, decay: 3 })], [0.02, tone({ f0: 90, f1: 35, dur: 0.6, vol: 0.8, decay: 4 })]])
S.win = () => { const o = make(1.5); [[0, 72], [0.14, 76], [0.28, 79], [0.42, 84]].forEach(([t, n]) => add(o, tone({ f0: NOTE(n), dur: 0.5, type: 'square', vol: 0.35, decay: 3 }), t)); [72, 76, 79, 84].forEach((n) => add(o, tone({ f0: NOTE(n), dur: 0.9, type: 'tri', vol: 0.3, decay: 2.5 }), 0.6)); add(o, bell(2093, 0.8, 0.2), 0.6); return o }
S.lose = () => { const o = make(1.7); [[0, 69], [0.3, 66], [0.6, 62], [0.9, 57]].forEach(([t, n]) => add(o, tone({ f0: NOTE(n), dur: 0.55, type: 'saw', vol: 0.35, decay: 3 }), t)); add(o, tone({ f0: NOTE(45), f1: NOTE(43), dur: 0.8, type: 'tri', vol: 0.5, decay: 2.5 }), 0.9); return o }
// Objetos (una categoría por tipo de efecto; ver ITEM_SOUND en sounds.js)
S.item_use = () => seq(0.3, [[0, noise({ dur: 0.18, mode: 'bp', c0: 1500, c1: 4000, q: 0.5, vol: 0.7, decay: 3 })], [0.14, tone({ f0: 500, f1: 800, dur: 0.1, vol: 0.5, decay: 4 })]])
S.item_heal = () => { const o = make(0.8); for (let i = 0; i < 5; i++) add(o, tone({ f0: 300 + i * 70, f1: 600 + i * 120, dur: 0.1, vol: 0.45, decay: 3 }), i * 0.07); [76, 80, 83, 88].forEach((n, i) => add(o, tone({ f0: NOTE(n), dur: 0.3, vol: 0.35, decay: 4 }), 0.35 + i * 0.07)); return o }
S.item_damage = () => seq(0.5, [[0, tone({ f0: 1800, f1: 120, dur: 0.22, type: 'square', vol: 0.5, decay: 3 })], [0.02, noise({ dur: 0.2, mode: 'hp', c0: 2000, vol: 0.7, decay: 5 })], [0.14, tone({ f0: 160, f1: 50, dur: 0.3, vol: 0.9, decay: 5 })]])
S.item_buff = () => { const o = make(0.55); [67, 71, 74, 79].forEach((n, i) => add(o, tone({ f0: NOTE(n), dur: 0.14, type: 'square', vol: 0.3, decay: 2.5 }), i * 0.07)); add(o, tone({ f0: 400, f1: 1600, dur: 0.4, type: 'tri', vol: 0.3, decay: 2 }), 0.05); return o }
S.item_debuff = () => seq(0.7, [[0, tone({ f0: 500, f1: 120, dur: 0.6, type: 'saw', vol: 0.5, decay: 2.5, vib: 0.08, vibHz: 9 })], [0.05, noise({ dur: 0.5, mode: 'bp', c0: 1500, c1: 300, q: 0.6, vol: 0.5, decay: 3 })]])
S.item_draw = () => { const o = make(0.7); for (let i = 0; i < 4; i++) add(o, noise({ dur: 0.09, mode: 'hp', c0: 2800 + i * 400, c1: 6500, q: 0.5, vol: 0.7, decay: 3 }), i * 0.1); add(o, tone({ f0: 800, f1: 1400, dur: 0.12, vol: 0.4, decay: 4 }), 0.42); return o }
S.item_special = () => seq(0.9, [[0, bell(660, 0.8, 0.7)], [0.12, bell(990, 0.7, 0.5)], [0, noise({ dur: 0.6, mode: 'hp', c0: 6000, vol: 0.15, decay: 3 })]])
// Interfaz y turnos
S.turn_start = () => seq(0.3, [[0, tone({ f0: 880, dur: 0.16, vol: 0.5, decay: 4 })], [0.09, tone({ f0: 1320, dur: 0.2, vol: 0.4, decay: 5 })]])
S.coin_flip = () => { const o = make(0.7); for (let i = 0; i < 3; i++) add(o, bell(2600 + i * 260, 0.22, 0.4, [1, 1.5, 2.2]), i * 0.14); add(o, noise({ dur: 0.35, mode: 'bp', c0: 1000, c1: 3500, q: 0.4, vol: 0.25, decay: 3 }), 0); return o }
S.coin_land = () => { const o = make(0.7); [[0, 1, 1], [0.16, 0.7, 0.8], [0.28, 0.45, 0.6], [0.36, 0.28, 1.2]].forEach(([t, g, r]) => add(o, bell(2300 * r, 0.22, 0.6 * g, [1, 1.5, 2.2, 3.6]), t)); add(o, tone({ f0: 180, f1: 120, dur: 0.08, vol: 0.5, decay: 6 }), 0); return o }
S.countdown = () => seq(0.14, [[0, tone({ f0: 1000, dur: 0.1, type: 'square', vol: 0.45, decay: 3 })]])
S.warning = () => seq(0.5, [[0, tone({ f0: 440, dur: 0.18, type: 'saw', vol: 0.45, decay: 2 })], [0.22, tone({ f0: 440, dur: 0.22, type: 'saw', vol: 0.45, decay: 2 })]])

// ───────────── Música (bucles; ambos con el MISMO tempo y duración, para poder fundir de uno a otro sin perder el compás) ─────────────
const BPM = 128, BARS = 6, STEP = 60 / BPM / 4 // semicorchea
const MLEN = BARS * 16 * STEP
const kick = () => seq(0.3, [[0, tone({ f0: 150, f1: 45, dur: 0.28, vol: 1, decay: 6, sr: MSR })]], MSR)
const snare = () => seq(0.2, [[0, noise({ dur: 0.17, mode: 'bp', c0: 2200, q: 0.5, vol: 0.8, decay: 5, sr: MSR })], [0, tone({ f0: 210, f1: 150, dur: 0.1, vol: 0.4, decay: 6, sr: MSR })]], MSR)
const hat = (v = 0.35) => noise({ dur: 0.04, mode: 'hp', c0: 5500, q: 0.5, vol: v, decay: 6, sr: MSR })
const note = (n, steps, type, vol, decay = 3) => tone({ f0: NOTE(n), dur: steps * STEP, type, vol, decay, sr: MSR })
// Armonía (la menor): Am · F · G · Em  ·  raíz del bajo por compás (6 compases: Am F G Em F E)
const ROOTS = [45, 41, 43, 40, 41, 40]

S.music_battle = () => {
  const m = make(MLEN, MSR)
  for (let b = 0; b < BARS; b++) {
    const t0 = b * 16 * STEP, r = ROOTS[b]
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * STEP
      if (s % 4 === 0) add(m, kick(), t, 0.9)
      if (s === 4 || s === 12) add(m, snare(), t, 0.7)
      if (s % 2 === 0) add(m, hat(s % 4 === 2 ? 0.4 : 0.22), t)
      if ([0, 3, 6, 8, 11, 14].includes(s)) add(m, note(r + (s === 8 ? 7 : s === 14 ? 12 : 0), 2, 'saw', 0.32, 4), t) // bajo sincopado
      const arp = [0, 7, 12, 15][(s >> 1) % 4] // arpegio del acorde (menor)
      if (s % 2 === 1) add(m, note(r + 24 + arp, 1.6, 'square', 0.12, 4), t)
    }
  }
  return m
}
S.music_tension = () => {
  const m = make(MLEN, MSR)
  for (let b = 0; b < BARS; b++) {
    const t0 = b * 16 * STEP, r = ROOTS[b]
    add(m, tone({ f0: NOTE(r - 12), dur: 16 * STEP, type: 'saw', vol: 0.3, decay: 0.4, vib: 0.01, vibHz: 4, sr: MSR }), t0) // pedal grave
    add(m, tone({ f0: NOTE(r + 12 + 6), dur: 16 * STEP, type: 'tri', vol: 0.12, decay: 0.3, vib: 0.02, vibHz: 7, sr: MSR }), t0) // tritono: inquietud
    add(m, tone({ f0: NOTE(r + 24 + 1), dur: 16 * STEP, type: 'sine', vol: 0.07, decay: 0.3, vib: 0.03, vibHz: 9, sr: MSR }), t0)
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * STEP
      if (s === 0 || s === 3 || s === 8 || s === 11) add(m, kick(), t, s === 0 || s === 8 ? 1 : 0.7) // «latido» doble por medio compás
      s % 2 === 0 && add(m, hat(0.12 + (b / BARS) * 0.18), t)
      if (b >= BARS - 2 && s % 2 === 1) add(m, hat(0.25), t)
    }
    if (b % 2 === 1) add(m, noise({ dur: 8 * STEP, mode: 'bp', c0: 400, c1: 3500, q: 0.4, vol: 0.2, a: 0.8, decay: -1, sr: MSR }), t0 + 8 * STEP) // riser
  }
  return m
}

// ───────────── Escritura WAV ─────────────
function toWav({ sr, d }) {
  let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
  const g = peak > 0 ? 0.89 / peak : 1, fade = Math.min(d.length, Math.floor(sr * 0.006))
  const buf = Buffer.alloc(44 + d.length * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + d.length * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(d.length * 2, 40)
  for (let i = 0; i < d.length; i++) {
    let v = d[i] * g; if (i < fade) v *= i / fade; const tail = d.length - 1 - i; if (tail < fade) v *= tail / fade // sin «clics» en los extremos
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2)
  }
  return buf
}

mkdirSync(path.join(OUT, 'music'), { recursive: true })
let bytes = 0
for (const [id, fn] of Object.entries(S)) {
  seed = 1234567 + [...id].reduce((a, c) => a + c.charCodeAt(0), 0) // semilla por sonido: añadir uno nuevo no cambia los demás
  const w = toWav(fn()); writeFileSync(path.join(OUT, id === 'music_battle' ? 'music' : '', `${id}.wav`), w); bytes += w.length
}
console.log(`${Object.keys(S).length} sonidos en ${path.relative(process.cwd(), OUT)} (${(bytes / 1024).toFixed(0)} KB)`)
