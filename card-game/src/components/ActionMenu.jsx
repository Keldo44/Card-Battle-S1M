import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import Card from './Card.jsx'
import { Z } from '../ui/layers.js'
import { getAbilityName, getAbilityText, isPassive, getUseAbility } from '../engine/abilities.js'
import { computeDamage } from '../engine/combat.js'
import { handOf } from '../engine/index.js'
import { OPTION_OF } from '../engine/queue.js'
import { TYPES } from '../data/types.js'

const NODE_W = 212, NODE_H = 72
const ASPECT = 573 / 410

/**
 * Menú de acciones «patas de araña». Se despliega desde TU carta del campo al pulsarla:
 *   · 4 patas (Atacar · Defender · Objeto · Cambiar) con rodilla, que se dibujan al abrir;
 *   · una forma distinta (hexágono) FUERA del selector para la habilidad (efecto previo, no gasta turno);
 *   · al pasar el ratón una opción se amplía y resalta, las demás se atenúan; el fondo se atenúa con [data-menu=open] (index.css).
 * EXTENSIÓN (nuevas acciones): añade una entrada a `options` con su `slot` (ver LEGS) y su handler.
 * Se pinta con PORTAL en <body> (capas Z.dim / Z.menu), colocado con coordenadas de pantalla medidas sobre tu carta: así ningún
 * contexto de apilamiento del tablero o de la mano puede taparlo ni quitarle clics. El velo es un div con opacidad (barato; sin blur).
 * Tu carta se repite por encima del velo como «foco» y pulsarla (o el velo, o Esc) cierra el menú.
 */
const LEGS = { // signo X (derecha +1 / izquierda −1) y signo Y (arriba −1 / abajo +1) de cada pata
  attack: { sx: 1, sy: -1 }, item: { sx: 1, sy: 1 }, defend: { sx: -1, sy: -1 }, swap: { sx: -1, sy: 1 },
}

export default function ActionMenu({ game }) {
  const anchor = useRef(null)
  const [r, setR] = useState(null) // { cx, cy, w }: centro y ancho de tu carta en pantalla
  useLayoutEffect(() => {
    const measure = () => { const el = anchor.current?.parentElement; if (!el) return; const b = el.getBoundingClientRect(); setR({ cx: b.left + b.width / 2, cy: b.top + b.height / 2, w: b.width }) }
    measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure)
  }, [])
  return (<><span ref={anchor} aria-hidden className="absolute inset-0 pointer-events-none" />{r && createPortal(<MenuLayer game={game} r={r} />, document.body)}</>)
}

