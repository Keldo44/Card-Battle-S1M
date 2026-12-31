import { useEffect, useState } from 'react'
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion'
import MFighter from './MFighter.jsx'
import CardBack from '../components/CardBack.jsx'
import { ItemFlash } from '../components/Effects.jsx'
import { KOS_TO_WIN, handOf, getActive, getGuard } from '../engine/index.js'
import { Z } from '../ui/layers.js'

const Pips = ({ n }) => (
  <span className="flex items-center gap-1" aria-label={`${n} de ${KOS_TO_WIN} bajas`}>
    {Array.from({ length: KOS_TO_WIN }, (_, i) => <motion.span key={i} className={`w-2.5 h-2.5 rounded-full border-2 ${i < n ? 'bg-red-500 border-red-500' : 'border-white/40'}`} animate={i < n ? { scale: [1, 1.8, 1] } : { scale: 1 }} transition={{ duration: 0.5 }} />)}
  </span>)
const Chip = ({ l, v }) => <span className="inline-flex items-baseline gap-1 px-1.5 py-0.5 rounded-md bg-white/[.08]"><span className="text-[8px] tracking-wider text-neutral-400">{l}</span><b className="font-display text-[12px] tabular-nums">{v}</b></span>

/** Marcador compacto (columna izquierda del campo): nombre completo (puede ocupar 2 líneas, nunca se corta), bajas y recuentos. Del rival (secreto) solo cifras. */
function Info({ label, player, secret, onTap }) {
  return (
    <button type="button" data-tut={secret ? undefined : 'game-info'} onClick={onTap} disabled={!onTap} className="m-press absolute left-2 top-1 w-[96px] text-left rounded-xl bg-black/55 border border-white/10 px-2 py-1.5 pointer-events-auto disabled:pointer-events-none" style={{ zIndex: Z.hud }} aria-label={`${label}: ${player.faintedCount} bajas`}>
      <span className="block font-display text-[10px] font-bold tracking-[.08em] text-neutral-200 leading-tight break-words">{label}</span>
      <span className="flex mt-1.5"><Pips n={player.faintedCount} /></span>
      <span className="flex flex-wrap gap-1 mt-1.5">{secret && <><Chip l="MANO" v={handOf(player).length} /><Chip l="OBJ" v={player.items.length} /></>}<Chip l="MAZO" v={player.deck.length} /></span>
      {secret && <span className="block mt-1 text-[9px] text-neon font-semibold">👁 Ver mazo</span>}
    </button>)
}

/** Pila de descartes (columna derecha, abajo). El id «discard-<side>» es el DESTINO del vuelo de las cartas caídas (ver MFighter). */
function Pile({ side, cards, onOpen }) {
  const n = cards.length, shown = Math.min(n, 3)
  return (
    <button type="button" onClick={onOpen} aria-label={`Descartes ${side === 'p1' ? 'tuyos' : 'del rival'}: ${n}`} className="m-press absolute right-2 bottom-1 flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-xl bg-black/55 border border-white/10 pointer-events-auto" style={{ zIndex: Z.hud }}>
      <span id={`discard-${side}`} className="relative block" style={{ width: 24, height: 34 }}>
        {n === 0 ? <span className="absolute inset-0 rounded-md border-2 border-dashed border-white/30" />
          : Array.from({ length: shown }, (_, i) => <span key={i} className="absolute inset-0" style={{ transform: `translate(${i * 1.5}px, ${-i * 2}px) rotate(${(i - 1) * 5}deg)` }}><CardBack glow={false} /></span>)}
      </span>
      <span className="leading-tight text-left"><span className="block text-[8px] tracking-wider text-neutral-400">DESCARTES</span><motion.b key={n} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="inline-block font-display text-[14px] tabular-nums">{n}</motion.b></span>
    </button>)
}

