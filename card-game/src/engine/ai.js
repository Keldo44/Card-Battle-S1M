import { getActive, handOf, canSwapPlayer, canUseItems } from './index.js'
import { canAct } from './statusEffects.js'
import { getUseAbility } from './abilities.js'
import { getItemEffect } from './items.js'
import { computeDamage } from './combat.js'
import { getTypeMod } from '../data/types.js'

// Grados de IA (Survival, data/survival.js → AI_TIERS). Probabilidades por turno:
//   mistake  → hace algo inútil (defender sin necesidad / atacar a ciegas) en vez de pensar
//   ability · item · swap → usa la habilidad / un objeto / cambia por ventaja de tipo, si es razonable
//   guard    → se defiende cuando ve que el próximo golpe la matará (solo si lethal)
//   lethal   → remata si su ataque mata; se cubre si el golpe rival la mata; elige el mejor relevo por tipo y fuerza
//   smartIn  → relevo inteligente al caer una carta (si no, al azar)
// El grado 2 («Normal») conserva el comportamiento original de la IA.
const TIERS = [
  { mistake: 0.35, ability: 0.2, item: 0.15, swap: 0,    low: 0,   guard: 0,   lethal: false, smartIn: false },
  { mistake: 0.15, ability: 0.5, item: 0.3,  swap: 0.15, low: 0.15, guard: 0,  lethal: false, smartIn: true },
  { mistake: 0,    ability: 0.7, item: 0.4,  swap: 0.35, low: 0.3, guard: 0,   lethal: false, smartIn: true },
  { mistake: 0,    ability: 0.9, item: 0.5,  swap: 0.6,  low: 0.5, guard: 0.8, lethal: true,  smartIn: true },
  { mistake: 0,    ability: 1,   item: 0.6,  swap: 0.85, low: 0.7, guard: 1,   lethal: true,  smartIn: true },
]

/** Devuelve una acción SIEMPRE válida. level: 0..4 (por defecto 2 = «Normal»). */
export function aiPick(state, side = 'p2', level = 2) {
  const T = TIERS[Math.max(0, Math.min(TIERS.length - 1, level | 0))]
  const foeId = side === 'p2' ? 'p1' : 'p2'
  const me = state.players[side], foe = state.players[foeId]
  const target = getActive(foe), active = getActive(me)
  const bench = handOf(me)
  const score = (c) => getTypeMod(c.type, target.type) * 10 + (T.lethal ? c.attack + c.hp / 4 : 0)
  const best = [...bench].sort((a, b) => score(b) - score(a))[0]
  if (state.pendingSwap === side) return { type: 'SWAP', uid: (T.smartIn ? best : bench[Math.floor(Math.random() * bench.length)]).uid }

  const ctx = { me, foe, flags: state.flags[side] }
  const usable = canUseItems(me) ? me.items.filter((i) => getItemEffect(i.effect)?.aiOk?.(active, target, ctx) ?? true) : []
  if (state.itemsOnly) return usable.length ? { type: 'ITEM', uid: usable[0].uid } : { type: 'PASS' }
  if (!canAct(active)) {
    if (usable.length && Math.random() < 0.6) return { type: 'ITEM', uid: usable[0].uid }
    return best && canSwapPlayer(me) && Math.random() < 0.5 ? { type: 'SWAP', uid: best.uid } : { type: 'PASS' }
  }
  // Freno anti-bucle: si ya se ha defendido 2 veces en los últimos turnos (el rival le hace 0 al defender), toca atacar
  const tired = state.log.slice(0, 6).filter((l) => l.startsWith(`${active.name} se defiende`)).length >= 2
  if (Math.random() < T.mistake) return { type: Math.random() < 0.5 ? 'DEFEND' : 'ATTACK' }

  if (T.lethal) {
    const fixed = active.statuses.find((s) => s.id === 'atk_fixed')
    const mine = computeDamage(active, target, { hand: bench, lighter: !!state.flags[side].lighter, typeBonus: me.perks?.includes('estratega') ? 1 : 0 }, fixed ? { fixed: fixed.value } : {}).damage
    if (mine >= target.hp) return { type: 'ATTACK' } // remata
    const incoming = computeDamage(target, active, { hand: handOf(foe), lighter: !!state.flags[foeId].lighter, typeBonus: foe.perks?.includes('estratega') ? 1 : 0 }, {}).damage
    if (incoming >= active.hp && Math.floor(incoming / 2) < active.hp && !tired && Math.random() < T.guard) return { type: 'DEFEND' }
  }
  // La habilidad es un efecto previo (no gasta turno): se activa primero y luego se elige la acción
  const def = getUseAbility(active)
  if (def && !active.abilityUsed && (def.aiOk?.(active, target, ctx) ?? true) && Math.random() < T.ability) return { type: 'ABILITY' }
  if (usable.length && Math.random() < T.item) return { type: 'ITEM', uid: usable[Math.floor(Math.random() * usable.length)].uid }
  // Cambiar descarta la carta: solo si tiene desventaja de tipo y el cambio es claramente mejor
  if (best && canSwapPlayer(me) && getTypeMod(active.type, target.type) < 0 && getTypeMod(best.type, target.type) > 0 && Math.random() < T.swap)
    return { type: 'SWAP', uid: best.uid }
  if (active.hp <= active.maxHp * 0.3 && !tired && Math.random() < T.low) return { type: 'DEFEND' }
  return { type: 'ATTACK' }
}