function MenuLayer({ game, r }) {
  const { closeMenu, myActive, foeActive, state, typeMod, cantAct, canItemNow, canSwapNow, canAbilityNow, swapBlocked, free, canIssue,
    attack, defend, ability, pass, startPick, queued, queueLocked, cancelQueue } = game
  const qId = queued ? OPTION_OF[queued.action.type] : null // opción que ya está en cola (se resalta; elegir otra la sustituye)
  const frozen = queueLocked                                   // margen de bloqueo: no se puede cambiar ni cancelar
  const w = r.w
  const [hov, setHov] = useState(null)
  const h = w * ASPECT
  const p1 = state.players.p1

  const fixed = myActive.statuses.find((s) => s.id === 'atk_fixed')
  const est = computeDamage(myActive, foeActive, { hand: handOf(p1), lighter: !!state.flags.p1.lighter, typeBonus: p1.perks?.includes('estratega') ? 1 : 0 }, fixed ? { fixed: fixed.value } : {}).damage
  const noAct = 'Tu carta no puede actuar ahora.'
  const itemWhy = p1.items.length === 0 ? 'No tienes objetos.' : p1.noItems > 0 ? 'Estás lleno: sin objetos este turno.' : 'No puedes usar objetos ahora.'
  const swapWhy = state.itemsOnly ? 'Solo puedes usar objetos.' : swapBlocked === 'hp' ? 'Necesitas más de la mitad de vida.' : swapBlocked === 'locked' ? 'Tu carta no puede cambiar ahora.' : 'No puedes cambiar ahora.'

  const options = [
    { id: 'attack', title: 'Atacar', key: 'A', icon: '⚔', color: '#ef4444', ok: !cantAct, onSelect: attack,
      sub: cantAct ? noAct : <>Daño estimado <b className="text-white">{est}</b>{typeMod !== 0 && !fixed && <b className={typeMod > 0 ? 'text-yellow-300' : 'text-sky-300'}> ({typeMod > 0 ? 'muy eficaz +2' : 'resistido −2'})</b>}</> },
    { id: 'defend', title: 'Defender', key: 'D', icon: '🛡', color: '#38bdf8', ok: !cantAct, onSelect: defend,
      sub: cantAct ? noAct : 'Recibes la mitad de daño (a la baja) el próximo turno.' },
    { id: 'item', title: 'Objeto', key: 'O', icon: '🎒', color: '#fbbf24', ok: canItemNow, onSelect: () => startPick('item'),
      sub: canItemNow ? `Elige uno de tus ${p1.items.length} objeto${p1.items.length === 1 ? '' : 's'} en la mano.` : itemWhy },
    { id: 'swap', title: 'Cambiar', key: 'C', icon: '⇄', color: '#4ade80', ok: canSwapNow, onSelect: () => startPick('swap'),
      sub: canSwapNow ? 'Elige otro personaje. El actual se descarta.' : swapWhy },
  ]

  const abName = getAbilityName(myActive), hasUse = !!getUseAbility(myActive)
  const typeColor = TYPES[myActive.type]?.color ?? '#a855f7'
  const abState = hasUse ? (myActive.abilityUsed ? 'used' : canAbilityNow ? 'ready' : 'blocked') : 'passive'

  const dim = (id) => hov && hov !== id
  const nodeX = (sx) => sx * (0.5 * w + 95 + NODE_W / 2)
  const gem = { x: -(0.5 * w + 40 + 80), y: 0 }

  const leg = (id, i) => {
    const { sx, sy } = LEGS[id], on = hov === id
    const pts = [[sx * 0.5 * w, sy * 0.12 * h], [sx * (0.5 * w + 55), sy * 0.74 * h], [sx * (0.5 * w + 95), sy * 0.5 * h]]
    const d = `M${pts.map((p) => p.join(',')).join(' L')}`
    const o = options.find((x) => x.id === id)
    return (
      <g key={id} style={{ opacity: dim(id) ? 0.25 : 1, transition: 'opacity .2s' }}>
        <motion.path d={d} fill="none" stroke={o.color} strokeOpacity={on ? 0.35 : 0.18} strokeWidth={on ? 14 : 9} strokeLinejoin="round" strokeLinecap="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ pathLength: 0, transition: { duration: 0.18 } }} transition={{ duration: 0.38, delay: 0.04 + i * 0.05, ease: 'easeOut' }} />
        <motion.path d={d} fill="none" stroke={o.color} strokeWidth={on ? 5 : 3} strokeLinejoin="round" strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: o.ok ? 1 : 0.45 }} exit={{ pathLength: 0, opacity: 0, transition: { duration: 0.18 } }}
          transition={{ duration: 0.38, delay: 0.04 + i * 0.05, ease: 'easeOut' }} />
        <motion.circle cx={pts[1][0]} cy={pts[1][1]} r={on ? 6 : 4.5} fill={o.color} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2 + i * 0.05, type: 'spring', stiffness: 400, damping: 16 }} />
      </g>)
  }

  return (<>
    <motion.div className="fixed inset-0" style={{ zIndex: Z.dim, background: 'rgba(4,4,12,.74)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onPointerDown={closeMenu} />
    <div className="fixed w-0 h-0" style={{ left: r.cx, top: r.cy, zIndex: Z.menu, filter: 'saturate(0.85)' }} onMouseLeave={() => setHov(null)} role="menu" aria-label="Acciones de la carta">
      <div className="absolute cursor-pointer" style={{ left: -w / 2, top: -h / 2, width: w }} onClick={closeMenu} aria-hidden><Card card={myActive} /></div>
      <svg width="1" height="1" className="absolute left-0 top-0 pointer-events-none" style={{ overflow: 'visible' }} aria-hidden>
        {options.map((o, i) => leg(o.id, i))}
        {abName && ( // hilo de la habilidad
          <motion.line x1={-0.5 * w} y1={0} x2={gem.x + 80} y2={0} stroke="#c084fc" strokeWidth="2.5" strokeDasharray="5 5" strokeLinecap="round"
            style={{ opacity: dim('ability') ? 0.25 : 1, transition: 'opacity .2s' }} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.3, delay: 0.1 }} />)}
      </svg>

      {options.map((o, i) => {
        const { sx, sy } = LEGS[o.id], on = hov === o.id
        return (
          <div key={o.id} className="absolute" style={{ left: nodeX(sx), top: sy * 0.5 * h, width: NODE_W, transform: 'translate(-50%,-50%)' }}>
            <motion.button type="button" role="menuitem" data-hit="menu-item" disabled={!o.ok || !canIssue || frozen} onClick={o.onSelect} onMouseEnter={() => setHov(o.id)} onFocus={() => setHov(o.id)} onBlur={() => setHov(null)}
              initial={{ opacity: 0, scale: 0.3, x: -sx * 60 }}
              animate={{ opacity: dim(o.id) ? 0.4 : 1, scale: on ? 1.14 : dim(o.id) ? 0.93 : 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.3, transition: { duration: 0.15 } }}
              transition={{ type: 'spring', stiffness: on || dim(o.id) ? 380 : 260, damping: 22, delay: hov ? 0 : 0.14 + i * 0.05 }}
              className={`relative w-full text-left rounded-2xl border px-3.5 py-2.5 ${o.ok && !frozen ? 'cursor-pointer' : 'cursor-not-allowed'}`}
              style={{ minHeight: NODE_H, background: on && o.ok ? `linear-gradient(135deg, ${o.color}55, rgba(10,10,22,.97))` : 'rgba(10,10,22,.96)', borderColor: o.ok ? o.color : 'rgba(255,255,255,.18)',
                boxShadow: qId === o.id ? `0 0 0 3px ${o.color}, 0 0 30px ${o.color}aa` : on && o.ok ? `0 0 28px ${o.color}99, inset 0 0 14px ${o.color}33` : `0 6px 18px rgba(0,0,0,.55)`, opacity: o.ok ? undefined : 0.55 }}>
              {qId === o.id && <span className="absolute -top-3 right-3 px-2 py-0.5 rounded-full text-[10px] font-display font-black text-black" style={{ background: o.color }}>{frozen ? '🔒 FIJADA' : '⏳ EN COLA'}</span>}
              <span className="flex items-center gap-2">
                <span className="text-xl leading-none" aria-hidden>{o.icon}</span>
                <span className="font-display text-[20px] font-bold leading-none flex-1" style={{ color: o.ok ? o.color : '#9ca3af' }}>{o.title}</span>
                <kbd className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/50 border border-white/15 text-neutral-300">{o.key}</kbd>
              </span>
              <span className="block text-[12px] leading-snug text-neutral-300 mt-1.5">{o.sub}</span>
            </motion.button>
          </div>)
      })}

      {abName && (
        <div className="absolute" style={{ left: gem.x, top: gem.y, width: 160, transform: 'translate(-50%,-50%)' }}>
          <motion.button type="button" role="menuitem" disabled={abState !== 'ready' || frozen} onClick={ability} onMouseEnter={() => setHov('ability')} onFocus={() => setHov('ability')} onBlur={() => setHov(null)}
            title={getAbilityText(myActive)}
            initial={{ opacity: 0, scale: 0.2, rotate: -40 }}
            animate={{ opacity: dim('ability') ? 0.4 : 1, scale: hov === 'ability' ? 1.18 : dim('ability') ? 0.93 : 1, rotate: 0 }} exit={{ opacity: 0, scale: 0.2, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 300, damping: 20, delay: hov ? 0 : 0.28 }}
            className={`relative block w-full ${abState === 'ready' ? 'cursor-pointer' : 'cursor-not-allowed'}`} style={{ height: 90 }}>
            {abState === 'ready' && <span className="absolute" style={{ inset: -7, clipPath: 'polygon(14% 0, 86% 0, 100% 50%, 86% 100%, 14% 100%, 0 50%)', background: '#c084fc', opacity: hov === 'ability' ? 0.5 : 0.28 }} />}
            {/* Hexágono: forma distinta a las cuatro píldoras de acción */}
            <span className="absolute inset-0" style={{ clipPath: 'polygon(14% 0, 86% 0, 100% 50%, 86% 100%, 14% 100%, 0 50%)', background: abState === 'ready' ? 'linear-gradient(135deg,#c084fc,#7e22ce)' : '#3f3f46' }} />
            <span className="absolute" style={{ inset: 3, clipPath: 'polygon(14% 0, 86% 0, 100% 50%, 86% 100%, 14% 100%, 0 50%)', background: `radial-gradient(circle at 50% 30%, ${typeColor}33, #12081f 75%)` }} />
            <span className="absolute inset-0 flex flex-col items-center justify-center text-center px-[17%]">
              <span className="text-[9px] font-semibold tracking-[.16em] text-purple-200/80">{abState === 'passive' ? 'PASIVA' : abState === 'used' ? 'USADA' : 'HABILIDAD · H'}</span>
              <span className="font-display text-[13px] font-bold leading-tight text-white mt-0.5">{abName}</span>
            </span>
          </motion.button>
          {hov === 'ability' && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="absolute left-1/2 top-full mt-3 -translate-x-1/2 w-60 rounded-xl bg-black/90 border border-purple-400/50 p-2.5 text-[12px] leading-snug text-neutral-200 z-10">
              {getAbilityText(myActive)}
              <span className="block mt-1 text-purple-300">{abState === 'ready' ? 'Se activa antes de tu acción; no gasta turno.' : abState === 'used' ? 'Ya la has usado con esta carta.' : abState === 'passive' ? 'Siempre activa.' : 'No disponible ahora.'}</span>
            </motion.div>)}
        </div>)}

      {/* Cola de acción: qué hay guardado, si se puede cambiar y cómo cancelarla */}
      {(queued || !free) && (
        <motion.div className="absolute text-center" style={{ left: 0, top: -0.5 * h - 14, transform: 'translate(-50%,-100%)', width: 330 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} data-testid="queue-chip">
          {queued
            ? <div className="inline-flex items-center gap-2.5 rounded-2xl border-2 px-4 py-2 bg-black/90" style={{ borderColor: frozen ? '#f59e0b' : '#7ff5ff' }}>
              <span className="text-xl leading-none" aria-hidden>{frozen ? '🔒' : '⏳'}</span>
              <span className="text-left leading-tight"><b className="block font-display text-[15px]">{queued.icon} {queued.label}</b><span className="text-[11px] text-neutral-300">{frozen ? 'Fijada: se ejecuta ahora mismo.' : 'En cola: elige otra para cambiarla.'}</span></span>
              {!frozen && <button type="button" onClick={cancelQueue} data-hit="queue-cancel" className="ml-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-red-600/70 text-[12px] font-semibold">Quitar</button>}
            </div>
            : <p className="inline-block rounded-xl bg-black/85 border border-neon/50 px-3 py-1.5 text-[12px] text-neutral-200 leading-snug">⏳ Aún no es tu momento: lo que elijas <b className="text-neon">se guarda y se ejecuta solo</b>.</p>}
        </motion.div>)}

      {cantAct && (
        <div className="absolute" style={{ left: 0, top: 0.5 * h + 30, transform: 'translateX(-50%)' }}>
          <motion.button type="button" onClick={pass} disabled={!canIssue || frozen} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} whileHover={{ scale: 1.06 }}
            className="px-4 py-2 rounded-full bg-white text-black font-display font-bold text-sm whitespace-nowrap">Pasar turno</motion.button>
        </div>)}
    </div>
  </>)
}
