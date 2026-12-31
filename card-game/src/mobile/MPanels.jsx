import { useState } from 'react'
import { Sheet, MBtn } from './ui/Sheet.jsx'
import MCard from './ui/MCard.jsx'
import CardBack from '../components/CardBack.jsx'
import TypeTriangle from '../components/TypeTriangle.jsx'
import { handOf } from '../engine/index.js'
import Card from '../components/Card.jsx'
import { Z } from '../ui/layers.js'
import { SoundSliders } from '../ui/SoundControl.jsx'
import { useHold } from './ui/hold.jsx'

/** Rejilla de cartas de 3 columnas; tocar una visible la inspecciona. */
function Tile({ c, mark, onInspect, dim }) {
  const face = !c.hidden && c.name, hold = useHold(c)
  return (
    <button type="button" disabled={!face} {...hold} onClick={() => onInspect(c)} className="m-press relative text-center disabled:cursor-default" aria-label={face ? c.name : 'Carta oculta'}>
      <div className={dim ? 'opacity-55' : ''}>{face ? <MCard card={c} /> : <CardBack glow={false} variant={c.kind === 'item' ? 'item' : 'creature'} />}</div>
      {mark && <span className={`absolute -top-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[9px] font-display font-bold whitespace-nowrap ${mark[1] === 'good' ? 'bg-neon text-black' : 'bg-red-500 text-white'}`}>{mark[0]}</span>}
      <p className="text-[11px] leading-tight text-neutral-300 mt-1 break-words">{face ? c.name : 'Carta oculta'}</p>
    </button>)
}
const Grid = ({ children }) => <div className="grid grid-cols-3 gap-x-2.5 gap-y-4">{children}</div>
const H = ({ children }) => <h3 className="font-display text-xs tracking-[.14em] text-neutral-400 mb-2 mt-1">{children}</h3>

/** Mazo rival: TODAS sus cartas sin decir dónde está cada una; solo se marca lo público (activa, caída, descartada, usado). */
function RivalDeck({ player, onInspect }) {
  const all = [...player.team, ...player.deck, ...player.items, ...player.discard]
  const mark = (c) => {
    if (c.uid === player.activeUid && !c.fainted) return ['ACTIVA', 'good']
    if (player.discard.some((d) => d.uid === c.uid)) return [c.kind === 'item' ? 'USADO' : 'DESCARTADA', 'bad']
    if (c.fainted) return ['CAÍDA', 'bad']
    return null
  }
  const chars = all.filter((c) => c.kind !== 'item'), items = all.filter((c) => c.kind === 'item')
  const sec = (t, l) => l.length > 0 && <section><H>{t} ({l.length})</H><Grid>{l.map((c) => <Tile key={c.uid} c={c} mark={mark(c)} dim={mark(c)?.[1] === 'bad'} onInspect={onInspect} />)}</Grid></section>
  return (
    <div className="space-y-5" aria-label="Mazo del rival">
      <p className="text-[13px] text-neutral-300 leading-snug">Estas son <b className="text-white">todas las cartas</b> de su mazo ({all.length}). No se sabe cuáles tiene en la mano ni cuáles le quedan por robar: solo se marca lo que ya ha salido a la mesa.</p>
      {sec('PERSONAJES', chars)}{sec('OBJETOS', items)}
    </div>)
}

/** Botón de abandono con confirmación en dos pasos. */
function Leave({ onLeave, what }) {
  const [sure, setSure] = useState(false)
  return sure
    ? <div className="space-y-2"><p className="text-sm text-neutral-200 text-center">¿Abandonar {what === 'run' ? 'la run (cuenta como derrota)' : 'el combate (cuenta como derrota)'}?</p>
        <div className="grid grid-cols-2 gap-2"><MBtn kind="danger" onClick={onLeave}>Sí, abandonar</MBtn><MBtn kind="ghost" onClick={() => setSure(false)}>No</MBtn></div></div>
    : <MBtn kind="danger" className="w-full" onClick={() => setSure(true)}>🏳 Abandonar {what === 'run' ? 'run' : 'combate'}</MBtn>
}

