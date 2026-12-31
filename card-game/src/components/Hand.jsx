import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Card from './Card.jsx'
import { usePreview } from './CardPreview.jsx'
import { Z } from '../ui/layers.js'

const ASPECT = 573 / 410, RADIUS = '8% / 5.8%'
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
/** Tamaño de carta de la mano: mismo criterio que --hw en CSS (App.jsx): clamp(120px, 17vh, 175px). */
function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight })
  const [v, setV] = useState(read)
  useEffect(() => { const f = () => setV(read()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return v
}

/**
 * Una carta del abanico. Capas (cada una con UN solo cometido, así drag y rotación no se estorban):
 *  1) exterior  → posición del abanico (solo traslación x/y) y entrada/salida
 *  2) arrastre  → drag & drop (sus ancestros no giran, así la carta sigue al ratón sin desvíos)
 *  3) interior  → giro del abanico + subida/zoom al pasar el ratón
 * memo: solo se repinta si cambian SUS datos (antes, cualquier hover repintaba toda la mano).
 */
const HandCard = memo(function HandCard({ c, i, n, cardW, cardH, step, rotStep, tuck, on, shift, ok, off, urgent, picking, dragging, anyDrag, cb }) {
  const { bind, hide } = usePreview()
  const moved = useRef(false)
  const t = i - (n - 1) / 2, rot = t * rotStep
  const b = bind(c)
  return (
    <motion.div className="absolute bottom-0" style={{ left: '50%', marginLeft: -cardW / 2, width: cardW, zIndex: dragging || on ? 100 : i, pointerEvents: 'auto' }}
      initial={{ opacity: 0, x: t * step + 260, y: 320, scale: 0.6 }} animate={{ opacity: 1, x: t * step + shift, y: tuck + t * t * (n > 8 ? 1.6 : 3.2), scale: 1 }}
      exit={{ opacity: 0, y: -cardH * 1.6, scale: 0.55, transition: { duration: 0.45, ease: 'easeIn' } }} transition={{ type: 'spring', stiffness: 230, damping: 26 }}
      onMouseEnter={(e) => { if (!anyDrag) { cb.hover(c.uid); b.onMouseEnter(e) } }} onMouseLeave={() => { cb.hover(null); b.onMouseLeave() }}>
      <motion.div drag dragSnapToOrigin dragElastic={0.1} dragMomentum={false} whileDrag={{ scale: 1.08 }} data-hit="hand-card" aria-label={`${c.name}${c.kind === 'item' ? ' (objeto)' : ''}`}
        onPointerDown={() => { moved.current = false }}
        onDragStart={() => { moved.current = true; hide(); cb.dragStart(c) }} onDrag={(_, info) => cb.drag(c, info)} onDragEnd={(_, info) => cb.dragEnd(c, info)}
        style={{ cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}>
        <motion.div role={ok ? 'button' : undefined} tabIndex={ok ? 0 : -1} onKeyDown={(e) => e.key === 'Enter' && ok && cb.pick(c)}
          onClick={() => { if (moved.current) { moved.current = false; return } if (ok) cb.pick(c) }}
          animate={{ y: on && !dragging ? -(cardH * 0.2) - tuck : 0, scale: on && !dragging ? 1.3 : picking && ok ? 1.04 : 1, rotate: on || dragging ? 0 : rot }}
          transition={{ type: 'spring', stiffness: 340, damping: 26 }} style={{ transformOrigin: '50% 100%' }}>
          <motion.div animate={ok && urgent && !on ? { y: [0, -8, 0] } : { y: 0 }} transition={ok && urgent ? { repeat: Infinity, duration: 1.2, delay: i * 0.08 } : undefined}
            className="relative" style={{ borderRadius: RADIUS, boxShadow: ok && picking ? '0 0 0 3px #7ff5ff, 0 0 22px #7ff5ff99' : 'none' }}>
            <Card card={c} glow />
            {off && <div className="absolute inset-0 pointer-events-none" style={{ background: 'rgba(0,0,0,.55)', borderRadius: RADIUS }} />}
          </motion.div>
        </motion.div>
      </motion.div>
    </motion.div>)
})

/**
 * MANO en abanico (personajes y objetos juntos): cartas GRANDES, solapadas y en arco, ancladas al borde inferior.
 *  · Hover: la carta sube, se agranda (título legible) y las vecinas se apartan; el panel de zoom da la descripción.
 *  · Arrastrar DENTRO de la mano reordena las cartas (una barra marca dónde caerá). El orden se conserva; las cartas nuevas van al final.
 *  · Arrastrar y soltar sobre el campo (por encima de la mano): `onDrop(card)` decide si se puede jugar (la App pide confirmación).
 *    Mientras arrastras, `onDragState({card, over})` permite resaltar la zona de soltar.
 *  · Modo selección (`pickMode`): 'item' → solo objetos elegibles · 'swap' → solo personajes. El resto se atenúa y no se puede pulsar.
 * CAPAS: la raíz es Z.hand (por encima del tablero) y no captura el ratón; solo las cartas lo hacen (ver ui/layers.js).
 */
export default function Hand({ cards: dealt, pickMode, urgent, onPick, onCancel, hint, onDrop, onDragState }) {
  const { w: vw, h: vh } = useViewport()
  const [hover, setHover] = useState(null)
  const [dragging, setDragging] = useState(null)
  const [mark, setMark] = useState(null)   // { from, to }: hueco de destino mientras reordenas arrastrando dentro de la mano
  const [order, setOrder] = useState([])   // orden elegido por el jugador (uids). Las cartas nuevas se añaden al final.
  const cards = useMemo(() => {
    const byUid = new Map(dealt.map((c) => [c.uid, c])), known = order.filter((u) => byUid.has(u)), set = new Set(known)
    return [...known.map((u) => byUid.get(u)), ...dealt.filter((c) => !set.has(c.uid))]
  }, [dealt, order])
  const cardW = clamp(vh * 0.17, 120, 175), cardH = cardW * ASPECT
  const n = cards.length
  const avail = clamp(vw - 220, 420, 1180)
  const step = n > 1 ? clamp((avail - cardW) / (n - 1), 34, cardW * 0.84) : 0
  const rotStep = n > 1 ? Math.min(4.4, 30 / (n - 1)) : 0
  const tuck = cardH * 0.14 // parte de la carta que queda bajo el borde de la pantalla en reposo
  const dropY = vh - cardH * 0.86 - 34 // soltar por encima de la mano = soltar en el campo
  const latest = useRef(); latest.current = { onPick, onDrop, onDragState, dropY, cards, vw, step }
  const over = useRef(false), markRef = useRef(null)
  /** Hueco de la mano (0..n-1) más cercano a la coordenada x. */
  const slotAt = (x) => { const { cards: cs, vw: w, step: st } = latest.current; return st ? clamp(Math.round((x - w / 2) / st + (cs.length - 1) / 2), 0, cs.length - 1) : 0 }
  const setMarkOnce = (m) => { const k = m && `${m.from}-${m.to}`; if (k !== (markRef.current && `${markRef.current.from}-${markRef.current.to}`)) { markRef.current = m; setMark(m) } }

  const cb = useMemo(() => ({
    hover: setHover, pick: (c) => latest.current.onPick(c),
    dragStart: (c) => { setHover(null); setDragging(c.uid); over.current = false; latest.current.onDragState?.({ card: c, over: false }) },
    drag: (c, info) => {
      const o = info.point.y < latest.current.dropY
      if (o !== over.current) { over.current = o; latest.current.onDragState?.({ card: c, over: o }) }
      const from = latest.current.cards.findIndex((x) => x.uid === c.uid), to = slotAt(info.point.x)
      setMarkOnce(!o && to !== from ? { from, to } : null) // dentro de la mano: muestra dónde caerá
    },
    dragEnd: (c, info) => {
      setDragging(null); setMarkOnce(null); latest.current.onDragState?.(null)
      const o = info.point.y < latest.current.dropY; over.current = false
      if (o) return latest.current.onDrop?.(c) // por encima de la mano: jugar en el campo
      const list = latest.current.cards.map((x) => x.uid), from = list.indexOf(c.uid), to = slotAt(info.point.x) // en la mano: reordenar
      if (from < 0 || to === from) return
      list.splice(from, 1); list.splice(to, 0, c.uid); setOrder(list)
    },
  }), [])

  const eligible = (c) => (pickMode === 'item' ? c.kind === 'item' : pickMode === 'swap' ? c.kind === 'creature' : false)
  const hoverIdx = cards.findIndex((c) => c.uid === hover)

  return (
    <div className="absolute inset-x-0 bottom-0 pointer-events-none" data-tut="game-hand" style={{ height: cardH * 1.45, zIndex: Z.hand }} aria-label="Tu mano">
      <AnimatePresence>
        {pickMode && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
            className="absolute left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-3 px-5 py-2 rounded-full bg-black border border-neon/70" style={{ bottom: cardH * 0.9 + 18, zIndex: 5 }}>
            <span className="font-display font-bold text-neon text-base">{hint}</span>
            {!urgent && <button type="button" data-hit="cancel-pick" onClick={onCancel} className="text-xs font-semibold px-3 py-1 rounded-full bg-white/10 hover:bg-white/20">Cancelar · Esc</button>}
          </motion.div>)}
      </AnimatePresence>
      {mark && (
        <div className="absolute pointer-events-none rounded-full bg-neon" aria-hidden
          style={{ width: 5, bottom: tuck, height: cardH * 0.82, left: vw / 2 + (mark.to - (n - 1) / 2) * step + (mark.to > mark.from ? 1 : -1) * Math.min(step, cardW) / 2 - 2.5, zIndex: 200, boxShadow: '0 0 14px #7ff5ff' }} />)}
      <AnimatePresence initial={false}>
        {cards.map((c, i) => {
          const ok = eligible(c), on = hover === c.uid
          const shift = hoverIdx >= 0 && !on ? Math.sign(i - hoverIdx) * clamp(cardW * 0.34 - Math.abs(i - hoverIdx) * 14, 0, cardW * 0.34) : 0
          return <HandCard key={c.uid} c={c} i={i} n={n} cardW={cardW} cardH={cardH} step={step} rotStep={rotStep} tuck={tuck} on={on} shift={shift} ok={ok} off={!!pickMode && !ok}
            urgent={urgent} picking={!!pickMode} dragging={dragging === c.uid} anyDrag={!!dragging} cb={cb} />
        })}
      </AnimatePresence>
    </div>
  )
}
