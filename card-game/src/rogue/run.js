// ─────────────────────────────────────────────────────────────────────────────
// LÓGICA DE LA RUN (pura, sin React). Todo son funciones run → run nuevo (inmutable), así se prueban y se guardan fácil.
// Fases: start (elige personaje) → intro (anuncio del enemigo) → battle → rooms (elige estancia) → room (la haces) → intro … → won | lost
// Los enemigos y las ofertas salen de una semilla (run.seed + piso): el enemigo del piso N de una run siempre es el mismo.
// ─────────────────────────────────────────────────────────────────────────────
import { CHARACTERS, ITEMS } from '../data/cards.js'
import { CATALOG } from '../data/deck.js'
import { getTypeMod } from '../data/types.js'
import { FLOORS, BOSSES, FLOOR_NAMES, MAX_CHARS, MAX_POWERS, PERKS, ROOMS, UPGRADES, RARITY, rarityOf } from '../data/rogue.js'
import { TEAM_SIZE, START_ITEMS } from '../engine/team.js'

// ── Aleatoriedad con semilla ──
export function rngOf(seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const pickN = (rng, list, n) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a.slice(0, n) }
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

// ── Tablas de dificultad por piso (1..15) ──
export const ENEMY_CHARS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10, 10]  // el piso 1 es UNA sola carta
const ENEMY_ITEMS = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5]
const ENEMY_AI = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4]               // grados de IA (engine/ai.js)
/** Mejoras de FORJA que reparte el enemigo entre sus cartas en cada piso (los pisos 1–2 no llevan ninguna). Sale de la semilla: siempre las mismas. */
export const ENEMY_FORGES = [0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 9, 11]

// Personajes ordenados por rank (≈ calidad); un diseño por personaje (las variantes «-1» comparten base)
const uniq = (list) => { const s = new Set(); return list.filter((c) => !s.has(c.base ?? c.id) && s.add(c.base ?? c.id)) }
const byRank = () => uniq([...CHARACTERS].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id)))

/** n personajes distintos con calidad en torno a t (0 = los más flojos, 1 = los mejores). */
function charsAround(rng, t, n, bias = 0) {
  const all = byRank(), N = all.length
  const centre = clamp(t + bias, 0, 1) * (N - 1)
  let lo = Math.max(0, Math.round(centre - 0.28 * N)), hi = Math.min(N, Math.round(centre + 0.2 * N) + 1)
  while (hi - lo < n + 2 && (lo > 0 || hi < N)) { lo = Math.max(0, lo - 1); hi = Math.min(N, hi + 1) }
  return pickN(rng, all.slice(lo, hi), n).map((c) => c.id)
}
/** n personajes al azar entre los `top` más flojos por estadísticas (los primeros enemigos de la run). */
function weakest(rng, n, top, avoid) {
  const power = (c) => c.attack * 2 + c.hp * 0.5
  const pool = [...uniq(CHARACTERS)].sort((a, b) => power(a) - power(b)).slice(0, top)
  const fair = pool.filter((c) => !avoid || getTypeMod(c.type, avoid) <= 0) // nunca con ventaja de tipo sobre tu personaje inicial
  return pickN(rng, fair.length >= n ? fair : pool, n).map((c) => c.id)
}
const tOf = (floor) => clamp((floor - 1) / (FLOORS - 1), 0, 1)

// ── Enemigos ──
/** Mejora del enemigo: ninguna en los pisos 1–2; después UNA, más fuerte con el piso y un escalón más en los jefes. */
export function enemyMod(floor, rng) {
  if (floor < 3) return null
  const base = floor <= 5 ? 1 : floor <= 9 ? 2 : 3, tier = Math.min(3, base + (BOSSES.includes(floor) && floor < 15 ? 1 : 0))
  const boss = BOSSES.includes(floor), low = boss ? tier : Math.max(1, tier - 1) // los jefes siempre llevan una mejora del escalón más alto
  const pool = Object.entries(PERKS).filter(([, p]) => !p.playerOnly && p.tier <= tier && p.tier >= low).map(([k]) => k)
  return pickN(rng, pool, 1)[0]
}

/**
 * Reparte las mejoras de Forja del enemigo (ENEMY_FORGES[piso]) entre sus cartas, favoreciendo a las más fuertes (salen primero).
 * Pisos bajos: solo stats; desde el 5, también poderes; ✨ Segunda oportunidad solo desde el 10 (como mucho 1 carta, 2 en el jefe final).
 * → [{ id, atk, hp, powers[] }] (mismo orden que `ids`).
 */
