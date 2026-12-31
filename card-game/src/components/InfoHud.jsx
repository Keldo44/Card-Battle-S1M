import { motion } from 'framer-motion'
import CardBack from './CardBack.jsx'
import { KOS_TO_WIN, handOf } from '../engine/index.js'
import { Z } from '../ui/layers.js'

const Pips = ({ n }) => (
  <span className="flex items-center gap-1" aria-label={`${n} de ${KOS_TO_WIN} bajas`}>
    {Array.from({ length: KOS_TO_WIN }, (_, i) => (
      <motion.span key={i} className={`w-3 h-3 rounded-full border-2 ${i < n ? 'bg-red-500 border-red-500' : 'border-white/35'}`} animate={i < n ? { scale: [1, 1.8, 1] } : { scale: 1 }} transition={{ duration: 0.5 }} />))}
  </span>)

const Chip = ({ label, value }) => (
  <span className="flex items-baseline gap-1.5 px-2 py-1 rounded-lg bg-white/[.06]"><span className="text-[10px] tracking-wider text-neutral-400">{label}</span><b className="font-display text-sm tabular-nums">{value}</b></span>)

/** Pila de descartes: el id «discard-<side>» es el DESTINO del vuelo de las cartas caídas (ver Fighter.jsx). Al pulsarla se abre el panel de descartes. */
function Pile({ side, cards, onOpen }) {
  const n = cards.length, shown = Math.min(n, 3)
  return (
    <button type="button" data-hit="pile" onClick={onOpen} aria-label={`Descartes ${side === 'p1' ? 'tuyos' : 'del rival'}: ${n}`}
      className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg hover:bg-white/10 pointer-events-auto">
      <span id={`discard-${side}`} className="relative block" style={{ width: 28, height: 39 }}>
        {n === 0 ? <span className="absolute inset-0 rounded-md border-2 border-dashed border-white/25" />
          : Array.from({ length: shown }, (_, i) => <span key={i} className="absolute inset-0" style={{ transform: `translate(${i * 1.5}px, ${-i * 2}px) rotate(${(i - 1) * 5}deg)` }}><CardBack glow={false} /></span>)}
      </span>
      <span className="text-left leading-tight"><span className="block text-[10px] tracking-wider text-neutral-400">DESCARTES</span>
        <motion.b key={n} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="inline-block font-display text-base tabular-nums">{n}</motion.b></span>
    </button>)
}

/**
 * Marcador compacto de un jugador, pegado a una ESQUINA del tablero (ya no hay barra en medio): bajas, mazo y descartes.
 * Del rival (secreto) solo recuentos. Es una tarjeta pequeña y translúcida que solo captura el ratón ella misma.
 */
export function PlayerInfo({ side, label, player, secret, onPanel, className = '', style }) {
  return (
    <div data-tut={side === 'p1' ? 'game-info' : undefined} className={`pointer-events-auto rounded-xl bg-black/55 border border-white/10 px-3 py-2 w-[176px] ${className}`} style={{ zIndex: Z.hud, ...style }}>
      <div className="flex items-center justify-between gap-2"><span className="min-w-0 flex-1 truncate font-display text-[11px] font-bold tracking-[.14em] text-neutral-300" title={label}>{label}</span><span className="shrink-0"><Pips n={player.faintedCount} /></span></div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {secret && <><Chip label="MANO" value={handOf(player).length} /><Chip label="OBJ." value={player.items.length} /></>}
        <Chip label="MAZO" value={player.deck.length} />
      </div>
      <div className="mt-1 -ml-1.5"><Pile side={side} cards={player.discard} onOpen={() => onPanel('discard')} /></div>
    </div>)
}

const MenuBtn = ({ icon, label, onClick }) => (
  <button type="button" data-hit="menu-btn" onClick={onClick} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[.06] hover:bg-white/15 border border-white/10 hover:border-neon/60 text-xs font-semibold whitespace-nowrap transition-colors">
    <span aria-hidden>{icon}</span>{label}</button>)

/** Botones de información de la partida (van en la cabecera, fuera del campo). */
export function MenuButtons({ onPanel, canLeave = true }) {
  return (
    <div className="flex items-center gap-1.5">
      <MenuBtn icon="👁" label="Mazo rival" onClick={() => onPanel('rival')} />
      <MenuBtn icon="📜" label="Registro" onClick={() => onPanel('log')} />
      <MenuBtn icon="△" label="Tipos" onClick={() => onPanel('types')} />
      <MenuBtn icon="⚙" label="Opciones" onClick={() => onPanel('options')} />
      {canLeave && <button type="button" data-hit="menu-surrender" onClick={() => onPanel('leave')} className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-600/25 hover:bg-red-600/70 border border-red-400/60 text-xs font-bold text-red-100 whitespace-nowrap transition-colors"><span aria-hidden>🏳</span>Rendirse</button>}
    </div>)
}