/** PROTECTOR de «No puede sin su novio»: segunda carta a la izquierda de la defendida, más pequeña, que recibe todos los golpes. Siempre montada para animar su salida. */
function GuardSlot({ side, player, lastHit, onTap }) {
  const g = getGuard(player) ?? null
  return (
    <div className="absolute right-full pointer-events-none" style={{ '--cw': 'var(--gw)', top: '38%', marginRight: 'calc(var(--cw) * -0.12)', zIndex: 0 }} data-testid={`guard-${side}`}>
      <MFighter side={side} card={g} discard={player.discard} lastHit={lastHit} noBadges onClick={onTap} />
      {g && <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-sky-400 text-black text-[9px] font-display font-bold whitespace-nowrap">🛡 PROTECTOR</span>}
    </div>)
}

/**
 * Tablero móvil (vertical): [campo rival] [tu campo] y la franja de la mano (MHand) debajo, reservada en MGame con --hh → sin solapes por construcción.
 * Suelo plano (sin perspectiva 3D), halo del turno por opacidad y sacudida al golpe súper eficaz. Los avisos centrales (banner) no capturan toques.
 */
export default function MBoard({ game, onInspect, onTapMine, onPanel, hint }) {
  const { state, fx } = game
  const p1 = state.players.p1, p2 = state.players.p2, shake = useAnimationControls()
  const [banner, setBanner] = useState(null)
  useEffect(() => { if (!state.banner) return; const b = state.banner; setBanner(b); setTimeout(() => setBanner((cur) => (cur?.key === b.key ? null : cur)), 1500) }, [state.banner?.key]) // sin cleanup: el aviso debe retirarse aunque el estado lo borre antes
  const [flash, setFlash] = useState(0)
  useEffect(() => { const h = state.lastHit; if (!h || h.damage <= 0 || h.typeMod <= 0) return; shake.start({ x: [0, -6, 6, -4, 4, 0], transition: { duration: 0.4 } }); setFlash(h.key) }, [state.lastHit?.key])
  const mine = (state.pendingSwap ?? state.turn) === 'p1', ring = (c) => ({ background: `radial-gradient(ellipse at center, ${c}, transparent 68%)` })
  const a2 = getActive(p2), a1 = getActive(p1)
  return (
    <motion.div animate={shake} className="relative flex-1 min-h-0">
      <div className="m-floor" aria-hidden />
      <motion.div className="absolute left-1/2 -translate-x-1/2 w-[80%] h-32 pointer-events-none" style={{ top: '60%', ...ring('rgba(127,245,255,.22)') }} animate={{ opacity: mine ? 1 : 0 }} transition={{ duration: 0.5 }} />
      <motion.div className="absolute left-1/2 -translate-x-1/2 w-[80%] h-32 pointer-events-none" style={{ top: '6%', ...ring('rgba(239,68,68,.2)') }} animate={{ opacity: mine ? 0 : 1 }} transition={{ duration: 0.5 }} />
      <div className="relative h-full flex flex-col" style={{ zIndex: Z.board, paddingTop: 6 }}>
        <div className="relative flex-1 min-h-0 grid place-items-center">
          <Info label={game.rivalLabel.toUpperCase()} player={p2} secret onTap={() => onPanel('rival')} />
          <Pile side="p2" cards={p2.discard} onOpen={() => onPanel('discard')} />
          <div className="relative"><MFighter side="p2" card={a2} discard={p2.discard} fx={fx} lastHit={state.lastHit} revive={state.revive} onClick={() => a2 && onInspect(a2)} /><GuardSlot side="p2" player={p2} lastHit={state.lastHit} onTap={() => getGuard(p2) && onInspect(getGuard(p2))} /></div>
        </div>
        <div className="relative flex-1 min-h-0 grid place-items-center">
          <Info label="TÚ" player={p1} />
          <Pile side="p1" cards={p1.discard} onOpen={() => onPanel('discard')} />
          <div className="relative"><GuardSlot side="p1" player={p1} lastHit={state.lastHit} onTap={() => getGuard(p1) && onInspect(getGuard(p1))} />
            <MFighter side="p1" card={a1} discard={p1.discard} fx={fx} lastHit={state.lastHit} revive={state.revive} tap onClick={onTapMine} hint={hint} queued={game.queued} locked={game.queueLocked} planning={game.canIssue && !game.free} /></div>
        </div>
      </div>
      <AnimatePresence>{flash > 0 && <motion.div key={flash} className="fixed inset-0 pointer-events-none bg-white" style={{ zIndex: Z.dim - 1 }} initial={{ opacity: 0.3 }} animate={{ opacity: 0 }} transition={{ duration: 0.4 }} />}</AnimatePresence>
      <div className="absolute inset-0 grid place-items-center pointer-events-none" style={{ zIndex: Z.hud + 5 }}>
        <AnimatePresence>{banner && <motion.div key={banner.key} className="mx-4 max-w-[92vw] text-center px-5 py-2 rounded-2xl bg-black border border-neon text-[17px] font-extrabold leading-snug" initial={{ opacity: 0, scale: 0.6, rotate: -5 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 1.2 }}>{banner.text}</motion.div>}</AnimatePresence>
      </div>
      <AnimatePresence>{fx?.kind === 'item' && fx.item && <ItemFlash key={fx.key} item={fx.item} side={fx.attacker} />}</AnimatePresence>
    </motion.div>)
}