export function enemyEntries(rng, floor, ids) {
  const out = ids.map((id) => ({ id, atk: 0, hp: 0, powers: [] }))
  const budget = ENEMY_FORGES[floor - 1] || 0
  const stat = Object.entries(UPGRADES).filter(([, u]) => u.mods && (u.minFloor || 0) <= floor && !(u.mods.atk < 0 && floor < 8)).map(([k]) => k)
  const pow = Object.entries(UPGRADES).filter(([, u]) => u.power && u.rarity !== 'legendary' && (u.minFloor || 0) <= floor && floor >= 5).map(([k]) => k)
  let legends = 0
  for (let i = 0; i < budget && out.length; i++) {
    const e = out[Math.floor(rng() * rng() * out.length)] // sesgo hacia las primeras (más fuertes)
    const legend = floor >= 10 && legends < (floor >= 15 ? 2 : 1) && !e.powers.includes('segunda_oportunidad') && rng() < 0.35
    const wantPower = pow.length && e.powers.length < MAX_POWERS && rng() < (floor >= 8 ? 0.45 : 0.3)
    if (legend && e.powers.length < MAX_POWERS) { e.powers.push('segunda_oportunidad'); legends++; continue }
    const choices = wantPower ? pow.filter((k) => !e.powers.includes(UPGRADES[k].power)) : []
    const k = choices.length ? choices[Math.floor(rng() * choices.length)] : stat[Math.floor(rng() * stat.length)], u = UPGRADES[k]
    if (u.power) e.powers.push(u.power); else { e.atk += u.mods.atk || 0; e.hp += u.mods.hp || 0 }
  }
  return out
}

/** El combate del piso `floor` (1..15) de esta run. Siempre igual para la misma semilla. */
/** opts.avoid: tipo de tu personaje inicial (los pisos 1–2 no llevan enemigos que le ganen por tipo). */
export function encounterAt(seed, floor, { avoid } = {}) {
  const rng = rngOf(seed * 31 + floor * 7919)
  const n = ENEMY_CHARS[floor - 1], t = tOf(floor)
  const bias = floor <= 4 ? 0 : (floor - 4) * 0.02                   // cuanto más avanzas, más por encima de la media salen sus cartas
  let ids = floor <= 2 ? weakest(rng, n, floor <= 1 ? 10 : 14, avoid) : charsAround(rng, t, n, bias) // pisos 1–2: los más flojos
  if (BOSSES.includes(floor) && floor >= 5) { // los jefes llevan un AS: una de las 6 cartas de más rango, sustituyendo a la más floja
    const rank0 = (id) => CATALOG.get(id).rank, ace = pickN(rng, byRank().slice(-6).map((c) => c.id).filter((id) => !ids.includes(id)), 1)[0]
    if (ace) { const weakestId = [...ids].sort((a, b) => rank0(a) - rank0(b))[0]; ids = ids.map((id) => (id === weakestId ? ace : id)) }
  }
  const rank = (id) => CATALOG.get(id).rank
  const sorted = [...ids].sort((a, b) => rank(b) - rank(a))          // el más fuerte sale primero
  const entries = enemyEntries(rng, floor, sorted)                    // sus cartas, ya FORJADAS según el piso
  const items = pickN(rng, ITEMS.map((i) => i.id), ENEMY_ITEMS[floor - 1])
  const mod = enemyMod(floor, rng)
  return {
    floor, name: FLOOR_NAMES[floor - 1], boss: BOSSES.includes(floor), ai: ENEMY_AI[floor - 1], mod,
    chars: sorted, items, entries, forges: entries.reduce((n, e) => n + (e.atk || e.hp ? 1 : 0) + (e.powers?.length || 0), 0),
    spec: { fixed: { team: entries.slice(0, TEAM_SIZE), items: items.slice(0, START_ITEMS), deck: [...entries.slice(TEAM_SIZE), ...items.slice(START_ITEMS)], perks: mod ? [mod] : [] } },
  }
}
export const encounter = (run) => encounterAt(run.seed, run.floor + 1, { avoid: CATALOG.get(run.starter)?.type })

