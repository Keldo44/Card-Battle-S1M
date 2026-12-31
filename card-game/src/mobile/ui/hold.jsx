import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import Card from '../../components/Card.jsx'
import { Z } from '../../ui/layers.js'

// ─────────────────────────────────────────────────────────────────────────────
// INSPECCIÓN POR PULSACIÓN LARGA (móvil, en combate): mantén el dedo sobre una carta (tuya, un objeto o del rival) → se ve ENTERA a pantalla completa y se queda
// así HASTA QUE SUELTAS. Cartas secretas del rival: nunca (no tienen nombre ni se enlazan).
//  · HOLD_MS: tiempo para activarla. Si el dedo se mueve > MOVE_PX o el navegador toma el gesto (scroll de la mano) se cancela: el desplazamiento manda.
//  · El «clic» que el navegador emite al soltar tras una pulsación larga se TRAGA (no dispara la acción de tocar: menú, jugar carta…).
//  · El velo no captura toques (pointer-events: none): el pointerup llega al elemento original (los toques lo «capturan» solos), así que soltar siempre cierra.
// Uso: <HoldProvider> … </HoldProvider>  y en la carta:  const hold = useHold(card);  <button {...hold}>
// ─────────────────────────────────────────────────────────────────────────────
export const HOLD_MS = 380, MOVE_PX = 10
const HoldCtx = createContext(null)

export function HoldProvider({ children }) {
  const [card, setCard] = useState(null)
  return (
    <HoldCtx.Provider value={setCard}>
      {children}
      {createPortal(card && (
        <motion.div key={card.uid} className="fixed inset-0 grid place-items-center pointer-events-none" style={{ zIndex: Z.toast, background: 'rgba(2,2,8,.94)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.12 }} role="img" aria-label={`${card.name} ampliada`} data-testid="hold-overlay">
          <motion.div style={{ width: 'min(96vw, calc(92dvh * 0.7155))' }} initial={{ scale: 0.88 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}><Card card={card} /></motion.div>
        </motion.div>), document.body)}
    </HoldCtx.Provider>)
}

/** Manejadores para una carta VISIBLE. Sin proveedor (o carta secreta) no hace nada. */
export function useHold(card) {
  const set = useContext(HoldCtx), timer = useRef(null), from = useRef(null), shown = useRef(false), swallow = useRef(false)
  const off = useCallback(() => { clearTimeout(timer.current); from.current = null; if (shown.current) { shown.current = false; swallow.current = true; set?.(null) } }, [set])
  return useMemo(() => {
    if (!set || !card || card.hidden || !card.name) return {}
    return {
      onPointerDown: (e) => { swallow.current = false; shown.current = false; from.current = { x: e.clientX, y: e.clientY }
        timer.current = setTimeout(() => { shown.current = true; navigator.vibrate?.(12); set(card) }, HOLD_MS) },
      onPointerMove: (e) => { if (from.current && !shown.current && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > MOVE_PX) { clearTimeout(timer.current); from.current = null } },
      onPointerUp: off, onPointerCancel: off, onPointerLeave: (e) => { if (e.pointerType === 'mouse') off() },
      onContextMenu: (e) => e.preventDefault(),
      onClickCapture: (e) => { if (swallow.current) { swallow.current = false; e.stopPropagation(); e.preventDefault() } },
    }
  }, [set, card, off])
}
