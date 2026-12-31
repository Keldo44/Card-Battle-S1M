import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { TILE } from '../../casino/Casino.jsx'
import { pushCloser } from '../ui/backStack.js'
import { Z } from '../../ui/layers.js'

// Posición (px) de cada acceso respecto al centro del botón. El abanico cabe en pantallas desde 320 px de ancho.
const ITEMS = [
  { id: 'red', label: 'Todo al rojo', x: -104, y: -62, bg: TILE.red, icon: '♦' },
  { id: 'number', label: 'Número libre', x: 0, y: -122, bg: 'linear-gradient(180deg,#0e7490,#164e63)', icon: '#' },
  { id: 'black', label: 'Todo al negro', x: 104, y: -62, bg: TILE.black, icon: '♠' },
]

/** Menú radial de apuesta. `onPick(id)` recibe 'red' | 'number' | 'black'. Se cierra al elegir, al tocar fuera o con «Atrás». */
export default function RadialBet({ disabled, onPick }) {
  const [open, setOpen] = useState(false)
  useEffect(() => (open ? pushCloser(() => setOpen(false)) : undefined), [open])
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  return (
    <div className="relative w-[68px] h-[68px]">
      {open && <div data-testid="radial-veil" className="fixed inset-0 bg-black/75" style={{ zIndex: Z.menu }} onClick={() => setOpen(false)} />}
      <AnimatePresence>
        {open && ITEMS.map((it) => (
          <motion.button key={it.id} type="button" onClick={() => { setOpen(false); onPick(it.id) }} className="absolute left-1/2 top-1/2 -ml-[44px] -mt-[30px] w-[88px] flex flex-col items-center gap-1" style={{ zIndex: Z.menu + 1 }}
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }} animate={{ x: it.x, y: it.y, scale: 1, opacity: 1 }} exit={{ x: 0, y: 0, scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
            <span aria-hidden className="w-[60px] h-[60px] rounded-full grid place-items-center text-2xl font-black border-2 border-white/60" style={{ background: it.bg }}>{it.icon}</span>
            <span className="text-[11px] font-display font-bold leading-tight whitespace-nowrap">{it.label}</span>
          </motion.button>))}
      </AnimatePresence>
      <button type="button" data-tut="roulette-board" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)}
        className="m-press relative w-full h-full rounded-full font-display font-black text-[13px] text-black bg-neon disabled:opacity-35" style={{ zIndex: open ? Z.menu + 1 : undefined }}>{open ? '✕' : 'Apostar'}</button>
    </div>)
}
