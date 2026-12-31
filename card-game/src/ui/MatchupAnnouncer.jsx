import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { getTypeMod } from '../data/types.js'
import { Z } from './layers.js'
import { EFFICACY } from '../data/efficacy.js'
import { flashCards } from './efficacyFlash.jsx'

// ─────────────────────────────────────────────────────────────────────────────
// AVISO DE EFICACIA («Supereficaz» / «Débil»). Un único componente para PC y móvil.
//   · SIEMPRE desde TU punto de vista: tu carta activa contra la activa del rival.
//       tu tipo vence al suyo → «Supereficaz» · el suyo vence al tuyo → «Débil» · ninguno vence al otro → «Neutro» (ver MATCHUP.SHOW_NEUTRAL).
//   · Se dice cada vez que cambia la pareja de cartas en el campo (sale un personaje tuyo o del rival).
//   · Al empezar la pelea ESPERA: mientras `hold` sea true (cara o cruz, tutorial, partida sin sincronizar) no dice nada,
//     y en cuanto se libera avisa del enfrentamiento que haya en ese momento.
//   · Va en un portal sobre <body> (ningún contexto de apilamiento del tablero ni la mano lo pueden tapar) y no captura toques.
// ─────────────────────────────────────────────────────────────────────────────
// DELAY_MS: pausa hasta que la carta nueva se ve en el campo · SHOW_MS: tiempo en pantalla (antes de la salida rápida)
// SHOW_NEUTRAL: también avisa cuando NINGUNO de los dos tipos vence al otro (mismo tipo). Con false, ese cruce no dice nada.
//   (Al empezar la campaña es muy habitual que el primer cruce sea neutro: sin este aviso parecería que «no ha salido».)
export const MATCHUP = { DELAY_MS: 380, SHOW_MS: 1250, SHOW_NEUTRAL: true }

const LOOK = {
  strong: { text: 'Supereficaz', ...EFFICACY.strong, from: -1 }, // entra por la izquierda
  weak: { text: 'Débil', ...EFFICACY.weak, from: 1 },           // entra por la derecha
  neutral: { text: 'Neutro', ...EFFICACY.neutral, from: -1 },        // gris, sin ventaja ni desventaja
}
// Rayo en zigzag de lado a lado (viewBox ancho, se estira a toda la pantalla)
const BOLT = 'M0,70 L70,38 L120,84 L210,30 L270,88 L370,26 L430,80 L530,22 L590,86 L690,34 L750,82 L850,40 L910,78 L1000,52'

function Banner({ look }) {
  const dir = look.from
  return (
    <div className="fixed left-0 right-0 pointer-events-none overflow-hidden" style={{ top: '34%', height: 150, zIndex: Z.toast }} data-testid="matchup-banner" role="status" aria-live="polite">
      {/* franja oscura para que el texto se lea sobre cualquier fondo */}
      <motion.div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-24" style={{ background: 'linear-gradient(90deg, transparent, rgba(0,0,0,.72) 18%, rgba(0,0,0,.72) 82%, transparent)' }}
        initial={{ opacity: 0, scaleY: 0.2 }} animate={{ opacity: 1, scaleY: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.18 }} />
      {/* el rayo: se dibuja de golpe de un lado a otro y parpadea */}
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1000 110" preserveAspectRatio="none" aria-hidden style={{ filter: `drop-shadow(0 0 8px ${look.glow}) drop-shadow(0 0 18px ${look.glow})` }}>
        <motion.path d={BOLT} fill="none" stroke={look.glow} strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0, opacity: 1 }} animate={{ pathLength: 1, opacity: [1, 0.55, 1, 0.7, 1] }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
          transition={{ pathLength: { duration: 0.16, ease: 'easeOut' }, opacity: { duration: 0.9, times: [0, 0.2, 0.4, 0.7, 1] } }} />
        <motion.path d={BOLT} fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.16, ease: 'easeOut' }} />
      </svg>
      {/* el título, deslizándose desde un lado sobre el rayo */}
      <motion.div className="absolute inset-0 flex items-center justify-center"
        initial={{ x: `${dir * 105}%`, skewX: dir * -18, opacity: 0 }} animate={{ x: '0%', skewX: 0, opacity: 1 }} exit={{ x: `${dir * -105}%`, opacity: 0, transition: { duration: 0.16, ease: 'easeIn' } }}
        transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.8 }}>
        <span className="font-display font-black italic uppercase tracking-[.06em] leading-none select-none" style={{ fontSize: 'clamp(2.4rem, 11vw, 5rem)', color: look.color, WebkitTextStroke: '1.5px rgba(0,0,0,.55)', textShadow: `0 0 18px ${look.glow}, 0 0 38px ${look.glow}, 0 4px 0 rgba(0,0,0,.6)` }}>{look.text}</span>
      </motion.div>
    </div>)
}

/**
 * @param me   carta activa del jugador (p1)        @param foe  carta activa del rival (p2)
 * @param hold true mientras haya que esperar (cara o cruz, tutorial, partida sin sincronizar…)
 */
export default function MatchupAnnouncer({ me, foe, hold = false }) {
  const [hit, setHit] = useState(null)
  const announced = useRef(null) // pareja ya anunciada («uidTuya|uidRival»)
  const live = !!me && !!foe && !me.fainted && !foe.fainted && !me.reviving && !foe.reviving
  const pair = live ? `${me.uid}|${foe.uid}` : null
  const mod = live ? getTypeMod(me.type, foe.type) : 0

  // Pareja nueva (y nada que esperar) → se anuncia tras una pausa corta, para que la carta nueva ya esté visible en el campo.
  // Si `hold` está activo no se marca como anunciada: al soltarse, el efecto vuelve a correr y anuncia el enfrentamiento actual.
  useEffect(() => {
    if (!pair || hold || announced.current === pair) return
    const t = setTimeout(() => { announced.current = pair; flashCards([me.uid, foe.uid], mod); if (mod !== 0 || MATCHUP.SHOW_NEUTRAL) setHit({ key: `${pair}@${Date.now()}`, mod }) }, MATCHUP.DELAY_MS)
    return () => clearTimeout(t)
  }, [pair, hold, mod])

  // Se retira solo; la salida es rápida (ver `exit` del Banner)
  useEffect(() => { if (!hit) return; const t = setTimeout(() => setHit(null), MATCHUP.SHOW_MS); return () => clearTimeout(t) }, [hit])

  if (typeof document === 'undefined') return null
  return createPortal(<AnimatePresence>{hit && <Banner key={hit.key} look={hit.mod > 0 ? LOOK.strong : hit.mod < 0 ? LOOK.weak : LOOK.neutral} />}</AnimatePresence>, document.body)
}
