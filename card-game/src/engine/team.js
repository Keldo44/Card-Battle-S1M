import { CHARACTERS, ITEMS } from '../data/cards.js'
import { CATALOG } from '../data/deck.js'
import { applyEntry, applyPerks, applyTeamPerks } from '../data/rogue.js'
let n = 0
export const TEAM_SIZE = 5       // personajes en la mano/banquillo al empezar (+1 en el campo = el primero)
export const DECK_CHARS = 10     // personajes en el mazo
export const START_ITEMS = 3     // objetos en la mano al empezar
export const DECK_ITEMS = 8      // objetos en el mazo
const uid = (tpl) => `${tpl.id}#${++n}`
export const instantiate = (tpl) => ({ ...tpl, kind: 'creature', uid: uid(tpl), maxHp: tpl.hp,
  statuses: [], equipment: [], abilityUsed: false, passiveUsed: false, lastDamage: 0, fainted: false })
export const instantiateItem = (tpl) => ({ ...tpl, kind: 'item', uid: uid(tpl) })
export const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] } return r }
/** Un solo diseño por personaje (las variantes «-1» comparten `base`). */
const uniqueByBase = (cards) => { const seen = new Set(); return cards.filter((c) => !seen.has(c.base) && seen.add(c.base)) }

/** Pasiva "¿Quién es Xavier?": +4 HP (una vez) si hay una carta de Xavier en el equipo. Se reaplica al robar/robar al rival. */
export function applyTeamPassives(team) {
  if (!team.some((c) => c.name.startsWith('Xavier'))) return team
  return team.map((c) => (c.ability === 'quien_es_xavier' && !c.xavierBoost ? { ...c, xavierBoost: true, maxHp: c.maxHp + 4, hp: c.hp + 4 } : c))
}

/**
 * Mazo FIJO (enemigos de Campaña y combates de Rogue): mismas cartas en el mismo orden, sin barajar.
 * spec = { team, items, deck, perks? }. Cada elemento es un id ('15') o, en Rogue, una entrada { id, atk, hp, powers } con las mejoras de la Forja.
 * perks = mejoras de run del bando (data/rogue.js): las de tipo `card` se aplican aquí a cada personaje; el resto las lee el motor.
 */
function buildFixed({ team = [], items = [], deck = [], perks = [] }) {
  const mk = (e) => {
    const en = typeof e === 'string' ? { id: e } : e, t = CATALOG.get(en.id)
    if (!t) return null
    return t.kind === 'item' ? instantiateItem(t) : applyPerks(applyEntry(instantiate(t), en), perks)
  }
  const chars = team.map(mk).filter(Boolean), hand = items.map(mk).filter(Boolean), rest = deck.map(mk).filter(Boolean)
  if (!chars.length) { const i = rest.findIndex((c) => c.kind === 'creature'); if (i < 0) return null; chars.push(...rest.splice(i, 1)) } // (falta alguna imagen del catálogo)
  return { team: applyTeamPassives(applyTeamPerks(chars, perks)), items: hand, deck: rest, perks }
}

/** Mazo del jugador (constructor de mazos): cada unidad es una carta distinta (uid propio). Personajes → equipo/mazo; objetos → mano de objetos/mazo. */
function buildFromCounts(counts) {
  const chars = [], items = []
  for (const [id, n] of Object.entries(counts)) {
    const tpl = CATALOG.get(id)
    for (let i = 0; tpl && i < n; i++) (tpl.kind === 'item' ? items.push(instantiateItem(tpl)) : chars.push(instantiate(tpl)))
  }
  if (!chars.length) return null
  const c = shuffle(chars), it = shuffle(items)
  return { team: applyTeamPassives(c.slice(0, TEAM_SIZE)), deck: shuffle([...c.slice(TEAM_SIZE), ...it.slice(START_ITEMS)]), items: it.slice(0, START_ITEMS) }
}

/**
 * Equipo inicial + objetos en mano + mazo (mezcla de personajes y objetos; las cartas del mazo están boca abajo).
 * `counts` = mazo del constructor ({ idCarta: unidades }); sin él, mazo aleatorio.
 */
export function buildPlayerCards(counts = null) {
  if (counts?.fixed) { const f = buildFixed(counts.fixed); if (f) return f }
  const custom = counts && buildFromCounts(counts)
  if (custom) return custom
  const chars = uniqueByBase(shuffle(CHARACTERS)).map(instantiate)
  const items = shuffle(ITEMS).map(instantiateItem)
  const team = applyTeamPassives(chars.slice(0, TEAM_SIZE))
  const deck = shuffle([...chars.slice(TEAM_SIZE, TEAM_SIZE + DECK_CHARS), ...items.slice(START_ITEMS, START_ITEMS + DECK_ITEMS)])
  return { team, deck, items: items.slice(0, START_ITEMS) }
}