/** Todas las hojas de información del combate (registro, tipos, opciones, descartes, mazo rival, rendirse). `panel` = clave o null. */
export function Panels({ panel, setPanel, game, flag, sessionCode, onLeave, leaveWhat, notes, onInspect }) {
  const onClose = () => setPanel(null)
  const { state } = game
  const [tab, setTab] = useState('mine')
  const titles = { menu: 'Menú', log: 'Registro de la partida', types: 'Ventajas de tipo', options: 'Opciones', discard: 'Descartes', rival: `Mazo de ${game.rivalLabel}`, leave: 'Rendirse' }
  const list = (cs) => cs.length === 0 ? <p className="text-sm text-neutral-500">Vacío.</p> : <Grid>{cs.map((c) => <Tile key={c.uid} c={c} onInspect={onInspect} />)}</Grid>
  const go = setPanel
  return (
    <Sheet open={!!panel} onClose={onClose} title={titles[panel] ?? ''} full={['rival', 'discard', 'log'].includes(panel)} z={Z.panel}>
      {panel === 'menu' && (
        <div className="grid gap-2.5">
          {[['rival', '👁', 'Mazo rival', 'Todas las cartas de su mazo'], ['log', '📜', 'Registro', 'Lo que ha pasado en la partida'], ['types', '△', 'Ventajas de tipo', 'Quién vence a quién'], ['discard', '🗑', 'Descartes', 'Cartas caídas y objetos usados'], ['options', '⚙', 'Opciones', 'Mechero, pañoleta y mejoras del combate']].map(([k, i, t, s]) => (
            <button key={k} type="button" data-hit="menu-btn" onClick={() => go(k)} className="m-press flex items-center gap-3.5 text-left rounded-2xl bg-white/[.06] border border-white/10 px-4 py-3 min-h-[58px]">
              <span className="text-2xl w-8 text-center" aria-hidden>{i}</span><span className="min-w-0"><b className="block font-display text-[17px] leading-tight">{t}</b><span className="block text-[12px] text-neutral-400 leading-snug">{s}</span></span></button>))}
          <button type="button" data-hit="menu-surrender" onClick={() => go('leave')} className="m-press flex items-center gap-3.5 text-left rounded-2xl bg-red-600/20 border border-red-400/60 px-4 py-3 min-h-[58px]">
            <span className="text-2xl w-8 text-center" aria-hidden>🏳</span><b className="font-display text-[17px] text-red-100">Rendirse</b></button>
        </div>)}
      {panel === 'log' && <ul className="space-y-2">{state.log.slice(0, 30).map((l, i) => <li key={i} className="text-[14px] leading-snug text-neutral-200 border-l-2 border-white/15 pl-3" style={{ opacity: Math.max(0.5, 1 - i * 0.03) }}>{l}</li>)}</ul>}
      {panel === 'types' && <div className="flex flex-col items-center gap-3"><TypeTriangle size={Math.min(300, window.innerWidth - 60)} /><p className="text-sm text-neutral-300 leading-snug text-center">La flecha apunta al tipo al que vence: <b className="text-neon">+2</b> de daño. En sentido contrario, <b className="text-sky-300">−2</b>.</p></div>}
      {panel === 'options' && (
        <div className="space-y-5">
          <div className="space-y-3.5">{flag('lighter', '🔥 Llevo mechero', 'Activa la pasiva de Álvaro Agustí (+2 ATK)')}{flag('scarf', '🧣 Pañoleta de este año', 'La Pañoleta del Pilar cura +2 extra')}</div>
          <div><H>SONIDO</H><SoundSliders compact /></div>
          <p className="text-[13px] text-neutral-300 leading-relaxed"><b className="text-white">Cómo se juega:</b> toca tu carta del campo para elegir acción. Toca cualquier carta (mano, campo, descartes) para verla en grande. Desliza la mano para ver todas tus cartas.</p>
          {notes?.length > 0 && <div><H>MEJORAS DE ESTE COMBATE</H><ul className="space-y-2">{notes.map((n, i) => <li key={i} className="text-[13px] leading-snug"><span className={`font-display text-[11px] mr-2 px-2 py-0.5 rounded ${n.mine ? 'bg-emerald-400/20 text-emerald-300' : 'bg-red-400/20 text-red-300'}`}>{n.mine ? 'TÚ' : 'ENEMIGO'}</span><b>{n.icon} {n.name}</b> — <span className="text-neutral-300">{n.desc}</span></li>)}</ul></div>}
          {sessionCode && <p className="text-sm text-neutral-400">Sala online: <b className="font-display text-neon tracking-[.2em]">{sessionCode}</b></p>}
        </div>)}
      {panel === 'leave' && <div className="space-y-4 text-center"><p className="text-neutral-300 leading-snug">{leaveWhat === 'run' ? 'Si te rindes, la run termina y cuenta como derrota.' : 'Si te rindes, abandonas este combate y cuenta como derrota.'}</p><Leave onLeave={onLeave} what={leaveWhat} /></div>}
      {panel === 'rival' && <RivalDeck player={state.players.p2} onInspect={onInspect} />}
      {panel === 'discard' && (
        <div>
          <div role="tablist" className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/40 mb-4">
            {[['mine', `Tuyos (${state.players.p1.discard.length})`], ['foe', `Del rival (${state.players.p2.discard.length})`]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`m-press min-h-[42px] rounded-lg text-sm font-display font-bold ${tab === k ? 'bg-neon text-black' : 'text-neutral-300'}`}>{l}</button>)}
          </div>
          {list(tab === 'mine' ? state.players.p1.discard : state.players.p2.discard)}
        </div>)}
    </Sheet>)
}

