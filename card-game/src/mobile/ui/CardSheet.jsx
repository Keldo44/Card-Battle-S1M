import { useState } from 'react'
import { motion } from 'framer-motion'
import { Sheet, MBtn } from './Sheet.jsx'
import Card from '../../components/Card.jsx'
import { badgeList } from '../../components/StatusBadges.jsx'
import { LiveStats } from '../../components/CombatStats.jsx'
import { TYPES } from '../../data/types.js'
import { getAbilityName, getAbilityText, isPassive } from '../../engine/abilities.js'
import { Z } from '../../ui/layers.js'

const KIND = { buff: '#4ade80', debuff: '#f87171', neutral: '#7dd3fc' }

/** Lista de bufos/estados con su explicación (el «hover» de PC): aquí se leen TODOS a la vez, en cuadrícula. */
export function BoonList({ card }) {
  const list = badgeList(card)
  if (!list.length) return null
  return (
    <div className="grid grid-cols-1 gap-2" aria-label="Estados de la carta">
      {list.map((b) => { const c = b.special ? '#fbbf24' : KIND[b.kind]; return (
        <div key={b.key} className="flex items-start gap-3 rounded-xl bg-black/40 p-2.5" style={{ border: `1.5px solid ${c}88` }}>
          <span className="shrink-0 relative grid place-items-center w-10 h-10 rounded-lg bg-[#0b0c18] text-xl" style={{ border: `2px solid ${c}` }}>{b.icon}
            {(b.tag || b.turns) && <span className="absolute -bottom-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full text-[10px] font-bold text-black" style={{ background: c }}>{b.tag || b.turns}</span>}</span>
          <span className="min-w-0 text-[13px] leading-snug"><b className="block text-sm" style={{ color: c }}>{b.title}</b><span className="text-neutral-200">{b.desc}</span>
            <span className="block text-[11px] text-neutral-400 mt-0.5">{b.foot ?? (b.kind === 'buff' ? 'Beneficio' : b.kind === 'debuff' ? 'Penalización' : 'Efecto')}{b.turns ? ` · ${b.turns} turno${b.turns === 1 ? '' : 's'}` : ''}</span></span>
        </div>) })}
    </div>)
}

/**
 * Inspector de carta (sustituye al zoom por hover de PC): carta GRANDE + descripción + habilidad + bufos.
 * Tocar la imagen la ampliará a pantalla completa. `action` = { label, onClick, disabled, reason, kind } añade el botón de jugar la carta (mano).
 * NUNCA se llama con cartas secretas del rival.
 */
export default function CardSheet({ card, onClose, action, z = Z.panel + 5 }) {
  const [big, setBig] = useState(false)
  const isItem = card?.kind === 'item', t = card && TYPES[card.type]
  return (
    <>
      <Sheet open={!!card} onClose={onClose} title={card?.name ?? ''} z={z} full
        footer={action && (<div>{(action.disabled ? action.reason : action.note) && <p className={`text-[13px] text-center mb-2 leading-snug ${action.disabled ? 'text-amber-300' : 'text-neutral-400'}`}>{action.disabled ? action.reason : action.note}</p>}
          <MBtn kind={action.kind ?? 'primary'} disabled={action.disabled} onClick={action.onClick} className="w-full">{action.label}</MBtn></div>)}>
        {card && (
          <div className="flex flex-col items-center gap-3">
            <button type="button" aria-label="Ampliar carta" onClick={() => setBig(true)} className="m-press block" style={{ width: 'min(66vw, calc(40dvh * 0.7155))' }}><Card card={card} /></button>
            <p className="text-[11px] text-neutral-400 -mt-1">Toca la carta para verla a pantalla completa</p>
            <div className="w-full space-y-2.5 text-[14px]">
              <div className="flex items-center gap-2 flex-wrap">
                {t && <span className="px-2.5 py-0.5 rounded-full text-xs font-bold text-black" style={{ background: t.color }}>{t.name}</span>}
                {isItem && <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-black">OBJETO</span>}
              </div>
              {isItem ? <p className="text-neutral-200 leading-snug">{card.text}</p> : (<>
                <LiveStats card={card} />
                {getAbilityName(card) && (
                  <p className="rounded-xl bg-purple-500/10 border border-purple-400/30 p-3 leading-snug"><b className="text-yellow-300 text-xs">{isPassive(card) ? 'PASIVA' : card.abilityUsed ? 'USADA' : 'HABILIDAD'}</b> · <b>{getAbilityName(card)}</b><br /><span className="text-neutral-300">{String(getAbilityText(card)).replace(/^PASIVA:\s*/i, '')}</span></p>)}
                <BoonList card={card} />
              </>)}
            </div>
          </div>)}
      </Sheet>
      {/* Pantalla completa: la carta ocupa todo lo que permite la pantalla */}
      {big && card && (
        <motion.div className="fixed inset-0 grid place-items-center bg-black/90" style={{ zIndex: z + 3 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setBig(false)} role="button" aria-label="Cerrar zoom">
          <div style={{ width: 'min(96vw, calc(92dvh * 0.7155))' }}><Card card={card} /></div>
        </motion.div>)}
    </>)
}
