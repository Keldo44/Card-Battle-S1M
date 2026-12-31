import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { statusInfo } from '../engine/statusEffects.js'
import { Z } from '../ui/layers.js'

const KIND = { buff: '#4ade80', debuff: '#f87171', neutral: '#7dd3fc' }
const TIP_W = 270

/** Una insignia: icono + valor/turnos. Al pasar el ratón (o enfocar) explica qué es, en un globo con portal (no se recorta ni se tapa). */
export function Badge({ b, size = 40 }) {
  const [rect, setRect] = useState(null)
  const color = b.special ? '#fbbf24' : KIND[b.kind] // ✨ Segunda oportunidad: dorado
  const show = (e) => setRect(e.currentTarget.getBoundingClientRect())
  const right = rect && rect.right + 12 + TIP_W < window.innerWidth
  return (
    <>
      <motion.button type="button" aria-label={`${b.title}. ${b.desc}`} onMouseEnter={show} onMouseLeave={() => setRect(null)} onFocus={show} onBlur={() => setRect(null)}
        initial={{ scale: 0, x: -10 }} animate={{ scale: 1, x: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }} whileHover={{ scale: 1.15 }}
        className="relative grid place-items-center rounded-xl bg-[#0b0c18]/95 leading-none cursor-help pointer-events-auto"
        style={{ width: size, height: size, fontSize: size * 0.5, border: `2px solid ${color}`, boxShadow: `0 0 12px ${color}66, 0 4px 10px rgba(0,0,0,.6)` }}>
        <span aria-hidden>{b.icon}</span>
        {(b.tag || b.turns) && <span className="absolute -bottom-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full font-bold font-display tabular-nums text-black whitespace-nowrap" style={{ background: color, fontSize: size >= 36 ? 11 : 9 }}>{b.tag || b.turns}</span>}
      </motion.button>
      {rect && createPortal(
        <div role="tooltip" className="fixed pointer-events-none rounded-xl bg-black/95 border p-3 text-sm leading-snug" style={{ width: TIP_W, zIndex: Z.preview + 5, borderColor: color,
          top: rect.top + rect.height / 2, left: right ? rect.right + 12 : rect.left - 12, transform: `translateY(-50%)${right ? '' : ' translateX(-100%)'}` }}>
          <p className="font-bold text-base" style={{ color }}>{b.icon} {b.title}</p>
          <p className="text-neutral-200 mt-1">{b.desc}</p>
          <p className="text-[11px] mt-1.5 text-neutral-400">{b.foot ?? (b.kind === 'buff' ? 'Beneficio' : b.kind === 'debuff' ? 'Penalización' : 'Efecto')}{b.turns ? ` · ${b.turns} turno${b.turns === 1 ? '' : 's'}` : ''}</p>
        </div>, document.body)}
    </>)
}

/** Lista de insignias de una carta: primero los bufos PERMANENTES (Forja, Santuario, renacimiento) y luego los estados del combate (+ cambio de tipo). */
export function badgeList(card) {
  const list = (card.boons ?? []).map((b, i) => ({ ...b, key: `boon${i}${b.id}`, turns: null }))
  for (const [i, s] of (card.statuses ?? []).entries()) list.push({ key: `${s.id}${i}`, ...statusInfo(s) })
  if (card.origType) list.push({ key: 'type', icon: '🔄', kind: 'neutral', title: `Tipo ${card.type}`, desc: `Su tipo ha cambiado: ahora es ${card.type} (era ${card.origType}).`, tag: card.type, turns: null })
  return list
}

/**
 * Bufos y debufos junto a la carta (a su derecha), en CUADRÍCULA AUTOMÁTICA: las insignias se colocan en columnas de la altura de la carta y,
 * cuando no caben más en vertical, abren una columna nueva (CSS grid con `grid-auto-flow: column` y filas auto-fill: no hace falta contar nada).
 * Incluye lo que dieron la Forja y el Santuario. El contenedor deja pasar el ratón; solo las insignias lo capturan.
 */
function StatusBadges({ card }) {
  const list = badgeList(card)
  if (!list.length) return null
  return (
    <div className="absolute left-full top-0 ml-3 h-full pointer-events-none grid content-start" data-testid="badge-grid" aria-label="Estados de la carta"
      style={{ gridAutoFlow: 'column', gridTemplateRows: 'repeat(auto-fill, 40px)', gridAutoColumns: '40px', gap: 10 }}>
      {list.map((b) => <Badge key={b.key} b={b} />)}
    </div>)
}
export default memo(StatusBadges)
