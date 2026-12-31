import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import Card from './Card.jsx'
import CardBack from './CardBack.jsx'
import { usePreview } from './CardPreview.jsx'
import { handOf } from '../engine/index.js'
import TypeTriangle from './TypeTriangle.jsx'
import { Z } from '../ui/layers.js'
import { SoundSliders } from '../ui/SoundControl.jsx'

const portal = (node) => createPortal(node, document.body)

/** Panel de información (registro, tipos, opciones, descartes). Portal en <body> a Z.panel; el velo (opacidad, sin blur) cierra al pulsarlo. */
function LeaveButton({ onLeave, what = 'nivel' }) {
  const [sure, setSure] = useState(false)
  return sure
    ? <div className="flex items-center gap-2 text-sm"><span className="text-neutral-300">¿Abandonar {what === 'run' ? 'la run (cuenta como derrota)' : 'el nivel'}?</span>
        <button type="button" onClick={onLeave} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 font-semibold">Sí, abandonar</button>
        <button type="button" onClick={() => setSure(false)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">No</button></div>
    : <button type="button" onClick={() => setSure(true)} className="px-4 py-2 rounded-lg bg-white/10 hover:bg-red-600/80 text-sm font-semibold">Abandonar {what === 'run' ? 'run' : 'nivel'}</button>
}

/**
 * «Mazo rival»: TODAS las cartas que forman su mazo (personajes y objetos), a la vista, pero SIN decir dónde está cada una (mano, mazo, banquillo).
 * Lo único que se marca es lo público: la carta en el campo (ACTIVA), las caídas, las descartadas y los objetos ya usados.
 * Si el juego no conoce alguna carta (online: la del invitado llega oculta), se muestra boca abajo.
 */
function RivalDeck({ player, label }) {
  const { bind } = usePreview()
  const all = [...player.team, ...player.deck, ...player.items, ...player.discard]
  const mark = (c) => {
    if (c.uid === player.activeUid && !c.fainted) return ['ACTIVA', 'good']
    if (player.discard.some((d) => d.uid === c.uid)) return [c.kind === 'item' ? 'USADO' : 'DESCARTADA', 'bad']
    if (c.fainted) return ['CAÍDA', 'bad']
    return null
  }
  const chars = all.filter((c) => c.kind !== 'item'), items = all.filter((c) => c.kind === 'item')
  const Tile = ({ c }) => {
    const face = !c.hidden && c.name, m = mark(c)
    return (
      <div className="w-[104px] shrink-0" {...(face ? bind(c) : {})}>
        <div className={`relative ${m?.[1] === 'bad' ? 'opacity-60' : ''}`}>{face ? <Card card={c} glow={false} /> : <CardBack glow={false} variant={c.kind === 'item' ? 'item' : 'creature'} />}
          {m && <span className={`absolute -top-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[10px] font-display font-bold whitespace-nowrap ${m[1] === 'good' ? 'bg-neon text-black' : 'bg-red-500 text-white'}`}>{m[0]}</span>}</div>
        <p className="text-[11px] leading-tight text-center text-neutral-300 mt-1 break-words">{face ? c.name : 'Carta oculta'}</p>
      </div>)
  }
  const Row = ({ title, list }) => list.length > 0 && <section><h3 className="font-display text-xs tracking-[.14em] text-neutral-400 mb-2">{title} ({list.length})</h3><div className="flex flex-wrap gap-x-3 gap-y-4">{list.map((c) => <Tile key={c.uid} c={c} />)}</div></section>
  return (
    <div className="space-y-5" aria-label={`Mazo de ${label}`}>
      <p className="text-sm text-neutral-300 leading-snug">Estas son <b className="text-white">todas las cartas</b> de su mazo ({all.length}). No se sabe cuáles tiene en la mano ni cuáles le quedan por robar: solo se marca lo que ya ha salido a la mesa.</p>
      <Row title="PERSONAJES" list={chars} />
      <Row title="OBJETOS" list={items} />
    </div>)
}

export function InfoPanel({ panel, onClose, game, flag, sessionCode, onLeave, leaveWhat, notes, rivalPublic }) {
  const { state } = game
  const titles = { log: 'Registro de la partida', types: 'Ventajas de tipo', options: 'Opciones y atajos', discard: 'Descartes', rival: `Mazo de ${game.rivalLabel}`, leave: 'Rendirse' }
  const cards = (list) => list.length === 0 ? <p className="text-sm text-neutral-500">Vacío.</p>
    : <div className="flex flex-wrap gap-3">{list.map((c) => <div key={c.uid} className="w-[88px]"><Card card={c} glow={false} /><p className="text-[11px] leading-tight text-center text-neutral-300 mt-1">{c.name}</p></div>)}</div>
  return portal(
    <AnimatePresence>
      {panel && (
        <div key="info" className="fixed inset-0 grid place-items-center" style={{ zIndex: Z.panel }}>
          <motion.div className="absolute inset-0 bg-black/65" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={onClose} />
          <motion.section role="dialog" aria-label={titles[panel]} initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.18 }}
            className="relative w-[min(760px,94vw)] max-h-[82vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#0d0e1c] p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl font-bold tracking-wide">{titles[panel]}</h2>
              <button type="button" data-hit="close-panel" onClick={onClose} className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-semibold">Cerrar · Esc</button>
            </div>
            {panel === 'log' && <ul className="space-y-2">{state.log.slice(0, 30).map((l, i) => <li key={i} className="text-[15px] leading-snug text-neutral-200 border-l-2 border-white/15 pl-3" style={{ opacity: Math.max(0.5, 1 - i * 0.03) }}>{l}</li>)}</ul>}
            {panel === 'types' && (
              <div className="flex flex-col items-center gap-3"><TypeTriangle size={300} />
                <p className="text-sm text-neutral-300 leading-snug text-center">La flecha apunta al tipo al que vence: <b className="text-neon">+2</b> de daño. En sentido contrario, <b className="text-sky-300">−2</b>.</p></div>)}
            {panel === 'options' && (
              <div className="space-y-5">
                <div className="space-y-3">{flag('lighter', '🔥 Llevo mechero', 'Activa la pasiva de Álvaro Agustí (+2 ATK)')}{flag('scarf', '🧣 Pañoleta de este año', 'La Pañoleta del Pilar cura +2 extra')}</div>
                <div><h3 className="font-display text-sm tracking-[.14em] text-neutral-400 mb-2">SONIDO</h3><SoundSliders /></div>
                <div className="text-sm text-neutral-300 leading-relaxed"><b className="text-white">Atajos:</b> A atacar · D defender · O objeto · C cambiar · H habilidad · Esc cancelar/cerrar.<br />
                  <b className="text-white">Mano:</b> pasa el ratón para ver la carta; arrástrala al campo para usar un objeto o cambiar de personaje.</div>
                {notes?.length > 0 && (
                  <div><h3 className="font-display text-sm tracking-[.14em] text-neutral-400 mb-2">MEJORAS DE ESTE COMBATE</h3>
                    <ul className="space-y-2">{notes.map((n, i) => <li key={i} className="text-sm leading-snug"><span className={`font-display text-xs mr-2 px-2 py-0.5 rounded ${n.mine ? 'bg-emerald-400/20 text-emerald-300' : 'bg-red-400/20 text-red-300'}`}>{n.mine ? 'TÚ' : 'ENEMIGO'}</span><b>{n.icon} {n.name}</b> — <span className="text-neutral-300">{n.desc}</span></li>)}</ul></div>)}
                {onLeave && <LeaveButton onLeave={onLeave} what={leaveWhat} />}
                {sessionCode && <p className="text-sm text-neutral-400">Sala online: <b className="font-display text-neon tracking-[.2em]">{sessionCode}</b></p>}
              </div>)}
            {panel === 'leave' && (
              <div className="flex flex-col items-center gap-4 py-2 text-center">
                <p className="text-neutral-300 leading-snug max-w-[420px]">{leaveWhat === 'run' ? 'Si te rindes, la run termina y cuenta como derrota.' : 'Si te rindes, abandonas este combate y cuenta como derrota.'}</p>
                {onLeave ? <LeaveButton onLeave={onLeave} what={leaveWhat} /> : null}
              </div>)}
            {panel === 'rival' && <RivalDeck player={state.players.p2} label={game.rivalLabel} />}
            {panel === 'discard' && (
              <div className="space-y-5">
                <div><h3 className="font-display text-sm tracking-[.14em] text-neutral-400 mb-2">TUS DESCARTES ({state.players.p1.discard.length})</h3>{cards(state.players.p1.discard)}</div>
                <div><h3 className="font-display text-sm tracking-[.14em] text-neutral-400 mb-2">DESCARTES DEL RIVAL ({state.players.p2.discard.length})</h3>{cards(state.players.p2.discard)}</div>
              </div>)}
          </motion.section>
        </div>)}
    </AnimatePresence>)
}

