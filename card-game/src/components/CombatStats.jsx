import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { badgeList } from './StatusBadges.jsx'
import { liveAttack } from '../engine/combat.js'
import { CATALOG } from '../data/deck.js'

// Presentación de bufos en COMBATE (misma estética que las miniaturas del Rogue: pastillas ATK/HP reales con su delta y lista de mejoras con icono y explicación).
// Compartido por PC (Fighter, zoom) y móvil (MFighter, inspector). Verde = sube respecto a la carta impresa, rojo = baja.
const KIND = { buff: '#4ade80', debuff: '#f87171', neutral: '#7dd3fc' }
const tone = (d) => (d > 0 ? '#6ee7b7' : d < 0 ? '#fca5a5' : '#fff')

/** Cambio de ataque de la MISMA carta (para el «+3 ⚔» flotante). → { d, key } | null */
export function useAtkDelta(card) {
  const prev = useRef(null), [fx, setFx] = useState(null)
  const total = card ? liveAttack(card).total : null
  useEffect(() => {
    if (!card) return
    if (prev.current && prev.current.uid === card.uid && prev.current.total !== total) setFx({ d: total - prev.current.total, key: Date.now() })
    prev.current = { uid: card.uid, total }
  }, [card?.uid, total]) // eslint-disable-line
  useEffect(() => { if (!fx) return; const t = setTimeout(() => setFx(null), 1300); return () => clearTimeout(t) }, [fx?.key]) // eslint-disable-line
  return fx
}

/** Pastilla de ATK real (con delta frente a la carta impresa). `compact` para móvil. Late y suelta un «+n» flotante al cambiar. */
export function AtkPill({ card, compact = false }) {
  const l = liveAttack(card), printed = CATALOG.get(card.id)?.attack ?? card.attack, d = l.total - printed, fx = useAtkDelta(card)
  const title = `Ataque ${l.total}: base ${printed}${card.attack !== printed ? `, mejoras ${card.attack - printed >= 0 ? '+' : ''}${card.attack - printed}` : ''}${l.bonus ? `, estados ${l.bonus >= 0 ? '+' : ''}${l.bonus}` : ''}${l.mult !== 1 ? `, ×${l.mult}` : ''}`
  return (
    <span className="relative inline-flex" data-testid="atk-pill" title={title} aria-label={title}>
      <motion.span key={l.total} initial={{ scale: 1.45 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 14 }}
        className={`inline-flex items-center gap-1 rounded-md bg-black/60 border font-display font-bold leading-none tabular-nums ${compact ? 'px-1.5 py-1 text-[12px]' : 'px-2 py-1 text-[14px]'}`} style={{ borderColor: d ? `${tone(d)}88` : 'rgba(255,255,255,.15)' }}>
        <span aria-hidden>⚔</span><span style={{ color: tone(d) }}>{l.total}</span>{d !== 0 && <span className="text-[10px]" style={{ color: tone(d) }}>{d > 0 ? `+${d}` : d}</span>}
      </motion.span>
      <AnimatePresence>{fx && <motion.span key={fx.key} className="absolute left-1/2 -top-1 -translate-x-1/2 font-display font-black text-sm whitespace-nowrap pointer-events-none" style={{ color: tone(fx.d), textShadow: '0 2px 6px #000' }}
        initial={{ opacity: 0, y: 0 }} animate={{ opacity: [0, 1, 1, 0], y: -26 }} transition={{ duration: 1.2 }}>{fx.d > 0 ? `+${fx.d}` : fx.d} ⚔</motion.span>}</AnimatePresence>
    </span>)
}

/** ATK + vida máxima reales con su delta (zoom / inspector). */
export function LiveStats({ card }) {
  const t = CATALOG.get(card.id), dH = t ? (card.maxHp ?? card.hp) - t.hp : 0
  return (
    <div className="flex items-center gap-2 flex-wrap font-display">
      <AtkPill card={card} />
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/60 border border-white/15 text-[14px] font-bold leading-none tabular-nums">❤ <span style={{ color: tone(dH) }}>{card.hp}/{card.maxHp ?? card.hp}</span>{dH !== 0 && <span className="text-[10px]" style={{ color: tone(dH) }}>{dH > 0 ? `+${dH}` : dH}</span>}</span>
      {card.rank != null && <span className="text-neutral-400 text-[13px]">★ <b className="text-white">{card.rank}</b></span>}
    </div>)
}

/** Lista rica de mejoras (permanentes) y estados (de combate) con icono, valor, nombre y explicación. `cols` = columnas. */
export function BuffList({ card, cols = 1 }) {
  const all = badgeList(card); if (!all.length) return null
  const perm = all.filter((b) => b.turns == null), temp = all.filter((b) => b.turns != null)
  const group = (label, list) => list.length > 0 && (
    <div>
      <p className="text-[10px] tracking-[.16em] text-neutral-400 font-display mb-1">{label}</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
        {list.map((b) => { const c = b.special ? '#fbbf24' : KIND[b.kind]; return (
          <div key={b.key} className="flex items-start gap-2 rounded-lg bg-black/40 p-1.5" style={{ border: `1.5px solid ${c}88` }}>
            <span className="shrink-0 relative grid place-items-center w-8 h-8 rounded-md bg-[#0b0c18] text-base leading-none" style={{ border: `2px solid ${c}` }}>{b.icon}
              {(b.tag || b.turns) && <span className="absolute -bottom-1.5 -right-1.5 min-w-[16px] h-4 px-1 grid place-items-center rounded-full text-[9px] font-bold text-black" style={{ background: c }}>{b.tag || b.turns}</span>}</span>
            <span className="min-w-0 text-[11px] leading-snug"><b className="block text-[12px]" style={{ color: c }}>{b.title}</b><span className="text-neutral-300">{b.desc}</span>{b.turns ? <span className="text-neutral-500"> · {b.turns} turno{b.turns === 1 ? '' : 's'}</span> : null}</span>
          </div>) })}
      </div>
    </div>)
  return <div className="space-y-2" aria-label="Bufos de la carta">{group('MEJORAS', perm)}{group('ESTADOS', temp)}</div>
}