// ── Tu mazo de run → especificación para el motor ──
export function playerSpec(run) {
  const hand = START_ITEMS + (run.perks.includes('mochila') ? 1 : 0)
  return { fixed: { team: run.roster.slice(0, TEAM_SIZE), items: run.items.slice(0, hand), deck: [...run.roster.slice(TEAM_SIZE), ...run.items.slice(hand)], perks: run.perks } }
}

// ── Estado de la run ──
const entry = (run, id) => ({ entry: { uid: `r${run.nextUid}`, id, atk: 0, hp: 0, powers: [] }, nextUid: run.nextUid + 1 })
const home = (run, patch = {}) => ({ ...run, ...patch, phase: 'intro', room: null, offers: null })

export function newRun(seed = (Date.now() >>> 0) ^ Math.floor(Math.random() * 1e9)) {
  const rng = rngOf(seed), all = byRank(), pool = all.slice(Math.floor(all.length * 0.4), Math.ceil(all.length * 0.8)) // gama media: más fuertes que los primeros enemigos
  const start = ['A', 'V', 'F'].map((ty) => pickN(rng, pool.filter((c) => c.type === ty), 1)[0]).filter(Boolean).map((c) => c.id)
  return { v: 1, seed, phase: 'start', floor: 0, starter: null, roster: [], items: [], perks: [], nextUid: 1, startOffers: start, offers: null, room: null, foeChars: [] }
}

/** Fase «start»: eliges 1 de los 3 personajes iniciales; empiezas con 2 objetos. */
export function chooseStarter(run, id) {
  if (run.phase !== 'start' || !run.startOffers.includes(id)) return run
  const { entry: e, nextUid } = entry(run, id)
  return home(run, { starter: id, roster: [e], nextUid, items: pickN(rngOf(run.seed + 99), ITEMS.map((i) => i.id), 2), startOffers: [] })
}
export const startBattle = (run) => (run.phase === 'intro' ? { ...run, phase: 'battle' } : run)
/** Victoria: sube el piso; tras el piso 15 la run está ganada; si no, a elegir estancia. */
export function winBattle(run) {
  if (run.phase !== 'battle') return run
  const floor = run.floor + 1
  const foeChars = [...new Set(encounter(run).chars)].slice(0, 6) // las cartas del rival que acabas de vencer: la Forja te deja quedarte con una y mejorarla
  return floor >= FLOORS ? { ...run, floor, phase: 'won', foeChars } : { ...run, floor, phase: 'rooms', foeChars, offers: roomOffers({ ...run, floor }) }
}
export const loseRun = (run) => (run.phase === 'won' || run.phase === 'lost' ? run : { ...run, phase: 'lost' })

// ── Estancias ──
const ownedPowersFull = (e) => (e.powers || []).length >= MAX_POWERS
function available(run, kind) {
  const chars = run.roster.length
  switch (kind) {
    case 'draft': return chars < MAX_CHARS
    case 'twins': return chars < MAX_CHARS
    case 'purge': return chars > 1 || run.items.length > 0
    case 'trade': return chars > 0
    case 'forge': return chars > 0
    case 'shrine': return run.floor >= 2 && Object.entries(PERKS).some(([k]) => !run.perks.includes(k))
    case 'loot': return true
    default: return false
  }
}
/** 3 estancias distintas a elegir. Una está garantizada (Reclutamiento los primeros pisos; luego Forja/Reclutamiento alternando). */
export function roomOffers(run) {
  const rng = rngOf(run.seed * 17 + run.floor * 131)
  const first = run.floor <= 4 ? 'draft' : run.floor % 2 ? 'forge' : 'draft'
  const kinds = Object.keys(ROOMS).filter((k) => available(run, k))
  const must = available(run, first) ? first : kinds[0]
  return [must, ...pickN(rng, kinds.filter((k) => k !== must), 2)]
}

