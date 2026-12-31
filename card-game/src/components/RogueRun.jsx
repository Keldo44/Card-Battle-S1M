import { useCallback, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { PreviewProvider } from './CardPreview.jsx'
import { Badge } from './StatusBadges.jsx'
import RoomScreen from './RogueRooms.jsx'
import { createPortal } from 'react-dom'
import { CardOption, BigOption, Btn, Frame, RegCtx } from './RogueParts.jsx'
import { Z } from '../ui/layers.js'
import { FLOORS, BOSSES, PERKS, ROOMS, applyPerks, viewOf } from '../data/rogue.js'
import { AI_TIERS } from '../data/survival.js'
import { PREVIEW_CARDS } from '../data/deck.js'
import { TYPES } from '../data/types.js'
import * as R from '../rogue/run.js'
import TutorialGate from '../tutorial/Tutorial.jsx'

/** Perk como insignia con explicación al pasar el ratón (reutiliza las insignias de estados). */
const PerkBadge = ({ id, foot = 'Mejora de run', kind = 'buff' }) => <Badge b={{ icon: PERKS[id].icon, kind, title: PERKS[id].name, desc: PERKS[id].desc, tag: null, turns: null, foot }} />

/** Los pisos (FLOORS): superado ✓, actual (late), por llegar; los jefes son más grandes. */
function FloorTrack({ floor }) {
  return (
    <ol className="flex items-center gap-1.5" aria-label={`Piso ${Math.min(floor + 1, FLOORS)} de ${FLOORS}`}>
      {Array.from({ length: FLOORS }, (_, i) => {
        const n = i + 1, done = n <= floor, cur = n === floor + 1, boss = BOSSES.includes(n)
        return (
          <li key={n} title={`Piso ${n}${boss ? ' · jefe' : ''}`} className={`grid place-items-center rounded-full font-display font-bold text-[11px] border-2 ${boss ? 'w-7 h-7' : 'w-5 h-5'} ${done ? 'bg-emerald-500 border-emerald-200 text-black' : cur ? 'bg-neon border-white text-black shadow-[0_0_14px_#7ff5ff]' : 'bg-[#15162b] border-white/20 text-white/40'}`}>
            {done ? '✓' : boss ? '👑' : ''}
          </li>)
      })}
    </ol>)
}

function Header({ run, onExit, onAbandon }) {
  const [sure, setSure] = useState(false)
  const live = !['won', 'lost'].includes(run.phase)
  return (
    <header className="relative z-10 shrink-0 h-16 px-6 flex items-center gap-5">
      <button type="button" data-hit="rogue-back" onClick={onExit} className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm">← Menú</button>
      <h1 className="font-display text-3xl font-bold tracking-[.2em]">RO<span className="text-neon">GUE</span></h1>
      {run.phase !== 'start' && <><span className="font-display text-sm px-3 py-1 rounded-lg bg-white/[.07]">Piso <b className="tabular-nums">{Math.min(run.floor + 1, FLOORS)}</b>/{FLOORS}</span><FloorTrack floor={run.floor} /></>}
      <div className="flex items-center gap-2.5 ml-2" aria-label="Mejoras de la run">{run.perks.map((k) => <PerkBadge key={k} id={k} />)}</div>
      <div className="ml-auto flex items-center gap-2 text-sm">
        {live && run.phase !== 'start' && (sure
          ? <><span className="text-neutral-300">¿Abandonar la run?</span>
              <button type="button" onClick={onAbandon} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 font-semibold">Sí, abandonar</button>
              <button type="button" onClick={() => setSure(false)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">No</button></>
          : <button type="button" onClick={() => setSure(true)} className="px-3 py-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10">Abandonar run</button>)}
      </div>
    </header>)
}

/** Tu mazo de run (siempre visible abajo): una «tira» de miniaturas compactas con luz de tipo, marcador de mejoras (✦n) y objetos agrupados (×n). Hover = zoom. */
function DeckStrip({ run }) {
  const groups = useMemo(() => { const m = new Map(); run.items.forEach((id) => m.set(id, (m.get(id) || 0) + 1)); return [...m] }, [run.items])
  return (
    <footer className="relative z-10 shrink-0 border-t border-white/10 px-6 py-3 flex items-center gap-5" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.55), rgba(0,0,0,.2))' }} aria-label="Tu mazo de la run">
      <div className="shrink-0 font-display text-[11px] tracking-[.16em] text-neutral-400 leading-snug">TU MAZO<br /><b className="text-white text-lg tabular-nums">{run.roster.length}</b> personajes<br /><b className="text-white text-lg tabular-nums">{run.items.length}</b> objetos</div>
      <div className="flex items-end gap-4 overflow-x-auto pt-8 pb-3 px-4 -mt-6 min-w-0">
        {run.roster.map((e) => <CardOption key={e.uid} compact card={viewOf(e, e.uid)} width="var(--sw)" />)}
        {groups.length > 0 && <span className="self-stretch w-px bg-white/15 mx-1 shrink-0" />}
        {groups.map(([id, n]) => {
          const c = { ...PREVIEW_CARDS.get(id), uid: `s:${id}` }
          return <div key={id} className="relative shrink-0" style={{ width: 'calc(var(--sw) * 0.8)' }}><CardOption compact card={c} width="100%" />{n > 1 && <span className="absolute -top-2 -right-2 min-w-[24px] h-6 px-1 grid place-items-center rounded-full bg-neon text-black text-[11px] font-bold font-display">×{n}</span>}</div>
        })}
      </div>
    </footer>)
}

