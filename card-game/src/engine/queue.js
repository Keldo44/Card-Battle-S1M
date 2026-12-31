// ─────────────────────────────────────────────────────────────────────────────
// COLA / PRESELECCIÓN DE ACCIÓN («game feel»). Puro y sin React: lo usa hooks/useGameEngine.js y lo prueban los tests.
//
// IDEA: no hace falta esperar a que llegue tu turno (o a que acabe la animación anterior, p. ej. con dos acciones seguidas) para decidir. Puedes abrir el menú
// de tu carta y elegir; la acción queda GUARDADA (en cola) y se ejecuta sola en cuanto el motor te da la mano. Mientras no se ejecute puedes volver a abrir el menú y
// CAMBIARLA o cancelarla… hasta el margen de seguridad QUEUE_LOCK_MS.
//
// MARGEN DE BLOQUEO (QUEUE_LOCK_MS = 250 ms): en los últimos 250 ms antes de que la animación en curso termine y la acción guardada se ejecute, ya NO se puede
// modificar ni cancelar (solo se puede guardar una si no había ninguna). Por qué 250 ms:
//   · un clic/toque humano tarda ~100–200 ms desde que decides hasta que el navegador lo entrega, y React necesita 1–2 fotogramas (≈ 16–32 ms) para confirmarlo;
//     con 250 ms todo cambio «aceptado» ya está en el estado cuando la máquina toma la acción, y todo lo posterior se rechaza limpio (no a medias);
//   · online, además, la acción viaja por la red al ejecutarse; congelar la elección 250 ms antes evita que un cambio de última hora compita con la instrucción
//     que ya está en camino (carrera entre «lo que ve el usuario» y «lo que ejecuta la máquina»);
//   · es corto (≈ un parpadeo largo) para no recortar la sensación de poder corregirte, y menor que la animación más corta tras la que puede tocarte (600 ms).
// Se cambia en UNA línea (esta constante) o por partida con la opción `lockMs` de useGameEngine.
// ─────────────────────────────────────────────────────────────────────────────
import { getActive, handOf, swapBlock, canUseItems, itemPlayable } from './index.js'
import { canAct } from './statusEffects.js'
import { getUseAbility } from './abilities.js'

export const QUEUE_LOCK_MS = 250

/** Tipo de acción del motor → id de la opción de los menús de acciones (para resaltar la que está en cola). */
export const OPTION_OF = { ATTACK: 'attack', DEFEND: 'defend', ITEM: 'item', SWAP: 'swap', ABILITY: 'ability', PASS: 'pass' }

const NAMES = { ATTACK: ['⚔', 'Atacar'], DEFEND: ['🛡', 'Defender'], ABILITY: ['✨', 'Habilidad'], ITEM: ['🎒', 'Objeto'], SWAP: ['⇄', 'Cambiar'], PASS: ['⏭', 'Pasar'] }

/** Icono y texto cortos de una acción para la etiqueta «En cola». Objeto/cambio incluyen el nombre de la carta. */
export function describeAction(state, side, action) {
  const [icon, base] = NAMES[action.type] ?? ['•', action.type], p = state.players[side]
  const card = action.type === 'ITEM' ? p.items.find((c) => c.uid === action.uid) : action.type === 'SWAP' ? p.team.find((c) => c.uid === action.uid) : null
  return { icon, label: card ? `${base}: ${card.name}` : base }
}

/**
 * ¿Es posible esta acción para `side` con el estado ACTUAL, suponiendo que le tocase ya? → null (sí) | motivo (texto para el jugador).
 * Se usa al guardarla y otra vez justo antes de ejecutarla (el rival pudo aturdirte, quitarte el objeto…).
 */
export function validateAction(state, side, action) {
  if (!state || state.winner) return 'La partida ha terminado.'
  const p = state.players[side], me = getActive(p)
  if (!me) return 'No tienes carta en el campo.'
  const cant = !canAct(me) || state.itemsOnly
  switch (action.type) {
    case 'ATTACK': case 'DEFEND': return cant ? 'Tu carta no puede actuar.' : null
    case 'ABILITY': return cant ? 'Tu carta no puede actuar.' : !getUseAbility(me) ? 'Tu carta no tiene habilidad activa.' : me.abilityUsed ? 'Ya usaste su habilidad.' : null
    case 'PASS': return null
    case 'ITEM': {
      const it = p.items.find((c) => c.uid === action.uid)
      if (!it) return 'Ese objeto ya no está en tu mano.'
      if (!canUseItems(p)) return (p.noItems || 0) > 0 ? 'Estás lleno: sin objetos este turno.' : 'No puedes usar objetos ahora.'
      return itemPlayable(p, it) ? null : p.guardUid ? 'Ya tienes un protector en el campo.' : 'Necesitas al menos un personaje en la mano.'
    }
    case 'SWAP': {
      if (!handOf(p).some((c) => c.uid === action.uid)) return 'Ese personaje ya no está en tu mano.'
      if (state.itemsOnly) return 'Solo puedes usar objetos.'
      const b = swapBlock(p); return b === 'hp' ? 'Necesitas más de la mitad de vida para cambiar.' : b === 'locked' ? 'Tu carta no puede cambiar ahora.' : null
    }
    default: return 'Acción desconocida.'
  }
}
