import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, useDragControls } from 'framer-motion'
import { Z } from '../../ui/layers.js'
import { pushCloser } from './backStack.js'

/**
 * Hoja inferior (bottom sheet) en portal: sustituye a los paneles centrados y a los hover de PC.
 *  · Se cierra tocando el velo, con ✕, con el botón Atrás del móvil o ARRASTRANDO el asa hacia abajo.
 *  · `full` → casi toda la pantalla (listas largas) · el cuerpo se desplaza por dentro; la cabecera y `footer` quedan fijos.
 */
export function Sheet({ open, onClose, title, children, footer, full, z = Z.panel, dim = 0.7 }) {
  const drag = useDragControls(), closeRef = useRef(onClose); closeRef.current = onClose
  useEffect(() => (open ? pushCloser(() => closeRef.current?.()) : undefined), [open])
  return createPortal(
    <AnimatePresence>
      {open && (
        <div key="sheet" className="fixed inset-0" style={{ zIndex: z }}>
          <motion.div className="absolute inset-0" style={{ background: `rgba(3,3,10,${dim})` }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.section role="dialog" aria-label={title} className="absolute inset-x-0 bottom-0 flex flex-col rounded-t-[22px] border-t border-x border-white/15 bg-[#0d0e1c]"
            style={{ maxHeight: full ? '94dvh' : '86dvh', height: full ? '94dvh' : undefined, paddingBottom: 'env(safe-area-inset-bottom)' }}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, i) => { if (i.offset.y > 90 || i.velocity.y > 600) onClose?.() }}>
            <div className="shrink-0 pt-2 pb-1 touch-none" onPointerDown={(e) => drag.start(e)} style={{ touchAction: 'none' }}>
              <div className="mx-auto h-1.5 w-11 rounded-full bg-white/25" />
              <div className="flex items-center gap-3 px-4 pt-2">
                <h2 className="font-display text-lg font-bold leading-tight flex-1 min-w-0 break-words">{title}</h2>
                <button type="button" aria-label="Cerrar" onClick={onClose} className="m-press shrink-0 w-10 h-10 rounded-full bg-white/10 text-lg grid place-items-center">✕</button>
              </div>
            </div>
            <div className="m-scroll flex-1 min-h-0 px-4 pt-2 pb-4">{children}</div>
            {footer && <div className="shrink-0 px-4 pt-2 pb-3 border-t border-white/10">{footer}</div>}
          </motion.section>
        </div>)}
    </AnimatePresence>, document.body)
}

/** Botón táctil (≥ 48 px de alto). Deshabilitado = fondo oscuro y texto claro (nunca gris ilegible). */
export function MBtn({ kind = 'primary', className = '', children, style, ...p }) {
  const k = { primary: 'text-black', danger: 'bg-red-600 text-white', ghost: 'bg-white/10 border border-white/15 text-white', amber: 'bg-amber-400 text-black' }[kind]
  return <button type="button" {...p} style={kind === 'primary' && !p.disabled ? { backgroundColor: '#7ff5ff', color: '#05060d', ...style } : style}
    className={`m-press min-h-[48px] px-5 rounded-xl font-display font-bold text-[17px] leading-tight disabled:bg-[#2a2e4d] disabled:text-neutral-300 disabled:border disabled:border-white/15 disabled:shadow-none ${k} ${className}`}>{children}</button>
}

/** Aviso corto flotante (motivos de «no puedes»). */
export function MToast({ toast, bottom = 150 }) {
  return createPortal(
    <AnimatePresence>
      {toast && <motion.div key={toast.key} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"
        className="fixed left-3 right-3 mx-auto w-fit max-w-[92vw] text-center px-4 py-2.5 rounded-2xl bg-red-950 border border-red-400/60 text-sm font-semibold leading-snug pointer-events-none"
        style={{ zIndex: Z.toast, bottom: `calc(${typeof bottom === 'number' ? bottom + 'px' : bottom} + env(safe-area-inset-bottom))` }}>{toast.text}</motion.div>}
    </AnimatePresence>, document.body)
}