/** «Ver mazo rival»: plantilla completa del enemigo (personajes con sus forjas; objetos secretos, solo su número). */
function EnemyDeck({ enc, onClose }) {
  return createPortal(
    <div className="fixed inset-0 grid place-items-center" style={{ zIndex: Z.panel }}>
      <motion.div className="absolute inset-0 bg-black/75" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onPointerDown={onClose} />
      <motion.section role="dialog" aria-label="Mazo del rival" initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2 }}
        className="relative w-[min(1280px,95vw)] max-h-[88vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#0d0e1c] px-8 pt-8 pb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-2xl font-bold">Mazo completo del rival · Piso {enc.floor} · {enc.name}</h2>
          <button type="button" data-hit="close-enemy-deck" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-semibold">Cerrar</button>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-6 justify-center">
          {enc.entries.map((e, i) => <CardOption key={i} card={viewOf(e, `ed:${e.id}:${i}`)} width="clamp(110px, 12vw, 170px)" sub={i === 0 ? <span className="text-[10px] font-bold font-display px-2 py-0.5 rounded-full bg-neon text-black">SALE PRIMERA</span> : null} />)}
        </div>
        {enc.items.length > 0 && (
          <div className="mt-8"><h3 className="font-display text-xs tracking-[.16em] text-neutral-400 mb-3 text-center">OBJETOS ({enc.items.length}) · no se sabe cuáles tendrá en la mano</h3>
            <div className="flex flex-wrap gap-x-5 gap-y-5 justify-center">{enc.items.map((id, i) => <CardOption key={i} card={{ ...PREVIEW_CARDS.get(id), uid: `ei:${id}:${i}` }} width="clamp(90px, 9vw, 130px)" />)}</div></div>)}
      </motion.section>
    </div>, document.body)
}

// ── Pantallas ──
function Splash({ best, onNew }) {
  // Sin tarjetas explicativas (parecían opciones elegibles): las reglas las cuenta el tutorial «rogue» (src/tutorial/tutoriales.txt), la primera vez.
  return (
    <Frame title="Una run, 15 combates" sub="Un solo personaje, enemigos cada vez más fuertes y tú construyendo el mazo entre combate y combate."
      actions={<span data-tut="rogue-start" className="inline-block rounded-xl"><Btn onClick={onNew}>Empezar run</Btn></span>}>
      <div data-tut="rogue-title" className="mx-auto mt-6 max-w-[520px] text-center text-5xl" aria-hidden>🎲</div>
      {best > 0 && <p data-tut="rogue-best" className="mt-6 text-center text-neutral-300">Tu mejor run: <b className="text-neon">{best} piso{best === 1 ? '' : 's'}</b> superado{best === 1 ? '' : 's'}.</p>}
      <TutorialGate id="rogue" />
    </Frame>)
}