/** Sustituto del ConfirmDialog de PC: elegir protector («No puede sin su novio» con varios personajes) o confirmar un cambio. */
export function MConfirm({ card, active, hand = [], onYes, onNo }) {
  const [guard, setGuard] = useState(null)
  const best = [...hand].sort((a, b) => b.hp - a.hp)[0]?.uid, pick = guard ?? best, item = card?.kind === 'item'
  return (
    <Sheet open={!!card} onClose={onNo} z={Z.confirm} title={card ? (item ? `${card.name}: elige a tu protector` : `¿Cambiar a ${card.name}?`) : ''}
      footer={<div className="grid grid-cols-2 gap-2.5"><MBtn kind="ghost" data-hit="confirm-no" onClick={onNo}>Cancelar</MBtn><MBtn data-hit="confirm-yes" onClick={() => onYes(pick)}>{item ? 'Sacar protector' : 'Cambiar'}</MBtn></div>}>
      {card && <div className="space-y-3">
        <p className="text-sm text-neutral-300 leading-snug">{item ? card.text : `${active?.name ?? 'Tu carta'} se descartará y gastarás tu acción de este turno.`}</p>
        {item && <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Protector">{hand.map((c) => (
          <button key={c.uid} type="button" role="radio" aria-checked={pick === c.uid} data-hit="guard-pick" onClick={() => setGuard(c.uid)} className={`m-press rounded-xl p-1.5 text-center ${pick === c.uid ? 'bg-neon/25 ring-2 ring-neon' : 'bg-white/5 opacity-75'}`}>
            <Card card={c} glow={false} /><span className="block text-[11px] leading-tight mt-1 break-words">{c.name}</span><span className="block text-[11px] text-neutral-400">❤ {c.hp}</span></button>))}</div>}
        {item && <p className="text-xs text-neutral-500">Gasta tu acción de este turno.</p>}
        {!item && <div className="w-[34vw] mx-auto"><Card card={card} /></div>}
      </div>}
    </Sheet>)
}
