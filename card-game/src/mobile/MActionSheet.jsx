import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Z } from '../ui/layers.js'
import { pushCloser } from './ui/backStack.js'
import { useEffect } from 'react'
import { getAbilityName, getAbilityText, getUseAbility } from '../engine/abilities.js'
import { computeDamage } from '../engine/combat.js'
import { handOf } from '../engine/index.js'
import { OPTION_OF } from '../engine/queue.js'
import { TYPES } from '../data/types.js'

const HEX = 'polygon(7% 0, 93% 0, 100% 50%, 93% 100%, 7% 100%, 0 50%)'

/**
 * Menú de acciones de TU carta (versión móvil del menú «araña»): al tocar tu carta se despliega desde ella una hoja con
 * 4 botones grandes (Atacar rojo · Defender azul · Objeto ámbar · Cambiar verde) y, con otra FORMA (hexágono), la habilidad.
 * Cada botón entra con rebote escalonado; el fondo se atenúa. Tocar el velo cierra. Sin hover: el motivo de un botón bloqueado se lee en su texto.
 */
export default function MActionSheet({ game }) {
  const { closeMenu, myActive, foeActive, state, typeMod, cantAct, canItemNow, canSwapNow, canAbilityNow, swapBlocked, free, canIssue, attack, defend, ability, pass, startPick, queued, queueLocked, cancelQueue } = game
  const qId = queued ? OPTION_OF[queued.action.type] : null, frozen = queueLocked // opción en cola (se resalta; elegir otra la sustituye) · margen de bloqueo: no se puede cambiar
  useEffect(() => pushCloser(closeMenu), [closeMenu])
  const p1 = state.players.p1
  const fixed = myActive.statuses.find((s) => s.id === 'atk_fixed')
  const est = computeDamage(myActive, foeActive, { hand: handOf(p1), lighter: !!state.flags.p1.lighter, typeBonus: p1.perks?.includes('estratega') ? 1 : 0 }, fixed ? { fixed: fixed.value } : {}).damage
  const noAct = 'Tu carta no puede actuar ahora.'
  const itemWhy = p1.items.length === 0 ? 'No tienes objetos.' : p1.noItems > 0 ? 'Estás lleno: sin objetos este turno.' : 'No puedes usar objetos ahora.'
  const swapWhy = state.itemsOnly ? 'Solo puedes usar objetos.' : swapBlocked === 'hp' ? 'Necesitas más de la mitad de vida.' : swapBlocked === 'locked' ? 'Tu carta no puede cambiar ahora.' : 'No puedes cambiar ahora.'
  const opts = [
    { id: 'attack', title: 'Atacar', icon: '⚔', color: '#ef4444', ok: !cantAct, on: attack,
      sub: cantAct ? noAct : <>Daño estimado <b className="text-white">{est}</b>{typeMod !== 0 && !fixed && <b className={typeMod > 0 ? 'text-yellow-300' : 'text-sky-300'}> ({typeMod > 0 ? 'muy eficaz +2' : 'resistido −2'})</b>}</> },
    { id: 'defend', title: 'Defender', icon: '🛡', color: '#38bdf8', ok: !cantAct, on: defend, sub: cantAct ? noAct : 'Mitad de daño (a la baja) el próximo turno.' },
    { id: 'item', title: 'Objeto', icon: '🎒', color: '#fbbf24', ok: canItemNow, on: () => startPick('item'), sub: canItemNow ? `Elige uno de tus ${p1.items.length} objeto${p1.items.length === 1 ? '' : 's'}.` : itemWhy },
    { id: 'swap', title: 'Cambiar', icon: '⇄', color: '#4ade80', ok: canSwapNow, on: () => startPick('swap'), sub: canSwapNow ? 'Elige otro personaje; el actual se descarta.' : swapWhy },
  ]
  const abName = getAbilityName(myActive), hasUse = !!getUseAbility(myActive)
  const abState = hasUse ? (myActive.abilityUsed ? 'used' : canAbilityNow ? 'ready' : 'blocked') : 'passive'
  const typeColor = TYPES[myActive.type]?.color ?? '#a855f7'
  return createPortal(
    <>
      <motion.div className="fixed inset-0" style={{ zIndex: Z.dim, background: 'rgba(4,4,12,.78)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeMenu} />
      <motion.div role="menu" aria-label="Acciones de la carta" className="fixed inset-x-0 bottom-0 px-3 pt-3" style={{ zIndex: Z.menu, paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)', transformOrigin: '50% 100%' }}
        initial={{ y: 40, opacity: 0, scaleY: 0.85 }} animate={{ y: 0, opacity: 1, scaleY: 1 }} exit={{ y: 40, opacity: 0, transition: { duration: 0.15 } }} transition={{ type: 'spring', stiffness: 380, damping: 30 }}>
        <p className="font-display text-center text-[13px] tracking-[.12em] text-neutral-300 mb-2 leading-tight"><b className="text-white">{myActive.name}</b> · {free ? '¿qué hace?' : 'preselecciona'}</p>
        {(queued || !free) && (
          <div className="mb-2.5 rounded-xl border-2 px-3 py-2 flex items-center gap-2.5 bg-black/80" style={{ borderColor: queued ? (frozen ? '#f59e0b' : '#7ff5ff') : 'rgba(127,245,255,.4)' }} data-testid="queue-chip">
            {queued ? <>
              <span className="text-xl leading-none" aria-hidden>{frozen ? '🔒' : '⏳'}</span>
              <span className="min-w-0 flex-1 leading-tight"><b className="block font-display text-[15px] break-words">{queued.icon} {queued.label}</b><span className="text-[11px] text-neutral-300">{frozen ? 'Fijada: se ejecuta ahora mismo.' : 'En cola: elige otra para cambiarla.'}</span></span>
              {!frozen && <button type="button" onClick={cancelQueue} data-hit="queue-cancel" className="m-press shrink-0 min-h-[40px] px-3 rounded-lg bg-white/10 text-[13px] font-semibold">Quitar</button>}
            </> : <p className="text-[12px] text-neutral-200 leading-snug">⏳ Aún no es tu momento: lo que elijas <b className="text-neon">se guarda y se ejecuta solo</b>.</p>}
          </div>)}
        <div className="grid grid-cols-2 gap-2.5">
          {opts.map((o, i) => (
            <motion.button key={o.id} type="button" role="menuitem" data-hit="menu-item" disabled={!o.ok || !canIssue || frozen} onClick={o.on} initial={{ opacity: 0, scale: 0.4, y: 30 }} animate={{ opacity: o.ok ? 1 : 0.55, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.04 + i * 0.05 }} whileTap={o.ok ? { scale: 0.95 } : undefined}
              className="text-left rounded-2xl border-2 px-3 py-2.5 min-h-[92px] flex flex-col" style={{ borderColor: o.ok ? o.color : 'rgba(255,255,255,.18)', background: o.ok ? `linear-gradient(145deg, ${o.color}44, rgba(10,10,22,.97) 70%)` : 'rgba(10,10,22,.96)', boxShadow: qId === o.id ? `0 0 0 3px ${o.color}, 0 0 22px ${o.color}aa` : o.ok ? `0 0 18px ${o.color}55` : 'none' }}>
              {qId === o.id && <span className="self-start -mt-0.5 mb-1 px-2 py-0.5 rounded-full text-[10px] font-display font-black text-black" style={{ background: o.color }}>{frozen ? '🔒 FIJADA' : '⏳ EN COLA'}</span>}
              <span className="flex items-center gap-2"><span className="text-xl leading-none" aria-hidden>{o.icon}</span><span className="font-display text-[19px] font-bold leading-none" style={{ color: o.ok ? o.color : '#a1a1aa' }}>{o.title}</span></span>
              <span className="block text-[12px] leading-snug text-neutral-300 mt-1.5">{o.sub}</span>
            </motion.button>))}
        </div>
        {abName && (
          <motion.button type="button" role="menuitem" data-hit="menu-ability" disabled={abState !== 'ready' || frozen} onClick={ability} initial={{ opacity: 0, scale: 0.6, rotate: -4 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.28 }}
            whileTap={abState === 'ready' ? { scale: 0.96 } : undefined} className="relative block w-full mt-2.5" style={{ height: 76, opacity: abState === 'ready' ? 1 : 0.7 }}>
            <span className="absolute inset-0" style={{ clipPath: HEX, background: abState === 'ready' ? 'linear-gradient(135deg,#c084fc,#7e22ce)' : '#3f3f46' }} />
            <span className="absolute" style={{ inset: 3, clipPath: HEX, background: `radial-gradient(circle at 50% 30%, ${typeColor}33, #12081f 75%)` }} />
            <span className="absolute inset-0 flex flex-col items-center justify-center text-center px-[9%]">
              <span className="text-[10px] font-semibold tracking-[.14em] text-purple-200/90">{abState === 'passive' ? 'PASIVA' : abState === 'used' ? 'USADA' : abState === 'blocked' ? 'HABILIDAD · NO DISPONIBLE' : 'HABILIDAD · NO GASTA TURNO'}</span>
              <span className="font-display text-[15px] font-bold leading-tight text-white">{abName}</span>
              <span className="text-[11px] leading-tight text-purple-100/80 line-clamp-2">{getAbilityText(myActive)}</span>
            </span>
          </motion.button>)}
        {cantAct && <button type="button" onClick={pass} disabled={!canIssue || frozen} className="m-press mt-2.5 w-full min-h-[48px] rounded-xl bg-white text-black font-display font-bold">Pasar turno</button>}
        <button type="button" onClick={closeMenu} className="m-press mt-2.5 w-full min-h-[44px] rounded-xl bg-[#23253d] border border-white/15 text-sm font-semibold">Cancelar</button>
      </motion.div>
    </>, document.body)
}