function StartStep({ run, onChange }) {
  const [sel, setSel] = useState(null)
  return (
    <Frame title="Elige tu personaje inicial" sub="Uno de cada tipo. Empezarás con él solo, y reclutarás más por el camino." actions={<Btn disabled={!sel} onClick={() => onChange(R.chooseStarter(run, sel))}>Empezar con este personaje</Btn>}>
      <div className="flex gap-10 items-start justify-center">
        {run.startOffers.map((id) => { const c = viewOf({ id }, `st:${id}`); return <CardOption key={id} card={c} width="calc(var(--cw) * 1.25)" selected={sel === id} onClick={() => setSel(id)} sub={<span className="text-[11px] font-bold font-display px-2 py-0.5 rounded-full text-black" style={{ background: TYPES[c.type]?.color }}>{TYPES[c.type]?.name}</span>} dimmed={!!sel && sel !== id} /> })}
      </div>
    </Frame>)
}

function IntroStep({ run, onBattle }) {
  const enc = useMemo(() => R.encounter(run), [run.seed, run.floor, run.starter]) // eslint-disable-line
  const [deckOpen, setDeckOpen] = useState(false)
  const mod = enc.mod && PERKS[enc.mod]
  const cards = enc.entries.map((e, i) => applyPerks(viewOf(e, `e:${e.id}:${i}`), enc.mod ? [enc.mod] : []))
  const many = cards.length > 6
  return (
    <Frame kicker="TU PRÓXIMO RIVAL" title={`${enc.boss ? '👑 ' : ''}Piso ${enc.floor} · ${enc.name}`} sub={enc.boss ? 'Jefe: un enemigo con una mejora de otro nivel.' : 'Conoce a tu rival antes de combatir.'}
      actions={<><Btn kind="ghost" onClick={() => setDeckOpen(true)}>👁 Ver mazo rival</Btn><Btn onClick={() => onBattle(enc)}>Combatir</Btn></>}>
      <div className="flex gap-10 items-start justify-center max-w-[1500px]">
        <div className="w-[min(340px,30vw)] flex flex-col gap-4 shrink-0">
          {mod
            ? <div className="rounded-2xl border-2 border-amber-300/80 bg-amber-300/10 p-5 shadow-[0_0_30px_#fcd34d33]" role="note" aria-label="Mejora enemiga">
                <p className="font-display text-xs tracking-[.18em] text-amber-300">⚠ MEJORA ENEMIGA</p>
                <p className="font-display text-2xl font-bold mt-1">{mod.icon} {mod.name}</p><p className="text-[15px] text-neutral-200 mt-1 leading-snug">{mod.desc}</p></div>
            : <div className="rounded-2xl border border-white/15 bg-white/[.04] p-5"><p className="font-display text-xs tracking-[.18em] text-neutral-400">MEJORA ENEMIGA</p><p className="text-[15px] text-neutral-300 mt-1">Ninguna: los primeros rivales no llevan mejoras.</p></div>}
          <div className="rounded-2xl border border-white/15 bg-white/[.04] p-5 text-sm text-neutral-300 leading-relaxed">
            <p>IA <b className="text-white">{AI_TIERS[enc.ai]}</b></p>
            <p><b className="text-white">{enc.chars.length}</b> personaje{enc.chars.length === 1 ? '' : 's'} · <b className="text-white">{enc.items.length}</b> objeto{enc.items.length === 1 ? '' : 's'}</p>
            {enc.forges > 0 && <p>🔨 <b className="text-white">{enc.forges}</b> mejora{enc.forges === 1 ? '' : 's'} de forja repartida{enc.forges === 1 ? '' : 's'} entre sus cartas</p>}
            <p>{enc.chars.length < 3 ? <>Basta con derrotar a <b className="text-white">{enc.chars.length === 1 ? 'su única carta' : 'sus 2 cartas'}</b>.</> : <>Hacen falta <b className="text-white">3 bajas</b> para ganar.</>}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-5 justify-center">
          {cards.map((c, i) => <CardOption key={c.uid} card={c} width={`calc(var(--cw) * ${many ? 0.7 : 0.9})`} sub={i === 0 ? <span className="text-[11px] font-bold font-display px-2 py-0.5 rounded-full bg-neon text-black">SALE PRIMERA</span> : null} />)}
        </div>
      </div>
      <AnimatePresence>{deckOpen && <EnemyDeck key="ed" enc={enc} onClose={() => setDeckOpen(false)} />}</AnimatePresence>
    </Frame>)
}

