import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import EfficacyOutline from '../ui/efficacyFlash.jsx'
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion'
import { FlipFace } from './Card.jsx'
import { AbilityAura, HealFx, DustPuff, ReviveFx } from './Effects.jsx'
import { usePreview } from './CardPreview.jsx'
import StatusBadges from './StatusBadges.jsx'
import { AtkPill } from './CombatStats.jsx'
import { getAbilityName } from '../engine/abilities.js'
import { TYPES } from '../data/types.js'

/**
 * Carta en el campo. Capas de animación (elementos separados, sin overflow:hidden → nada se recorta):
 *  1) motion.div exterior → SALIR AL CAMPO (el rival entra girando desde su dorso) / SALIDA: si cae, vuela a la pila de descartes
 *  2) motion.div «body»   → embestida al atacar, sacudida al recibir daño
 *  3) motion.div «ko»     → giro 3D: al caer se da la vuelta (boca abajo) y queda tumbada y torcida, como si hubiera caído mal
 *  4) overlays (Effects.jsx) → aura de habilidad, curación, polvo, daño flotante
 * La carta caída se queda tumbada en el campo hasta que se saca la siguiente; entonces vuela a la pila (#discard-<side>).
 */
export default function Fighter({ card, side, discard = [], fx, lastHit, revive, onClick, clickable, raised, menu, dropHint, noBadges, queued, locked, planning }) {
  const body = useAnimationControls()
  const slot = useRef(null)
  const { bind } = usePreview()
  const isP1 = side === 'p1'
  const dir = isP1 ? -1 : 1 // p1 embiste hacia arriba, p2 hacia abajo

  // Al salir, la carta vuela a la pila de descartes si ya está en ella (caída o cambiada); si no, vuelve a la mano (Chicos, que chapamos)
  const prevUid = useRef(null)
  const leaving = prevUid.current && prevUid.current !== card?.uid ? prevUid.current : null
  const toPile = !!leaving && discard.some((c) => c.uid === leaving)
  // El efecto de «Segunda oportunidad» dura ~2,2 s y se retira SOLO (aunque state.revive siga en el estado hasta que se elija sustituta)
  const [reviveKey, setReviveKey] = useState(null)
  useEffect(() => { if (!revive || !card || revive.uid !== card.uid) return; setReviveKey(revive.key); const t = setTimeout(() => setReviveKey(null), 2200); return () => clearTimeout(t) }, [revive?.key, card?.uid]) // eslint-disable-line
  const reviveShown = !!revive && !!card && revive.uid === card.uid && reviveKey === revive.key
  const rebornRef = useRef(null) // uid de la carta que renació en este campo (state.revive se borra al elegir sustituta, antes de que ella termine de salir)
  if (revive && card && revive.uid === card.uid) rebornRef.current = card.uid
  const reborn = !toPile && !!leaving && rebornRef.current === leaving // la que sale es la que renació (Segunda oportunidad): vuelve a la mano
  useEffect(() => { prevUid.current = card?.uid ?? null })
  const pileVector = () => {
    const pile = document.getElementById(`discard-${side}`), s = slot.current
    if (!pile || !s) return { x: 0, y: 0 }
    const a = pile.getBoundingClientRect(), b = s.getBoundingClientRect()
    return { x: a.left + a.width / 2 - (b.left + b.width / 2), y: a.top + a.height / 2 - (b.top + b.height / 2) }
  }
  const exitVariants = {
    out: (c) => (c?.toPile
      ? { ...pileVector(), scale: 0.42, rotate: dir * -35, opacity: 0, transition: { duration: 0.75, ease: 'easeInOut', opacity: { delay: 0.6, duration: 0.15 } } }
      : c?.reborn
        ? { opacity: 0, scale: 0.5, y: isP1 ? '120%' : '-120%', transition: { duration: 0.7, ease: 'easeIn' } } // ✨ renacida: vuelve a la mano (no cae ni va a descartes)
        : { opacity: 0, scale: 0.6, y: isP1 ? '60%' : '-60%', transition: { duration: 0.4 } }),
  }

  // Curación: se detecta cuando la vida de la MISMA carta sube
  const prev = useRef({ uid: null, hp: 0 })
  const [heal, setHeal] = useState(null)
  useEffect(() => {
    if (!card) return
    if (prev.current.uid === card.uid && card.hp > prev.current.hp) setHeal({ amount: card.hp - prev.current.hp, key: Date.now() })
    prev.current = { uid: card.uid, hp: card.hp }
  }, [card?.uid, card?.hp])
  useEffect(() => { if (!heal) return; const t = setTimeout(() => setHeal(null), 1500); return () => clearTimeout(t) }, [heal?.key])

  // Destellos: capa superpuesta que solo cambia su opacidad (barato). Antes se animaba filter: brightness() sobre la imagen, que obliga a repintarla en cada fotograma.
  const [flash, setFlash] = useState(null)
  useEffect(() => { // atacar / habilidad / objeto
    if (!fx || fx.attacker !== side) return
    if (fx.kind === 'defend') { setFlash({ key: Date.now(), color: 'rgba(56,189,248,.5)' })
      body.start({ scale: [1, 0.94, 1.04, 1], transition: { duration: 0.5 } }) }
    else if (fx.kind === 'attack')
      body.start({ y: ['0%', `${-dir * 10}%`, `${dir * 82}%`, '0%'], scale: [1, 1, 1.12, 1], transition: { duration: 0.7, times: [0, 0.3, 0.55, 1], ease: 'easeInOut' } })
    else
      { setFlash({ key: Date.now(), color: `${TYPES[card?.type]?.color ?? '#fff'}99` }); body.start({ scale: [1, 1.1, 1], y: ['0%', '-4%', '0%'], transition: { duration: 0.7 } }) }
  }, [fx?.key])

  useEffect(() => { // recibir daño
    if (!lastHit || !card || lastHit.uid !== card.uid) return
    setFlash({ key: Date.now(), color: 'rgba(255,255,255,.75)' }); body.start({ x: [0, -14, 14, -9, 9, 0], transition: { duration: 0.5 } })
  }, [lastHit?.key])

  const dead = !!card?.fainted
  const defending = !!card?.statuses.some((s) => s.id === 'defend')
  const pct = card ? Math.max(0, (card.hp / card.maxHp) * 100) : 0
  const color = card ? TYPES[card.type]?.color : '#fff'
  const hpColor = pct > 50 ? '#4ade80' : pct > 25 ? '#facc15' : '#f87171'

  // Variantes de la capa «ko»: viva (el rival llega girando desde el dorso) y caída (se da la vuelta y queda tumbada)
  const koVariants = {
    alive: { rotateY: 0, rotateZ: 0, x: '0%', y: '0%', scale: 1, transition: { duration: 0.7, delay: isP1 ? 0 : 0.25, ease: 'easeOut' } },
    dead: { rotateY: [0, 90, 180, 180, 180], rotateZ: [0, dir * 10, dir * 35, dir * 80, dir * 72], x: ['0%', '0%', '6%', '16%', '14%'],
      y: ['0%', '-20%', '-6%', '8%', '5%'], scale: [1, 1.1, 1.03, 0.95, 0.96], transition: { duration: 1.1, delay: 0.5, times: [0, 0.3, 0.55, 0.82, 1], ease: 'easeOut' } },
  }
  return (
    <div ref={slot} className="relative" data-tut={noBadges ? undefined : side === 'p1' ? 'game-mine' : 'game-rival'} style={{ width: 'var(--cw)', aspectRatio: '410/573', marginBottom: 92, zIndex: fx?.attacker === side ? 40 : 10 }}>
      <motion.div className="absolute left-[4%] right-[4%] -bottom-3 h-6 rounded-[50%]" style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,.75), transparent 70%)' }}
        key={card?.uid} initial={{ scaleX: 0.2, opacity: 0 }} animate={{ scaleX: dead ? 1.5 : 1, opacity: 1 }} transition={{ delay: 0.35, duration: 0.4 }} />
      <AnimatePresence mode="wait" custom={{ toPile, reborn }}>
        {card && (
          <motion.div key={card.uid} className="absolute inset-0" variants={exitVariants} exit="out"
            initial={{ y: isP1 ? '130%' : '-130%', opacity: 0, scale: 0.5, rotate: isP1 ? -8 : 8 }}
            animate={{ y: 0, opacity: 1, scale: 1, rotate: 0, transition: { type: 'spring', stiffness: 130, damping: 15 } }}>
            <motion.div animate={body} className="absolute inset-0" style={{ transformOrigin: '50% 60%' }}>
              <div className={dead || raised ? '' : 'bob'} style={{ animationDelay: isP1 ? '0s' : '-1.6s' }}>
                <div data-hit={clickable ? 'fighter' : undefined} className="pointer-events-auto" onClick={clickable ? onClick : undefined} {...(dead ? {} : bind(card))} tabIndex={dead ? -1 : 0}
                  onKeyDown={(e) => clickable && (e.key === 'Enter' || e.key === ' ') && onClick?.()} role={clickable ? 'button' : undefined} aria-label={clickable ? `Acciones de ${card.name}` : undefined}
                  style={{ cursor: clickable ? 'pointer' : 'default', transform: isP1 ? 'none' : 'perspective(900px) rotateX(6deg)', perspective: 900 }}>
                  <motion.div variants={koVariants} initial={{ rotateY: isP1 ? 0 : 180 }} animate={dead ? 'dead' : 'alive'} style={{ transformStyle: 'preserve-3d', transformOrigin: '50% 60%' }}>
                    <FlipFace card={card} />
                  </motion.div>
                </div>
              </div>
              {!dead && <EfficacyOutline uid={card.uid} />}
              {flash && !dead && <motion.div key={flash.key} className="absolute inset-0 pointer-events-none" style={{ background: flash.color, borderRadius: '8% / 5.8%' }} initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.45 }} />}
              <AnimatePresence>
                {!dead && (
                  <motion.div exit={{ opacity: 0 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    {defending && <motion.div className="absolute inset-[-4px] rounded-[10px] pointer-events-none" style={{ boxShadow: '0 0 0 2px #38bdf8, 0 0 22px #38bdf8aa' }}
                      initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: [0.7, 1, 0.7], scale: 1 }} transition={{ opacity: { repeat: Infinity, duration: 1.6 }, scale: { duration: 0.25 } }} />}
                    {!noBadges && <StatusBadges card={card} />}{/* bufos y debufos: iconos junto a la carta, con explicación al pasar el ratón */}
                    {/* Vida: cifras grandes con números tabulares + barra con estela del daño */}
                    <div className="absolute top-full mt-3 left-[-6%] right-[-6%] pointer-events-none">
                      <div className="flex items-center justify-between gap-1 px-0.5 font-display">
                        <span className="pointer-events-auto"><AtkPill card={card} /></span>
                        <span className="leading-none tabular-nums" style={{ color: hpColor }}>
                          <span className="text-[22px] font-bold" style={{ textShadow: '0 2px 6px #000' }}>{card.hp}</span>
                          <span className="text-[13px] font-semibold text-neutral-400"> / {card.maxHp}</span>
                        </span>
                      </div>
                      <div className="relative h-2.5 mt-1 rounded-full bg-black/60 ring-1 ring-white/15 overflow-hidden">
                        <motion.div className="absolute inset-y-0 left-0 bg-white/70" animate={{ width: `${pct}%` }} transition={{ delay: 0.45, duration: 0.5 }} />{/* estela del daño */}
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
                  <motion.div key={lastHit.key} className="text-center"
                    initial={{ opacity: 0, y: 0, scale: 0.6 }} animate={{ opacity: [0, 1, 1, 0], y: -70, scale: [0.6, 1.4, 1.2, 1.2] }} transition={{ duration: 1.1, delay: 0.05 }}>
                    <div className="text-4xl font-black text-red-400 font-display" style={{ textShadow: '0 2px 8px #000' }}>−{lastHit.damage}</div>
                    {(lastHit.damage === 0 || lastHit.typeMod !== 0) && <div className="text-xs font-bold whitespace-nowrap" style={{ textShadow: '0 1px 4px #000', color: lastHit.typeMod > 0 && lastHit.damage > 0 ? '#fde047' : '#fff' }}>
                      {lastHit.damage === 0 ? 'Sin daño' : lastHit.typeMod > 0 ? '¡Muy eficaz! +2' : 'Resistido −2'}</div>}
                  </motion.div>
                </div>)}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Arrastrar una carta de la mano: zona de soltar (ok → se puede jugar; si no, muestra el motivo) */}
      {dropHint && (
        <motion.div className="absolute pointer-events-none" style={{ inset: -14, borderRadius: 16, border: `3px dashed ${dropHint.reason ? '#f87171' : '#7ff5ff'}`, background: dropHint.over ? (dropHint.reason ? 'rgba(248,113,113,.18)' : 'rgba(127,245,255,.2)') : 'transparent' }}
          initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: dropHint.over ? 1.04 : 1 }} transition={{ duration: 0.15 }}>
          <span className="absolute -top-9 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-display font-bold whitespace-nowrap" style={{ background: dropHint.reason ? '#7f1d1d' : '#0e7490', color: '#fff' }}>
            {dropHint.reason ?? (dropHint.card.kind === 'item' ? `Suelta para usar ${dropHint.card.name}` : `Suelta para cambiar a ${dropHint.card.name}`)}</span>
        </motion.div>)}
      {/* Pista: tu carta es clicable → abre el menú de acciones (ver ActionMenu.jsx). Fuera de tu momento: preselección; con acción guardada, su etiqueta (🔒 si ya no se puede cambiar) */}
      {clickable && !raised && !dead && !dropHint && (
        <div className="absolute -top-4 left-0 right-0 flex justify-center pointer-events-none z-30">
          {queued
            ? <motion.span key={queued.key} className="px-3 py-1 rounded-full text-[11px] font-display font-bold tracking-wide whitespace-nowrap text-black" data-testid="queue-pill" style={{ background: locked ? '#f59e0b' : '#7ff5ff', boxShadow: `0 0 16px ${locked ? '#f59e0b' : '#7ff5ff'}99` }}
              initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 16 }}>{locked ? '🔒' : '⏳'} {queued.icon} {queued.label}</motion.span>
            : planning
              ? <span className="px-3 py-1 rounded-full bg-black/80 border border-neon/60 text-neon text-[11px] font-display font-bold tracking-wide whitespace-nowrap">⏳ Pulsa para preseleccionar</span>
              : <motion.span className="px-3 py-1 rounded-full bg-neon text-black text-[11px] font-display font-bold tracking-wide whitespace-nowrap shadow-[0_0_16px_#7ff5ff99]"
                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: [0, -3, 0] }} transition={{ y: { repeat: Infinity, duration: 1.6 }, opacity: { duration: 0.3 } }}>Pulsa para actuar</motion.span>}
        </div>)}
      {menu}
    </div>
  )
}
