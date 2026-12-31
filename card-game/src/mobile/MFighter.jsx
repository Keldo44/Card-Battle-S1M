import { useEffect, useRef, useState, createContext, useContext } from 'react'
import EfficacyOutline from '../ui/efficacyFlash.jsx'
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion'
import { FlipFace } from '../components/Card.jsx'
import { AbilityAura, HealFx, DustPuff, ReviveFx } from '../components/Effects.jsx'
import { badgeList } from '../components/StatusBadges.jsx'
import { AtkPill } from '../components/CombatStats.jsx'
import { useHold } from './ui/hold.jsx'
import { getAbilityName } from '../engine/abilities.js'
import { TYPES } from '../data/types.js'

const KIND = { buff: '#4ade80', debuff: '#f87171', neutral: '#7dd3fc' }
/** Contexto de «globo» de bufos: tocar una insignia enseña su explicación (en PC es el hover). */
export const TipCtx = createContext(() => {})

/** Insignia táctil de estado/bufo (30 px). Tocarla muestra su descripción en un aviso inferior. */
function Chip({ b }) {
  const tip = useContext(TipCtx), c = b.special ? '#fbbf24' : KIND[b.kind]
  return (
    <button type="button" aria-label={`${b.title}. ${b.desc}`} onClick={(e) => { e.stopPropagation(); tip(b) }} className="m-press relative grid place-items-center rounded-lg bg-[#0b0c18]/95 pointer-events-auto leading-none"
      style={{ width: 30, height: 30, fontSize: 15, border: `1.5px solid ${c}`, boxShadow: `0 0 8px ${c}55` }}>
      <span aria-hidden>{b.icon}</span>
      {(b.tag || b.turns) && <span className="absolute -bottom-1 -right-1 min-w-[15px] h-[15px] px-0.5 grid place-items-center rounded-full text-[9px] font-bold font-display tabular-nums text-black whitespace-nowrap" style={{ background: c }}>{b.tag || b.turns}</span>}
    </button>)
}

/** Bufos a la derecha de la carta, en cuadrícula que abre columna nueva al llenar el alto de la carta (como en PC). */
function Chips({ card }) {
  const list = badgeList(card)
  if (!list.length) return null
  return <div className="absolute left-full top-0 ml-1.5 h-full pointer-events-none grid content-start" data-testid="badge-grid"
    style={{ gridAutoFlow: 'column', gridTemplateRows: 'repeat(auto-fill, 30px)', gridAutoColumns: '30px', gap: 6 }}>{list.map((b) => <Chip key={b.key} b={b} />)}</div>
}

/**
 * Carta en el campo (versión móvil de components/Fighter.jsx). Mismas capas de animación (entrada, embestida, golpe, giro al caer,
 * vuelo a la pila), pero: sin hover ni perspectiva 3D del rival, sin balanceo infinito (batería) y con HP compacto.
 * Tocar la carta → onClick (tuya: menú de acciones · rival: inspector).
 */