function RoomsStep({ run, onChange }) {
  return (
    <Frame kicker="CAMINO" title={`Piso ${run.floor} superado`} sub="Elige tu próxima estancia.">
      <div className="flex gap-7 justify-center">
        {run.offers.map((k, i) => <BigOption key={k} delay={i * 0.08} icon={ROOMS[k].icon} title={ROOMS[k].name} desc={ROOMS[k].desc} onClick={() => onChange(R.enterRoom(run, k))} />)}
      </div>
    </Frame>)
}

function EndStep({ run, best, onNew, onExit }) {
  const won = run.phase === 'won'
  return (
    <Frame title={won ? '🏆 ¡Run completada!' : '💀 Fin de la run'} sub={won ? `Has derrotado a los ${FLOORS} enemigos.` : `Has caído en el piso ${run.floor + 1}. Superaste ${run.floor} de ${FLOORS}.`}
      actions={<><Btn kind="ghost" onClick={onExit}>Menú principal</Btn><Btn onClick={onNew}>Nueva run</Btn></>}>
      <div className="flex flex-col items-center gap-5 max-w-[1400px]">
        <p className="text-neutral-300">Mejor run: <b className="text-neon">{Math.max(best, run.floor)} pisos</b></p>
        <div className="flex flex-wrap justify-center gap-4">{run.roster.map((e) => <CardOption key={e.uid} card={viewOf(e, e.uid)} width="calc(var(--cw) * 0.7)" />)}</div>
        {run.perks.length > 0 && <div className="flex gap-3 items-center"><span className="text-sm text-neutral-400">Mejoras:</span>{run.perks.map((k) => <PerkBadge key={k} id={k} />)}</div>}
      </div>
    </Frame>)
}

/**
 * Pantalla del modo Rogue. `run` es el estado de la run (rogue/run.js; null = aún no hay). Cada decisión llama a onChange(runNueva) y App la guarda.
 * onBattle(enc) → App lanza el combate · onNew() nueva run · onAbandon() · onExit() al menú.
 */
export default function RogueRun({ run, best, onChange, onBattle, onNew, onAbandon, onExit }) {
  const regRef = useRef(new Map())
  const reg = useCallback((c) => { if (c) regRef.current.set(c.uid, c); return c }, [])
  const resolve = useCallback((uid) => regRef.current.get(uid) ?? PREVIEW_CARDS.get(uid), [])
  return (
    <RegCtx.Provider value={reg}>
      <PreviewProvider resolve={resolve}>
        <div className="h-screen flex flex-col overflow-hidden relative" style={{ '--cw': 'clamp(112px, 20vh, 200px)', '--sw': 'clamp(54px, 8.5vh, 88px)' }}>
          <div className="floor opacity-25" style={{ inset: '35% 0 -25% 0' }} aria-hidden />
          <Header run={run ?? { phase: 'start', perks: [], floor: 0 }} onExit={onExit} onAbandon={onAbandon} />
          <main className="relative z-10 flex-1 min-h-0">
            {!run ? <Splash best={best} onNew={onNew} />
              : run.phase === 'start' ? <StartStep run={run} onChange={onChange} />
              : run.phase === 'intro' || run.phase === 'battle' ? <IntroStep run={run} onBattle={onBattle} />
              : run.phase === 'rooms' ? <RoomsStep run={run} onChange={onChange} />
              : run.phase === 'room' ? <RoomScreen run={run} onChange={onChange} />
              : <EndStep run={run} best={best} onNew={onNew} onExit={onExit} />}
          </main>
          {run && run.roster.length > 0 && !['won', 'lost'].includes(run.phase) && <DeckStrip run={run} />}
        </div>
      </PreviewProvider>
    </RegCtx.Provider>)
}
