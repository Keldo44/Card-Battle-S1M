// ─────────────────────────────────────────────────────────────────────────────
// TURNO: reloj de inactividad y auto-paso. Módulo puro (sin React ni DOM).
//   · IDLE_MS sin hacer nada → cuenta atrás roja de COUNTDOWN_MS → el turno pasa solo.
//   · Sin ninguna jugada posible → pasa solo a los AUTOPASS_MS (lo justo para leer el aviso).
//   · El reloj NO forma parte del estado de partida (es hora de pared); el estado solo lleva `turnSeq`,
//     que numera los turnos y hace que un auto-paso repetido o atrasado no tenga efecto.
// ─────────────────────────────────────────────────────────────────────────────
import { getActive, handOf, canSwapPlayer, canUseItems, itemPlayable } from './index.js'
import { canAct } from './statusEffects.js'

export const TURN = {
  ENABLED: !(typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test'), // como la moneda: `session.clock` lo fuerza
  IDLE_MS: 30_000,
  COUNTDOWN_MS: 10_000,
  AUTOPASS_MS: 900,
}

/** ¿Puede hacer algo además de pasar? Atacar/defender/habilidad, cambiar de carta o usar un objeto. */
export function hasOptions(state, id) {
  if (state.pendingSwap) return true // elegir reemplazo es una decisión
  const p = state.players[id]
  if (!state.itemsOnly && canAct(getActive(p))) return true
  if (!state.itemsOnly && canSwapPlayer(p) && handOf(p).length > 0) return true
  return canUseItems(p) && p.items.some((i) => itemPlayable(p, i))
}

/** Qué se hace al agotarse el tiempo. Con una carta caída pendiente entra la del banquillo con más vida. */
export function timeoutAction(state, id) {
  const turnSeq = state.turnSeq ?? 0
  if (state.pendingSwap !== id) return { type: 'TIMEOUT', turnSeq, auto: true }
  const best = [...handOf(state.players[id])].sort((a, b) => b.hp - a.hp)[0]
  return best ? { type: 'SWAP', uid: best.uid, turnSeq, auto: true } : null
}
