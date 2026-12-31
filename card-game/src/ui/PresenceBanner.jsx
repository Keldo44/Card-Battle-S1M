import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Z } from './layers.js'

/** Avisos de conexión e inactividad de una partida online (PC y móvil). No captura clics: tocar la pantalla debajo cuenta como actividad. */
export default function PresenceBanner({ presence, rivalName = 'Tu rival' }) {
  const { linkDown, peerAway, idle } = presence || {}
  const note = linkDown ? ['📡', 'Sin conexión: reconectando… tu partida sigue en pie.'] : peerAway ? ['📡', `${rivalName} se ha desconectado: esperando a que vuelva…`] : null
  return createPortal(
    <div className="fixed inset-x-0 top-0 flex flex-col items-center gap-2 pointer-events-none px-3" style={{ zIndex: Z.presence, paddingTop: 'max(10px, env(safe-area-inset-top))' }} data-testid="presence">
      <AnimatePresence>
        {note && <motion.div key="note" role="status" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-xl bg-amber-500/95 text-black font-semibold text-sm px-4 py-2 shadow-xl text-center"><span aria-hidden>{note[0]} </span>{note[1]}</motion.div>}
        {idle && (
          <motion.div key="idle" role="alert" data-testid="idle-countdown" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            className="rounded-2xl bg-red-700/95 border-2 border-red-300 text-white text-center px-6 py-3 shadow-[0_0_40px_#ef4444aa]">
            <p className="font-display font-bold text-[15px] sm:text-lg leading-tight">{idle.mine ? '¿Sigues ahí? Toca la pantalla o perderás la partida' : `${rivalName} está inactivo: si no reacciona, ganas`}</p>
            <motion.p key={idle.secs} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="font-display font-black text-5xl sm:text-6xl tabular-nums text-red-100" data-testid="idle-secs">{idle.secs}</motion.p>
          </motion.div>)}
      </AnimatePresence>
    </div>, document.body)
}
