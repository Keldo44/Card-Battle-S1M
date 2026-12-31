import { memo, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Card from '../components/Card.jsx'
import { Z } from '../ui/layers.js'
import { useHold } from './ui/hold.jsx'

const RADIUS = '8% / 5.8%'
/** Una carta de la mano (botón táctil). `ok` = elegible en el modo selección; `off` = atenuada. */
const HandCard = memo(function HandCard({ c, ok, off, picking, urgent, i, onTap }) {
  const hold = useHold(c) // mantener pulsada: carta a pantalla completa hasta soltar
  return (
    <motion.button type="button" data-hit="hand-card" aria-label={`${c.name}${c.kind === 'item' ? ' (objeto)' : ''}`} onClick={() => onTap(c)} {...hold} layout="position"
      initial={{ opacity: 0, y: 60, scale: 0.7 }} animate={{ opacity: 1, y: ok && urgent ? [0, -8, 0] : 0, scale: picking && ok ? 1.04 : 1 }} exit={{ opacity: 0, y: -80, scale: 0.6, transition: { duration: 0.35 } }}
      transition={{ type: 'spring', stiffness: 300, damping: 26, y: ok && urgent ? { repeat: Infinity, duration: 1.2, delay: i * 0.08 } : undefined }}
      whileTap={{ scale: 0.95 }} className="relative shrink-0 snap-center" style={{ width: 'var(--hw)', borderRadius: RADIUS, boxShadow: ok && picking ? '0 0 0 3px #7ff5ff, 0 0 20px #7ff5ff99' : 'none' }}>
      <Card card={c} glow />
      {off && <span className="absolute inset-0 pointer-events-none" style={{ background: 'rgba(0,0,0,.6)', borderRadius: RADIUS }} />}
    </motion.button>)
})

/**
 * MANO táctil: tira horizontal desplazable (swipe), cartas completas y legibles al toque (sin abanico ni arrastre).
 *  · Toca una carta → inspector con botón «Jugar» (lo decide MGame) · en modo selección (`pickMode`) tocar la elegible la juega directamente.
 *  · El aviso y el botón «Cancelar» del modo selección van en la cabecera (MGame), nunca encima del campo.
 *  · Ocupa SIEMPRE su franja (--hh), debajo del campo: no hay solape posible con las cartas en juego.
 */
export default function MHand({ cards, pickMode, urgent, onTap }) {
  const eligible = (c) => (pickMode === 'item' ? c.kind === 'item' : pickMode === 'swap' ? c.kind === 'creature' : false)
  const strip = useRef(null)
  const ordered = pickMode ? [...cards.filter(eligible), ...cards.filter((c) => !eligible(c))] : cards // en modo selección, lo elegible va primero (así nunca queda fuera de pantalla)
  useEffect(() => { if (pickMode && strip.current) strip.current.scrollTo({ left: 0, behavior: 'smooth' }) }, [pickMode])
  return (
    <div className="relative shrink-0" data-tut="game-hand" style={{ height: 'var(--hh)', zIndex: Z.hand }} aria-label="Tu mano">
      <div ref={strip} className="m-hscroll m-snap h-full flex items-center gap-2.5 px-3" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.55), rgba(0,0,0,.15))' }}>
        <AnimatePresence initial={false}>
          {ordered.map((c, i) => { const ok = eligible(c); return <HandCard key={c.uid} c={c} i={i} ok={ok} off={!!pickMode && !ok} picking={!!pickMode} urgent={urgent} onTap={onTap} /> })}
        </AnimatePresence>
        {cards.length === 0 && <p className="text-neutral-400 text-sm mx-auto">No te quedan cartas en la mano.</p>}
      </div>
    </div>)
}