const offerSize = (run) => 3 + (run.perks.includes('ojo') ? 1 : 0) // «Ojo de reclutador»: 4 opciones en vez de 3
/** Sorteo SIN repetición con pesos: cada elemento pesa la probabilidad (%) de su rareza, así que lo común sale mucho más que lo legendario. */
export function pickWeighted(rng, keys, weightOf, n) {
  const pool = [...keys], out = []
  while (out.length < n && pool.length) {
    const total = pool.reduce((t, k) => t + weightOf(k), 0)
    let r = rng() * total, i = 0
    for (; i < pool.length - 1; i++) { r -= weightOf(pool[i]); if (r < 0) break }
    out.push(pool.splice(i, 1)[0])
  }
  return out
}
function perkChoices(run, rng, n = 3) {
  const maxTier = run.floor <= 4 ? 2 : 3
  const pool = Object.entries(PERKS).filter(([k, p]) => !run.perks.includes(k) && p.tier <= maxTier).map(([k]) => k)
  const keys = pool.length >= n ? pool : Object.keys(PERKS).filter((k) => !run.perks.includes(k))
  return pickWeighted(rng, keys, (k) => RARITY[rarityOf(PERKS[k])].w, n)
}
/** Ofertas de la Forja: siempre una mejora de stats común/rara y el resto sorteado por rareza (50 % común · 30 % rara · 15 % épica · 5 % legendaria) entre lo disponible en este piso. */
function forgeOptions(run, rng, n) {
  const floor = run.floor + 1
  const ok = Object.keys(UPGRADES).filter((k) => (UPGRADES[k].minFloor || 0) <= floor)
  const w = (k) => RARITY[rarityOf(UPGRADES[k])].w
  const stat = pickWeighted(rng, ok.filter((k) => UPGRADES[k].mods && rarityOf(UPGRADES[k]) !== 'epic'), w, 1)
  return [...stat, ...pickWeighted(rng, ok.filter((k) => !stat.includes(k)), w, n - 1)]
}

/** Entra en una de las estancias ofrecidas y genera sus opciones. */
export function enterRoom(run, kind) {
  if (run.phase !== 'rooms' || !run.offers?.includes(kind)) return run
  const rng = rngOf(run.seed * 977 + run.floor * 53 + Object.keys(ROOMS).indexOf(kind))
  const t = tOf(run.floor + 1), n = offerSize(run)
  let options = null, extra = {}
  if (kind === 'draft') options = charsAround(rng, t, n, 0.05)
  if (kind === 'loot') options = pickN(rng, ITEMS.map((i) => i.id), n)
  if (kind === 'shrine') options = perkChoices(run, rng, n)
  if (kind === 'forge') {
    options = forgeOptions(run, rng, n)
    extra = { uses: run.perks.includes('yunque') ? 2 : 1, foes: run.roster.length < MAX_CHARS ? (run.foeChars || []) : [] } // «Forja rival»: también puedes forjar (y quedarte) una carta del rival vencido
  }
  return { ...run, phase: 'room', room: { kind, options, source: null, ...extra } }
}
export const leaveRoom = (run) => (run.phase === 'room' ? home(run) : run)

const inRoom = (run, kind) => run.phase === 'room' && run.room?.kind === kind
const mapEntry = (run, uid, fn) => run.roster.map((e) => (e.uid === uid ? fn(e) : e))

export function draftPick(run, id) {
  if (!inRoom(run, 'draft') || !run.room.options.includes(id) || run.roster.length >= MAX_CHARS) return run
  const { entry: e, nextUid } = entry(run, id)
  return home(run, { roster: [...run.roster, e], nextUid })
}
export function lootPick(run, id) {
  return inRoom(run, 'loot') && run.room.options.includes(id) ? home(run, { items: [...run.items, id] }) : run
}
export function shrinePick(run, perk) {
  return inRoom(run, 'shrine') && run.room.options.includes(perk) && !run.perks.includes(perk) ? home(run, { perks: [...run.perks, perk] }) : run
}
/** ¿Puede esta carta recibir esta mejora? (los poderes: máx. 2 por carta y sin repetir) */
export function canForge(e, upgrade) {
  const u = UPGRADES[upgrade]
  return !!u && (!u.power || (!ownedPowersFull(e) && !(e.powers || []).includes(u.power)))
}
/** Mejora aplicada a una entrada (stats o poder). */
export const upgraded = (e, u) => ({ ...e, atk: e.atk + (u.mods?.atk || 0), hp: e.hp + (u.mods?.hp || 0), powers: u.power ? [...(e.powers || []), u.power] : [...(e.powers || [])] })
export const FOE_PREFIX = 'foe:'
/**
 * Forja. `uid` = una carta de tu mazo, o `foe:<id>` = una carta del RIVAL vencido: se queda en tu mazo (sin mejoras previas) y recibe la mejora.
 * Con «Yunque doble» la estancia admite 2 mejoras seguidas (no se repite la misma).
 */