export default function MFighter({ card, side, discard = [], fx, lastHit, revive, onClick, hint, noBadges, tap, queued, locked, planning }) {
  const body = useAnimationControls(), slot = useRef(null), hold = useHold(card)
  const isP1 = side === 'p1', dir = isP1 ? -1 : 1
  const prevUid = useRef(null)
  const leaving = prevUid.current && prevUid.current !== card?.uid ? prevUid.current : null
  const toPile = !!leaving && discard.some((c) => c.uid === leaving)
  const [reviveKey, setReviveKey] = useState(null)
  useEffect(() => { if (!revive || !card || revive.uid !== card.uid) return; setReviveKey(revive.key); const t = setTimeout(() => setReviveKey(null), 2200); return () => clearTimeout(t) }, [revive?.key, card?.uid]) // eslint-disable-line
  const reviveShown = !!revive && !!card && revive.uid === card.uid && reviveKey === revive.key
  const rebornRef = useRef(null)
  if (revive && card && revive.uid === card.uid) rebornRef.current = card.uid
  const reborn = !toPile && !!leaving && rebornRef.current === leaving
  useEffect(() => { prevUid.current = card?.uid ?? null })
  const pileVector = () => {
    const pile = document.getElementById(`discard-${side}`), s = slot.current
    if (!pile || !s) return { x: 0, y: 0 }
    const a = pile.getBoundingClientRect(), b = s.getBoundingClientRect()
    return { x: a.left + a.width / 2 - (b.left + b.width / 2), y: a.top + a.height / 2 - (b.top + b.height / 2) }
  }
  const exitVariants = { out: (c) => (c?.toPile
    ? { ...pileVector(), scale: 0.4, rotate: dir * -35, opacity: 0, transition: { duration: 0.7, ease: 'easeInOut', opacity: { delay: 0.55, duration: 0.15 } } }
    : c?.reborn ? { opacity: 0, scale: 0.5, y: isP1 ? '120%' : '-120%', transition: { duration: 0.7, ease: 'easeIn' } } : { opacity: 0, scale: 0.6, y: isP1 ? '60%' : '-60%', transition: { duration: 0.4 } }) }

  const prev = useRef({ uid: null, hp: 0 }), [heal, setHeal] = useState(null)
  useEffect(() => { if (!card) return; if (prev.current.uid === card.uid && card.hp > prev.current.hp) setHeal({ amount: card.hp - prev.current.hp, key: Date.now() }); prev.current = { uid: card.uid, hp: card.hp } }, [card?.uid, card?.hp])
  useEffect(() => { if (!heal) return; const t = setTimeout(() => setHeal(null), 1500); return () => clearTimeout(t) }, [heal?.key])

  const [flash, setFlash] = useState(null)
  useEffect(() => {
    if (!fx || fx.attacker !== side) return
    if (fx.kind === 'defend') { setFlash({ key: Date.now(), color: 'rgba(56,189,248,.5)' }); body.start({ scale: [1, 0.94, 1.04, 1], transition: { duration: 0.5 } }) }
    else if (fx.kind === 'attack') body.start({ y: ['0%', `${-dir * 8}%`, `${dir * 70}%`, '0%'], scale: [1, 1, 1.1, 1], transition: { duration: 0.7, times: [0, 0.3, 0.55, 1], ease: 'easeInOut' } })
    else { setFlash({ key: Date.now(), color: `${TYPES[card?.type]?.color ?? '#fff'}99` }); body.start({ scale: [1, 1.08, 1], y: ['0%', '-4%', '0%'], transition: { duration: 0.7 } }) }
  }, [fx?.key])
  useEffect(() => { if (!lastHit || !card || lastHit.uid !== card.uid) return; setFlash({ key: Date.now(), color: 'rgba(255,255,255,.75)' }); body.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.45 } }) }, [lastHit?.key])

  const dead = !!card?.fainted, defending = !!card?.statuses.some((s) => s.id === 'defend')
  const pct = card ? Math.max(0, (card.hp / card.maxHp) * 100) : 0, color = card ? TYPES[card.type]?.color : '#fff'
  const hpColor = pct > 50 ? '#4ade80' : pct > 25 ? '#facc15' : '#f87171'
  const koVariants = {
    alive: { rotateY: 0, rotateZ: 0, x: '0%', y: '0%', scale: 1, transition: { duration: 0.7, delay: isP1 ? 0 : 0.25, ease: 'easeOut' } },
    dead: { rotateY: [0, 90, 180, 180, 180], rotateZ: [0, dir * 10, dir * 35, dir * 80, dir * 72], x: ['0%', '0%', '6%', '16%', '14%'], y: ['0%', '-20%', '-6%', '8%', '5%'], scale: [1, 1.1, 1.03, 0.95, 0.96], transition: { duration: 1.1, delay: 0.5, times: [0, 0.3, 0.55, 0.82, 1], ease: 'easeOut' } },
  }
  return (
    <div ref={slot} className="relative" data-tut={noBadges ? undefined : side === 'p1' ? 'game-mine' : 'game-rival'} style={{ width: 'var(--cw)', aspectRatio: '410/573', marginBottom: 50, zIndex: fx?.attacker === side ? 40 : 10 }}>
      <motion.div className="absolute left-[4%] right-[4%] -bottom-2 h-4 rounded-[50%]" style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,.75), transparent 70%)' }}
        key={card?.uid} initial={{ scaleX: 0.2, opacity: 0 }} animate={{ scaleX: dead ? 1.5 : 1, opacity: 1 }} transition={{ delay: 0.35, duration: 0.4 }} />
      <AnimatePresence mode="wait" custom={{ toPile, reborn }}>
        {card && (
          <motion.div key={card.uid} className="absolute inset-0" variants={exitVariants} exit="out"
            initial={{ y: isP1 ? '130%' : '-130%', opacity: 0, scale: 0.5, rotate: isP1 ? -8 : 8 }} animate={{ y: 0, opacity: 1, scale: 1, rotate: 0, transition: { type: 'spring', stiffness: 130, damping: 15 } }}>
            <motion.div animate={body} className="absolute inset-0" style={{ transformOrigin: '50% 60%' }}>
              <div data-hit={tap ? 'fighter' : undefined} {...hold} onClick={dead ? undefined : onClick} role="button" tabIndex={dead ? -1 : 0} aria-label={tap ? `Acciones de ${card.name}` : card.name} className="m-press"
                style={{ perspective: 900 }}>
                <motion.div variants={koVariants} initial={{ rotateY: isP1 ? 0 : 180 }} animate={dead ? 'dead' : 'alive'} style={{ transformStyle: 'preserve-3d', transformOrigin: '50% 60%' }}><FlipFace card={card} /></motion.div>
              </div>
              {!dead && <EfficacyOutline uid={card.uid} />}
              {flash && !dead && <motion.div key={flash.key} className="absolute inset-0 pointer-events-none" style={{ background: flash.color, borderRadius: '8% / 5.8%' }} initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.45 }} />}
              <AnimatePresence>
                {!dead && (
                  <motion.div exit={{ opacity: 0 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    {defending && <motion.div className="absolute inset-[-3px] rounded-[10px] pointer-events-none" style={{ boxShadow: '0 0 0 2px #38bdf8, 0 0 18px #38bdf8aa' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />}
                    {!noBadges && <Chips card={card} />}
                    <div className="absolute top-full mt-1.5 left-[-4%] right-[-4%] pointer-events-none">
                      <div className="flex items-center justify-between gap-1 px-0.5 font-display">
                        <AtkPill card={card} compact />
                        <span className="leading-none tabular-nums" style={{ color: hpColor }}><span className="text-[19px] font-bold" style={{ textShadow: '0 2px 6px #000' }}>{card.hp}</span><span className="text-[11px] font-semibold text-neutral-400"> / {card.maxHp}</span></span>
                      </div>
                      <div className="relative h-2 mt-1 rounded-full bg-black/60 ring-1 ring-white/15 overflow-hidden">
                        <motion.div className="absolute inset-y-0 left-0 bg-white/70" animate={{ width: `${pct}%` }} transition={{ delay: 0.45, duration: 0.5 }} />
                        <motion.div className="absolute inset-y-0 left-0 rounded-full" animate={{ width: `${pct}%`, background: hpColor }} transition={{ duration: 0.25 }} />
                      </div>
                    </div>
                  </motion.div>)}
              </AnimatePresence>
            </motion.div>
            {fx?.attacker === side && fx.ability && <AbilityAura key={fx.key} color={color} name={getAbilityName(card)} />}
            {heal && <HealFx key={heal.key} amount={heal.amount} />}
            {reviveShown && <ReviveFx key={revive.key} name={card.name} />}
            {dead && <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}><DustPuff /></motion.div>}
            <AnimatePresence>
              {lastHit?.uid === card.uid && (
                <div className="absolute left-0 right-0 top-[28%] flex justify-center pointer-events-none z-50">
                  <motion.div key={lastHit.key} className="text-center" initial={{ opacity: 0, y: 0, scale: 0.6 }} animate={{ opacity: [0, 1, 1, 0], y: -56, scale: [0.6, 1.4, 1.2, 1.2] }} transition={{ duration: 1.1, delay: 0.05 }}>
                    <div className="text-4xl font-black text-red-400 font-display" style={{ textShadow: '0 2px 8px #000' }}>−{lastHit.damage}</div>
                    {(lastHit.damage === 0 || lastHit.typeMod !== 0) && <div className="text-[11px] font-bold whitespace-nowrap" style={{ textShadow: '0 1px 4px #000', color: lastHit.typeMod > 0 && lastHit.damage > 0 ? '#fde047' : '#fff' }}>{lastHit.damage === 0 ? 'Sin daño' : lastHit.typeMod > 0 ? '¡Muy eficaz! +2' : 'Resistido −2'}</div>}
                  </motion.div>
                </div>)}
            </AnimatePresence>
          </motion.div>)}
      </AnimatePresence>
      {(queued || (planning && !hint)) && card && !dead && ( // acción preseleccionada (🔒 = fijada) o aviso de que se puede preseleccionar
        <div className="absolute -top-3 left-0 right-0 flex justify-center pointer-events-none z-30">
          {queued
            ? <motion.span key={queued.key} data-testid="queue-pill" className="px-2.5 py-0.5 rounded-full text-black text-[11px] font-display font-bold whitespace-nowrap max-w-full truncate" style={{ background: locked ? '#f59e0b' : '#7ff5ff', boxShadow: `0 0 14px ${locked ? '#f59e0b' : '#7ff5ff'}99` }} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}>{locked ? '🔒' : '⏳'} {queued.icon} {queued.label}</motion.span>
            : <span className="px-2.5 py-0.5 rounded-full bg-black/80 border border-neon/60 text-neon text-[11px] font-display font-bold whitespace-nowrap">⏳ Toca: preseleccionar</span>}
        </div>)}
      {hint && !queued && card && !dead && (
        <div className="absolute -top-3 left-0 right-0 flex justify-center pointer-events-none z-30">
          <motion.span className="px-2.5 py-0.5 rounded-full bg-neon text-black text-[11px] font-display font-bold whitespace-nowrap shadow-[0_0_14px_#7ff5ff99]" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: [0, -3, 0] }} transition={{ y: { repeat: Infinity, duration: 1.6 }, opacity: { duration: 0.3 } }}>Toca para actuar</motion.span>
        </div>)}
    </div>)
}