/**
 * Confirmación al soltar una carta de personaje en el campo (cambiar). Enter confirma, Esc cancela.
 * Con un OBJETO solo aparece para «No puede sin su novio» cuando hay varios personajes en la mano: aquí se ELIGE el protector (`hand`).
 */
export function ConfirmDialog({ card, active, hand = [], onYes, onNo }) {
  const [guard, setGuard] = useState(null)
  const best = [...hand].sort((a, b) => b.hp - a.hp)[0]?.uid
  const pick = guard ?? best
  useEffect(() => { setGuard(null) }, [card?.uid])
  useEffect(() => {
    if (!card) return
    const on = (e) => { if (e.key === 'Enter') { e.preventDefault(); onYes(pick) } else if (e.key === 'Escape') { e.preventDefault(); onNo() } }
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true)
  }, [card, onYes, onNo, pick])
  const item = card?.kind === 'item'
  return portal(
    <AnimatePresence>
      {card && (
        <div key="confirm" className="fixed inset-0 grid place-items-center" style={{ zIndex: Z.confirm }}>
          <motion.div className="absolute inset-0 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={onNo} />
          <motion.div role="alertdialog" aria-label="Confirmar" initial={{ opacity: 0, scale: 0.92, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.16 }}
            className="relative flex gap-5 items-center rounded-2xl border border-white/20 bg-[#0d0e1c] p-6 w-[min(760px,94vw)]">
            <div className="w-[150px] shrink-0"><Card card={card} /></div>
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold leading-tight">{item ? `${card.name}: elige a tu protector` : `¿Cambiar a ${card.name}?`}</h2>
              <p className="text-sm text-neutral-300 leading-snug mt-2">{item ? card.text : `${active?.name ?? 'Tu carta'} se descartará y gastarás tu acción de este turno.`}</p>
              {item && (
                <div className="flex gap-3 mt-3 flex-wrap" role="radiogroup" aria-label="Protector">
                  {hand.map((c) => (
                    <button key={c.uid} type="button" role="radio" aria-checked={pick === c.uid} data-hit="guard-pick" onClick={() => setGuard(c.uid)}
                      className={`w-[84px] rounded-lg p-1 text-center transition-all ${pick === c.uid ? 'bg-neon/25 ring-2 ring-neon scale-105' : 'bg-white/5 opacity-70 hover:opacity-100'}`}>
                      <Card card={c} glow={false} /><span className="block text-[10px] leading-tight mt-1 break-words">{c.name}</span><span className="block text-[10px] text-neutral-400">❤ {c.hp}</span></button>))}
                </div>)}
              {item && <p className="text-xs text-neutral-500 mt-2">Gasta tu acción de este turno.</p>}
              <div className="flex gap-3 mt-5">
                <button type="button" data-hit="confirm-yes" autoFocus onClick={() => onYes(pick)} className="px-5 py-2 rounded-lg bg-neon text-black font-display font-bold">{item ? 'Sacar protector' : 'Cambiar'} · Enter</button>
                <button type="button" data-hit="confirm-no" onClick={onNo} className="px-5 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">Cancelar · Esc</button>
              </div>
            </div>
          </motion.div>
        </div>)}
    </AnimatePresence>)
}

/** Aviso breve (p. ej. «No es tu turno»). */
export function Toast({ toast }) {
  return portal(
    <AnimatePresence>
      {toast && <motion.div key={toast.key} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="fixed left-1/2 -translate-x-1/2 bottom-[34vh] px-5 py-2.5 rounded-full bg-red-950 border border-red-400/60 text-sm font-semibold pointer-events-none" style={{ zIndex: Z.toast }}>{toast.text}</motion.div>}
    </AnimatePresence>)
}