export function forgeApply(run, upgrade, uid) {
  const u = UPGRADES[upgrade]
  if (!inRoom(run, 'forge') || !u || !run.room.options.includes(upgrade)) return run
  let roster = run.roster, nextUid = run.nextUid, foes = run.room.foes || []
  if (String(uid).startsWith(FOE_PREFIX)) {
    const id = uid.slice(FOE_PREFIX.length)
    if (!foes.includes(id) || roster.length >= MAX_CHARS || !CATALOG.has(id)) return run
    const fresh = { uid: `r${nextUid}`, id, atk: 0, hp: 0, powers: [] }
    if (!canForge(fresh, upgrade)) return run
    roster = [...roster, upgraded(fresh, u)]; nextUid += 1; foes = foes.filter((f) => f !== id)
  } else {
    const e = run.roster.find((x) => x.uid === uid)
    if (!e || !canForge(e, upgrade)) return run
    roster = mapEntry(run, uid, (x) => upgraded(x, u))
  }
  const uses = run.room.uses || 1
  if (uses > 1) return { ...run, roster, nextUid, room: { ...run.room, uses: uses - 1, options: run.room.options.filter((k) => k !== upgrade), foes: roster.length < MAX_CHARS ? foes : [] } }
  return home(run, { roster, nextUid })
}
export function twinsApply(run, uid) {
  const i = run.roster.findIndex((x) => x.uid === uid)
  if (!inRoom(run, 'twins') || i < 0 || run.roster.length >= MAX_CHARS) return run
  const copy = { ...run.roster[i], powers: [...(run.roster[i].powers || [])], uid: `r${run.nextUid}` }
  return home(run, { roster: [...run.roster.slice(0, i + 1), copy, ...run.roster.slice(i + 1)], nextUid: run.nextUid + 1 })
}
/** target: { char: uid } | { item: índice }. Nunca puedes quedarte sin personajes. */
export function purgeApply(run, target) {
  if (!inRoom(run, 'purge')) return run
  if (target?.char != null) {
    if (run.roster.length <= 1 || !run.roster.some((x) => x.uid === target.char)) return run
    return home(run, { roster: run.roster.filter((x) => x.uid !== target.char) })
  }
  if (Number.isInteger(target?.item) && target.item >= 0 && target.item < run.items.length) return home(run, { items: run.items.filter((_, i) => i !== target.item) })
  return run
}
/** Trueque, paso 1: eliges la carta que entregas → se generan 3 opciones de rank parecido o superior. */
export function tradeChoose(run, uid) {
  const e = run.roster.find((x) => x.uid === uid)
  if (!inRoom(run, 'trade') || !e) return run
  const rng = rngOf(run.seed * 313 + run.floor * 19 + e.uid.length), all = byRank(), src = CATALOG.get(e.id).rank
  const better = all.filter((c) => c.rank >= src - 0.1 && c.id !== e.id)
  return { ...run, room: { ...run.room, source: uid, options: pickN(rng, better.length >= 3 ? better : all, 3).map((c) => c.id) } }
}
/** Trueque, paso 2: la carta nueva ocupa su lugar (sin las mejoras de la anterior). */
export function tradePick(run, id) {
  if (!inRoom(run, 'trade') || !run.room.source || !run.room.options?.includes(id)) return run
  const { entry: e, nextUid } = entry(run, id)
  return home(run, { roster: run.roster.map((x) => (x.uid === run.room.source ? e : x)), nextUid })
}

// ── Guardado: en la BASE DE DATOS (profile.state.rogue_save / rogue_best; se escriben con client.saveState). Aquí solo se sanea lo leído. ──
const PHASES = ['start', 'intro', 'battle', 'rooms', 'room', 'won', 'lost']
/** Partida guardada (profile.state.rogue_save) → run válida | null. */
export function loadRun(r) {
  try {
    if (!r || r.v !== 1 || !PHASES.includes(r.phase) || !Array.isArray(r.roster) || !Array.isArray(r.items) || !Array.isArray(r.perks)) return null
    return r.phase === 'battle' ? { ...r, phase: 'intro' } : r // recargar en mitad de un combate te devuelve a su presentación
  } catch { return null }
}
/** Mejor piso (profile.state.rogue_best). */
export const loadBest = (state) => Math.max(0, Math.floor(Number(state?.rogue_best)) || 0)
