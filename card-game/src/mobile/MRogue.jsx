import { Children, createContext, useContext, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Card from '../components/Card.jsx'
import { badgeList } from '../components/StatusBadges.jsx'
import { SelectFx } from '../components/RogueParts.jsx'
import MCard from './ui/MCard.jsx'
import CardSheet from './ui/CardSheet.jsx'
import { Sheet, MBtn } from './ui/Sheet.jsx'
import { FLOORS, BOSSES, PERKS, ROOMS, UPGRADES, MAX_POWERS, RARITY, rarityOf, applyPerks, viewOf } from '../data/rogue.js'
import { AI_TIERS } from '../data/survival.js'
import { CATALOG, PREVIEW_CARDS } from '../data/deck.js'
import { TYPES } from '../data/types.js'
import * as R from '../rogue/run.js'
import TutorialGate from '../tutorial/Tutorial.jsx'

const GOLD = '#fbbf24', RADIUS = '8% / 5.8%'
const InspectCtx = createContext(() => {})
const rar = (x) => { const r = RARITY[rarityOf(x)]; return { tag: `${r.name} · ${r.w} %`, tagColor: r.color, rarity: rarityOf(x) } }
const entryView = (e) => viewOf(e, e.uid), itemView = (id, uid) => ({ ...PREVIEW_CARDS.get(id), uid })
const Pill = ({ children, color = '#7ff5ff' }) => <span className="text-[10px] font-bold font-display tracking-wide px-2 py-0.5 rounded-full text-black whitespace-nowrap" style={{ background: color }}>{children}</span>

/** Ataque/vida REALES de la carta (con Forja y Santuario) frente a la base: verde si sube, rojo si baja. */
function Stats({ card }) {
  const t = CATALOG.get(card.id)
  if (card.kind === 'item' || !t) return null
  const dA = card.attack - t.attack, dH = (card.maxHp ?? card.hp) - t.hp, tone = (d) => (d > 0 ? 'text-emerald-300' : d < 0 ? 'text-red-300' : 'text-white')
  return <div className="flex items-center justify-center gap-1.5 font-display text-[12px] font-bold leading-none tabular-nums" aria-label={`Ataque ${card.attack}, vida ${card.maxHp ?? card.hp}`}>
    <span className="px-1.5 py-1 rounded-md bg-black/55 border border-white/10">⚔ <span className={tone(dA)}>{card.attack}</span></span><span className="px-1.5 py-1 rounded-md bg-black/55 border border-white/10">❤ <span className={tone(dH)}>{card.maxHp ?? card.hp}</span></span></div>
}

/**
 * MINIATURA táctil de carta: marco con la luz de su tipo, ATK/HP reales, nombre completo (varias líneas, sin cortar), iconos de mejoras y botón ⓘ para verla en grande.
 * selected → salta + anillo, destellos y sello ✓ (SelectFx) · dimmed → se apaga (hay otra elegida) · compact → sin textos (tira del mazo).
 */
function MOpt({ card, selected, noSeal, dimmed, disabled, onClick, sub, compact }) {
  const inspect = useContext(InspectCtx)
  const color = card.kind === 'item' ? GOLD : TYPES[card.type]?.color ?? '#9ca3af'
  const boons = badgeList(card).filter((b) => b.turns == null && b.key !== 'type')
  const st = disabled ? { y: 0, scale: 1, opacity: 0.38 } : selected ? { y: -6, scale: 1.05, opacity: 1 } : dimmed ? { y: 0, scale: 0.94, opacity: 0.55 } : { y: 0, scale: 1, opacity: 1 }
  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0">
      <div className="relative w-full">
        <motion.button type="button" disabled={disabled || !onClick} onClick={onClick} aria-pressed={!!selected} aria-label={card.name} animate={st} transition={{ type: 'spring', stiffness: 380, damping: 18 }} whileTap={disabled || !onClick ? undefined : { scale: 0.96 }} className="relative block w-full" style={{ borderRadius: RADIUS }}>
          <span aria-hidden className="absolute inset-x-[6%] -bottom-2 h-3 rounded-[50%] pointer-events-none" style={{ background: `radial-gradient(ellipse at center, ${color}88, transparent 70%)`, opacity: selected ? 1 : 0.5 }} />
          <span className="relative block" style={{ borderRadius: RADIUS, boxShadow: selected ? `0 0 0 3px ${color}, 0 0 24px ${color}aa` : `0 0 0 1.5px ${color}66, 0 8px 12px -6px rgba(0,0,0,.7)` }}>
            <MCard card={card} />
            {selected && <SelectFx color={color} seal={!noSeal} round="12px" sealAt="right-1" />}
          </span>
        </motion.button>
        {!compact && <button type="button" aria-label={`Ver ${card.name} en grande`} onClick={() => inspect(card)} className="m-press absolute top-1 left-1 w-8 h-8 rounded-full bg-black/75 border border-white/30 text-[13px] font-bold italic grid place-items-center">i</button>}
        {boons.length > 0 && <span className="absolute -top-2 -right-1 px-1.5 h-6 min-w-[24px] grid place-items-center rounded-full bg-[#0b0c18] border-2 border-emerald-400 text-[11px] font-bold font-display text-emerald-300 pointer-events-none">✦{boons.length}</span>}
      </div>
      {!compact && <Stats card={card} />}
      {!compact && <span className="text-center text-[12px] font-semibold leading-tight max-w-full break-words">{card.name}</span>}
      {sub}
      {!compact && boons.length > 0 && <div className="flex flex-wrap justify-center gap-1 max-w-full">{boons.slice(0, 6).map((b) => <span key={b.key} className="w-6 h-6 grid place-items-center rounded-md bg-[#0b0c18] text-[12px]" style={{ border: `1.5px solid ${b.special ? GOLD : b.kind === 'debuff' ? '#f87171' : '#4ade80'}` }} aria-hidden>{b.icon}</span>)}{boons.length > 6 && <span className="text-[10px] text-neutral-400 self-center">+{boons.length - 6}</span>}</div>}
    </div>)
}

/** Opción de texto a todo el ancho (estancias, mejoras, poderes): medallón, nombre, etiqueta de rareza con su probabilidad, descripción. */
function MBig({ icon, title, desc, tag, tagColor = '#7ff5ff', selected, dimmed, disabled, onClick, delay = 0, rarity, foot }) {
  const gold = rarity === 'legendary', accent = gold ? GOLD : tagColor
  return (
    <motion.button type="button" disabled={disabled} onClick={onClick} aria-pressed={!!selected} initial={{ opacity: 0, y: 18 }} animate={{ opacity: disabled ? 0.45 : dimmed ? 0.55 : 1, y: 0, scale: selected ? 1.02 : dimmed ? 0.98 : 1 }}
      transition={{ delay: selected || dimmed ? 0 : delay, type: 'spring', stiffness: 300, damping: 20 }} whileTap={disabled ? undefined : { scale: 0.97 }} className="relative w-full rounded-2xl px-3.5 py-3 flex items-center gap-3.5 text-left min-h-[76px]"
      style={{ background: gold ? 'linear-gradient(160deg, #3b2a08, #17120a 60%)' : 'linear-gradient(160deg, rgba(255,255,255,.1), rgba(255,255,255,.03) 60%)', border: `2px solid ${selected ? accent : gold ? '#fbbf2499' : 'rgba(255,255,255,.18)'}`, boxShadow: selected ? `0 0 26px ${accent}77` : gold ? '0 0 16px #fbbf2433' : 'none' }}>
      <span className="shrink-0 grid place-items-center rounded-full w-12 h-12 text-2xl" aria-hidden style={{ background: `radial-gradient(circle at 35% 30%, ${accent}55, ${accent}11 70%)`, border: `2px solid ${accent}88` }}>{icon}</span>
      <span className="min-w-0 flex-1 pr-9">
        <span className="flex items-center gap-1.5 flex-wrap"><span className="font-display font-bold text-[16px] leading-tight">{title}</span>{tag && <span className="text-[10px] font-bold font-display px-2 py-0.5 rounded-full text-black whitespace-nowrap" style={{ background: accent }}>{tag}</span>}</span>
        <span className="block text-[13px] leading-snug text-neutral-300 mt-0.5">{desc}</span>
        {foot && <span className="block text-[10px] font-display tracking-[.12em] text-neutral-400 mt-1">{foot}</span>}
      </span>
      {selected && <>
        <SelectFx color={accent} seal={false} round="18px" />
        <motion.span aria-hidden className="absolute right-3 top-1/2 -mt-4 w-8 h-8 grid place-items-center rounded-full font-black text-lg text-black pointer-events-none" style={{ background: accent, boxShadow: `0 0 16px ${accent}` }} initial={{ scale: 0, rotate: -90 }} animate={{ scale: [0, 1.35, 1], rotate: 0 }} transition={{ duration: 0.45, times: [0, 0.6, 1] }}>✓</motion.span></>}
    </motion.button>)
}

/** Marco de pantalla: título, contenido desplazable y barra de acciones SIEMPRE visible (botones a todo el ancho). */
function Frame({ title, sub, kicker, children, actions }) {
  return (
    <motion.div key={title} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="h-full min-h-0 flex flex-col">
      <div className="m-scroll flex-1 min-h-0 px-4 pb-4">
        <div className="text-center pt-1 pb-3">
          {kicker && <p className="font-display text-[10px] tracking-[.28em] text-neon/80 mb-0.5">{kicker}</p>}
          <h2 className="font-display text-[26px] leading-tight font-bold">{title}</h2>
          <div aria-hidden className="mx-auto mt-1.5 h-[2px] w-32 rounded-full" style={{ background: 'linear-gradient(90deg, transparent, #7ff5ff, transparent)' }} />
          {sub && <p className="text-neutral-300 mt-2 text-[14px] leading-snug">{sub}</p>}
        </div>
        {children}
      </div>
      {actions && <div className="shrink-0 px-3 py-2.5 grid gap-2.5 border-t border-white/10 bg-black/40" style={{ gridTemplateColumns: `repeat(${Array.isArray(actions) ? actions.length : 1}, minmax(0, 1fr))` }}>{actions}</div>}
    </motion.div>)
}
/** Cuadrícula de `cols` columnas con la última fila CENTRADA (una sola carta no se queda pegada a la izquierda). */
const Grid = ({ children, cols = 3 }) => <div className="flex flex-wrap justify-center gap-x-2.5 gap-y-5 pt-3">{Children.toArray(children).map((c) => <div key={c.key} style={{ width: `calc((100% - ${(cols - 1) * 10}px) / ${cols})` }}>{c}</div>)}</div>
const Stack = ({ children }) => <div className="flex flex-col gap-3 pt-2">{children}</div>
const H = ({ children }) => <h3 className="font-display text-[11px] tracking-[.16em] text-neutral-400 mt-5 mb-1 text-center">{children}</h3>

function Roster({ run, selected, onSelect, disabledFn, hasSel }) {
  return <Grid>{run.roster.map((e) => <MOpt key={e.uid} card={entryView(e)} selected={selected === e.uid} dimmed={hasSel && selected !== e.uid} disabled={disabledFn?.(e)} onClick={() => onSelect(e.uid)} />)}</Grid>
}
function Offer({ ids, make, sel, setSel, tag }) {
  return <Grid>{ids.map((id) => { const c = make(id); return <MOpt key={id} card={c} selected={sel === id} dimmed={!!sel && sel !== id} onClick={() => setSel(id)} sub={tag?.(c)} /> })}</Grid>
}

/** FORJA en 3 pasos verticales: 1) mejora · 2) carta (tuya o del rival vencido) · 3) resultado. «Yunque doble» = 2 mejoras seguidas. */
function Forge({ run, onChange, leave, title }) {
  const { options, foes = [], uses = 1 } = run.room
  const [up, setUp] = useState(null), [sel, setSel] = useState(null), [tab, setTab] = useState('mine')
  const u = up && UPGRADES[up]
  const isFoe = sel?.startsWith(R.FOE_PREFIX), foeId = isFoe ? sel.slice(R.FOE_PREFIX.length) : null
  const src = isFoe ? { uid: sel, id: foeId, atk: 0, hp: 0, powers: [] } : run.roster.find((e) => e.uid === sel)
  const after = src && u ? R.upgraded(src, u) : null
  const ok = (e) => !!up && R.canForge(e, up)
  const apply = () => { const r = R.forgeApply(run, up, sel); setSel(null); setUp(null); onChange(r) }
  return (
    <Frame kicker={uses > 1 ? `ESTANCIA · MEJORA 1 DE ${uses}` : 'ESTANCIA'} title={title} sub={`Máx. ${MAX_POWERS} poderes por carta.`} actions={[<span key="l">{leave}</span>, <MBtn key="f" disabled={!after} onClick={apply}>Forjar</MBtn>]}>
      <H>1 · ELIGE LA MEJORA</H>
      <Stack>{options.map((k, i) => <MBig key={k} delay={i * 0.05} icon={UPGRADES[k].icon} title={UPGRADES[k].name} desc={UPGRADES[k].desc} {...rar(UPGRADES[k])} foot={UPGRADES[k].power ? 'PODER' : 'STATS'} selected={up === k} dimmed={!!up && up !== k} onClick={() => { setUp(k); if (src && !R.canForge(src, k)) setSel(null) }} />)}</Stack>
      <H>2 · ELIGE LA CARTA QUE LA RECIBE</H>
      {foes.length > 0 && <div role="tablist" className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10 mt-1">
        {[['mine', `Mi mazo (${run.roster.length})`], ['foe', `⚔ Del rival (${foes.length})`]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`m-press min-h-[42px] rounded-lg text-[13px] font-display font-bold ${tab === k ? 'bg-neon text-black' : 'text-neutral-300'}`}>{l}</button>)}</div>}
      {tab === 'mine' || !foes.length ? <Roster run={run} selected={sel} hasSel={!!sel} onSelect={setSel} disabledFn={(e) => !ok(e)} />
        : <><p className="text-[13px] text-amber-200 text-center leading-snug mt-3">Cartas del rival que acabas de vencer. La que forjes <b>se une a tu mazo</b> con la mejora aplicada.</p>
          <Grid>{foes.map((id) => { const c = viewOf({ id, atk: 0, hp: 0, powers: [] }, `${R.FOE_PREFIX}${id}`); return <MOpt key={id} card={c} selected={sel === c.uid} dimmed={!!sel && sel !== c.uid} disabled={!ok({ powers: [] })} onClick={() => setSel(c.uid)} sub={<Pill color={GOLD}>DEL RIVAL</Pill>} /> })}</Grid></>}
      {after && <motion.div key={`${up}:${sel}`} initial={{ opacity: 0, y: 20, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }} className="flex flex-col items-center gap-2 mt-2">
        <H>3 · RESULTADO</H><div className="w-[44vw]"><MOpt card={viewOf({ ...after, uid: 'forge:preview' })} selected noSeal /></div>{isFoe && <Pill color={GOLD}>SE UNE A TU MAZO</Pill>}</motion.div>}
    </Frame>)
}

function RoomScreen({ run, onChange }) {
  const { kind, options } = run.room, meta = ROOMS[kind], [sel, setSel] = useState(null)
  const leave = <MBtn kind="ghost" className="w-full" onClick={() => onChange(R.leaveRoom(run))}>Salir sin elegir</MBtn>
  const title = `${meta.icon} ${meta.name}`, done = (r) => { setSel(null); onChange(r) }
  const acts = (label, fn, kind) => [<span key="l">{leave}</span>, <MBtn key="a" kind={kind} disabled={!sel} onClick={fn}>{label}</MBtn>]
  if (kind === 'draft') return <Frame kicker="ESTANCIA" title={title} sub="Elige 1 personaje: se une a tu mazo para el resto de la run." actions={acts('Reclutar', () => done(R.draftPick(run, sel)))}><Offer ids={options} make={(id) => viewOf({ id }, `d:${id}`)} sel={sel} setSel={setSel} /></Frame>
  if (kind === 'loot') return <Frame kicker="ESTANCIA" title={title} sub="Elige 1 objeto: lo tendrás en los próximos combates." actions={acts('Llevármelo', () => done(R.lootPick(run, sel)))}><Offer ids={options} make={(id) => itemView(id, `l:${id}`)} sel={sel} setSel={setSel} /></Frame>
  if (kind === 'shrine') return <Frame kicker="ESTANCIA" title={title} sub="Elige 1 mejora permanente: te acompañará hasta el final de la run." actions={acts('Aceptar mejora', () => done(R.shrinePick(run, sel)))}>
    <Stack>{options.map((k, i) => <MBig key={k} delay={i * 0.06} icon={PERKS[k].icon} title={PERKS[k].name} desc={PERKS[k].desc} {...rar(PERKS[k])} foot={PERKS[k].playerOnly ? 'SOLO PARA TI' : undefined} selected={sel === k} dimmed={!!sel && sel !== k} onClick={() => setSel(k)} />)}</Stack></Frame>
  if (kind === 'forge') return <Forge key={`${run.room.uses}:${run.roster.length}`} run={run} onChange={onChange} leave={leave} title={title} />
  if (kind === 'twins') return <Frame kicker="ESTANCIA" title={title} sub="Elige el personaje que quieres duplicar (la copia conserva sus mejoras)." actions={acts('Duplicar', () => done(R.twinsApply(run, sel)))}><Roster run={run} selected={sel} hasSel={!!sel} onSelect={setSel} /></Frame>
  if (kind === 'purge') {
    const last = run.roster.length <= 1, items = run.items.map((id, i) => ({ id, i }))
    const target = sel?.startsWith('c:') ? { char: sel.slice(2) } : sel?.startsWith('i:') ? { item: Number(sel.slice(2)) } : null
    return <Frame kicker="ESTANCIA" title={title} sub={last ? 'Solo tienes un personaje: no puedes eliminarlo, pero sí quitar objetos.' : 'Elige una carta para eliminarla de tu mazo para siempre.'} actions={[<span key="l">{leave}</span>, <MBtn key="a" kind="danger" disabled={!target} onClick={() => done(R.purgeApply(run, target))}>Eliminar</MBtn>]}>
      <Roster run={run} selected={sel?.startsWith('c:') ? sel.slice(2) : null} hasSel={!!sel} onSelect={(uid) => setSel(`c:${uid}`)} disabledFn={() => last} />
      {items.length > 0 && <><H>OBJETOS</H><Grid cols={4}>{items.map(({ id, i }) => <MOpt key={i} compact card={itemView(id, `pi:${i}`)} selected={sel === `i:${i}`} dimmed={!!sel && sel !== `i:${i}`} onClick={() => setSel(`i:${i}`)} />)}</Grid></>}
    </Frame>
  }
  if (kind === 'trade') {
    const source = run.roster.find((e) => e.uid === run.room.source)
    if (!source) return <Frame kicker="ESTANCIA" title={title} sub="Elige el personaje que entregas a cambio de otro." actions={acts('Entregar esta carta', () => { const s = sel; setSel(null); onChange(R.tradeChoose(run, s)) })}><Roster run={run} selected={sel} hasSel={!!sel} onSelect={setSel} /></Frame>
    return <Frame kicker="ESTANCIA" title={title} sub="Elige tu nueva carta. La anterior se pierde con sus mejoras." actions={acts('Quedármela', () => done(R.tradePick(run, sel)))}>
      <div className="flex items-center justify-center gap-3 pt-2"><div className="w-[34vw] flex flex-col items-center gap-1.5"><p className="font-display text-[11px] tracking-[.14em] text-red-300">ENTREGAS</p><MOpt card={entryView(source)} dimmed /></div><span className="text-3xl" aria-hidden>↓</span></div>
      <H>A CAMBIO, ELIGE UNA</H><Offer ids={options} make={(id) => viewOf({ id }, `t:${id}`)} sel={sel} setSel={setSel} /></Frame>
  }
  return null
}

// ── Cabecera, mazo y pantallas ──
function FloorBar({ floor }) {
  return <ol className="flex items-center gap-[3px] flex-1 min-w-0" aria-label={`Piso ${Math.min(floor + 1, FLOORS)} de ${FLOORS}`}>
    {Array.from({ length: FLOORS }, (_, i) => { const n = i + 1, done = n <= floor, cur = n === floor + 1, boss = BOSSES.includes(n)
      return <li key={n} className={`flex-1 grid place-items-center rounded-full text-[8px] leading-none ${boss ? 'h-[18px]' : 'h-[10px]'} ${done ? 'bg-emerald-500' : cur ? 'bg-neon shadow-[0_0_10px_#7ff5ff]' : 'bg-white/15'}`}>{boss ? '👑' : ''}</li> })}</ol>
}

function Header({ run, onExit, onMore }) {
  return (
    <header className="relative z-10 shrink-0 px-3 pt-2 pb-2 flex items-center gap-2.5">
      <button type="button" onClick={onExit} className="m-press h-11 px-3.5 rounded-xl bg-white/10 font-semibold text-sm">← Menú</button>
      {run.phase !== 'start' ? <><div className="min-w-0 flex-1"><p className="font-display text-[12px] leading-none mb-1.5">ROGUE · Piso <b className="text-neon tabular-nums">{Math.min(run.floor + 1, FLOORS)}</b>/{FLOORS}</p><FloorBar floor={run.floor} /></div>
        <button type="button" aria-label="Mejoras y opciones de la run" onClick={onMore} className="m-press relative h-11 w-11 rounded-xl bg-white/10 text-lg grid place-items-center">⋯{run.perks.length > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-neon text-black text-[10px] font-bold font-display">{run.perks.length}</span>}</button></>
        : <h1 className="font-display text-2xl font-bold tracking-[.18em] flex-1 text-center pr-14">RO<span className="text-neon">GUE</span></h1>}
    </header>)
}

function RunSheet({ run, open, onClose, onAbandon }) {
  const [sure, setSure] = useState(false), live = !['won', 'lost'].includes(run.phase)
  return <Sheet open={open} onClose={() => { setSure(false); onClose() }} title="Tu run">
    <div className="space-y-4">
      <section><h3 className="font-display text-[11px] tracking-[.16em] text-neutral-400 mb-2">MEJORAS DE LA RUN ({run.perks.length})</h3>
        {run.perks.length === 0 ? <p className="text-sm text-neutral-400">Aún no tienes. Se consiguen en el Santuario.</p> : <ul className="space-y-2">{run.perks.map((k) => <li key={k} className="flex gap-3 rounded-xl bg-black/40 border border-emerald-400/40 p-2.5"><span className="text-2xl w-9 text-center" aria-hidden>{PERKS[k].icon}</span><span className="text-[13px] leading-snug"><b className="block text-sm text-emerald-300">{PERKS[k].name}</b>{PERKS[k].desc}</span></li>)}</ul>}</section>
      {live && run.phase !== 'start' && (sure ? <div className="space-y-2"><p className="text-sm text-center text-neutral-200">¿Abandonar la run? Cuenta como derrota.</p><div className="grid grid-cols-2 gap-2.5"><MBtn kind="danger" onClick={() => { setSure(false); onClose(); onAbandon() }}>Sí, abandonar</MBtn><MBtn kind="ghost" onClick={() => setSure(false)}>No</MBtn></div></div>
        : <MBtn kind="danger" className="w-full" onClick={() => setSure(true)}>🏳 Abandonar run</MBtn>)}
    </div></Sheet>
}

/** Tu mazo de run: barra fija abajo (cifras) que abre una hoja con todas tus cartas; tocar una la amplía. */
function DeckBar({ run }) {
  const [open, setOpen] = useState(false), inspect = useContext(InspectCtx)
  const groups = useMemo(() => { const m = new Map(); run.items.forEach((id) => m.set(id, (m.get(id) || 0) + 1)); return [...m] }, [run.items])
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Ver tu mazo de la run" className="m-press relative z-10 shrink-0 border-t border-white/10 px-4 h-[58px] flex items-center gap-3 text-left" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.6), rgba(0,0,0,.25))' }}>
        <div className="flex -space-x-5 shrink-0">{run.roster.slice(0, 4).map((e) => <span key={e.uid} className="block w-8 rounded-[4px] overflow-hidden ring-1 ring-black"><MCard card={entryView(e)} /></span>)}</div>
        <span className="min-w-0 flex-1 text-[12px] leading-tight font-display tracking-wide text-neutral-300">TU MAZO · <b className="text-white">{run.roster.length}</b> personaje{run.roster.length === 1 ? '' : 's'} · <b className="text-white">{run.items.length}</b> objeto{run.items.length === 1 ? '' : 's'}</span>
        <span className="text-neon text-lg" aria-hidden>▲</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Tu mazo de la run" full>
        <H>PERSONAJES ({run.roster.length})</H>
        <Grid>{run.roster.map((e) => <MOpt key={e.uid} card={entryView(e)} onClick={() => inspect(entryView(e))} />)}</Grid>
        {groups.length > 0 && <><H>OBJETOS ({run.items.length})</H><Grid cols={4}>{groups.map(([id, n]) => <div key={id} className="relative"><MOpt compact card={{ ...PREVIEW_CARDS.get(id), uid: `s:${id}` }} onClick={() => inspect({ ...PREVIEW_CARDS.get(id), uid: `s:${id}` })} />{n > 1 && <span className="absolute -top-2 -right-1 min-w-[24px] h-6 px-1 grid place-items-center rounded-full bg-neon text-black text-[11px] font-bold font-display">×{n}</span>}</div>)}</Grid></>}
      </Sheet>
    </>)
}

function Splash({ best, onNew }) {
  // Sin tarjetas explicativas (parecían opciones elegibles): las reglas las cuenta el tutorial «rogue» (src/tutorial/tutoriales.txt), la primera vez.
  return <Frame title="Una run, 15 combates" sub="Un solo personaje, enemigos cada vez más fuertes y tú construyendo el mazo entre combates." actions={<span data-tut="rogue-start" className="block rounded-xl"><MBtn onClick={onNew}>Empezar run</MBtn></span>}>
    <div data-tut="rogue-title" className="mt-8 text-center text-6xl" aria-hidden>🎲</div>
    {best > 0 && <p data-tut="rogue-best" className="mt-6 text-center text-neutral-300 text-sm">Tu mejor run: <b className="text-neon">{best} piso{best === 1 ? '' : 's'}</b> superado{best === 1 ? '' : 's'}.</p>}
    <TutorialGate id="rogue" /></Frame>
}

function StartStep({ run, onChange }) {
  const [sel, setSel] = useState(null)
  return <Frame title="Elige tu personaje inicial" sub="Uno de cada tipo. Empezarás con él solo y reclutarás más por el camino." actions={<MBtn disabled={!sel} onClick={() => onChange(R.chooseStarter(run, sel))}>Empezar con este personaje</MBtn>}>
    <Grid>{run.startOffers.map((id) => { const c = viewOf({ id }, `st:${id}`); return <MOpt key={id} card={c} selected={sel === id} dimmed={!!sel && sel !== id} onClick={() => setSel(id)} sub={<span className="text-[10px] font-bold font-display px-2 py-0.5 rounded-full text-black" style={{ background: TYPES[c.type]?.color }}>{TYPES[c.type]?.name}</span>} /> })}</Grid></Frame>
}

function IntroStep({ run, onBattle }) {
  const enc = useMemo(() => R.encounter(run), [run.seed, run.floor, run.starter]) // eslint-disable-line
  const [deckOpen, setDeckOpen] = useState(false), mod = enc.mod && PERKS[enc.mod]
  const cards = enc.entries.map((e, i) => applyPerks(viewOf(e, `e:${e.id}:${i}`), enc.mod ? [enc.mod] : []))
  return (
    <Frame kicker="TU PRÓXIMO RIVAL" title={`${enc.boss ? '👑 ' : ''}Piso ${enc.floor} · ${enc.name}`} sub={enc.boss ? 'Jefe: un enemigo con una mejora de otro nivel.' : 'Conoce a tu rival antes de combatir.'}
      actions={[<MBtn key="d" kind="ghost" onClick={() => setDeckOpen(true)}>👁 Ver mazo</MBtn>, <MBtn key="b" onClick={() => onBattle(enc)}>Combatir</MBtn>]}>
      {mod ? <div className="rounded-2xl border-2 border-amber-300/80 bg-amber-300/10 p-4 shadow-[0_0_30px_#fcd34d33]" role="note" aria-label="Mejora enemiga"><p className="font-display text-[11px] tracking-[.18em] text-amber-300">⚠ MEJORA ENEMIGA</p><p className="font-display text-xl font-bold mt-1 leading-tight">{mod.icon} {mod.name}</p><p className="text-[14px] text-neutral-200 mt-1 leading-snug">{mod.desc}</p></div>
        : <div className="rounded-2xl border border-white/15 bg-white/[.04] p-4"><p className="font-display text-[11px] tracking-[.18em] text-neutral-400">MEJORA ENEMIGA</p><p className="text-[14px] text-neutral-300 mt-1">Ninguna: los primeros rivales no llevan mejoras.</p></div>}
      <div className="rounded-2xl border border-white/15 bg-white/[.04] p-4 mt-3 text-[13px] text-neutral-300 leading-relaxed">
        <p>IA <b className="text-white">{AI_TIERS[enc.ai]}</b> · <b className="text-white">{enc.chars.length}</b> personaje{enc.chars.length === 1 ? '' : 's'} · <b className="text-white">{enc.items.length}</b> objeto{enc.items.length === 1 ? '' : 's'}</p>
        {enc.forges > 0 && <p>🔨 <b className="text-white">{enc.forges}</b> mejora{enc.forges === 1 ? '' : 's'} de forja repartida{enc.forges === 1 ? '' : 's'} entre sus cartas</p>}
        <p>{enc.chars.length < 3 ? <>Basta con derrotar a <b className="text-white">{enc.chars.length === 1 ? 'su única carta' : 'sus 2 cartas'}</b>.</> : <>Hacen falta <b className="text-white">3 bajas</b> para ganar.</>}</p></div>
      <Grid>{cards.map((c, i) => <MOpt key={c.uid} card={c} sub={i === 0 ? <Pill>SALE PRIMERA</Pill> : null} />)}</Grid>
      <Sheet open={deckOpen} onClose={() => setDeckOpen(false)} title={`Mazo del rival · Piso ${enc.floor}`} full>
        <Grid>{enc.entries.map((e, i) => <MOpt key={i} card={viewOf(e, `ed:${e.id}:${i}`)} sub={i === 0 ? <Pill>SALE PRIMERA</Pill> : null} />)}</Grid>
        {enc.items.length > 0 && <><H>OBJETOS ({enc.items.length}) · no se sabe cuáles tendrá en la mano</H><Grid cols={4}>{enc.items.map((id, i) => <MOpt key={i} compact card={{ ...PREVIEW_CARDS.get(id), uid: `ei:${id}:${i}` }} />)}</Grid></>}
      </Sheet>
    </Frame>)
}

function RoomsStep({ run, onChange }) {
  return <Frame kicker="CAMINO" title={`Piso ${run.floor} superado`} sub="Elige tu próxima estancia."><Stack>{run.offers.map((k, i) => <MBig key={k} delay={i * 0.08} icon={ROOMS[k].icon} title={ROOMS[k].name} desc={ROOMS[k].desc} onClick={() => onChange(R.enterRoom(run, k))} />)}</Stack></Frame>
}

function EndStep({ run, best, onNew, onExit }) {
  const won = run.phase === 'won'
  return <Frame title={won ? '🏆 ¡Run completada!' : '💀 Fin de la run'} sub={won ? `Has derrotado a los ${FLOORS} enemigos.` : `Has caído en el piso ${run.floor + 1}. Superaste ${run.floor} de ${FLOORS}.`} actions={[<MBtn key="m" kind="ghost" onClick={onExit}>Menú</MBtn>, <MBtn key="n" onClick={onNew}>Nueva run</MBtn>]}>
    <p className="text-neutral-300 text-center">Mejor run: <b className="text-neon">{Math.max(best, run.floor)} pisos</b></p>
    <Grid>{run.roster.map((e) => <MOpt key={e.uid} card={entryView(e)} />)}</Grid>
    {run.perks.length > 0 && <><H>MEJORAS</H><div className="flex flex-wrap justify-center gap-2">{run.perks.map((k) => <span key={k} className="px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/40 text-[12px]">{PERKS[k].icon} {PERKS[k].name}</span>)}</div></>}</Frame>
}

/** Modo Rogue móvil. Mismo estado y reglas que PC (rogue/run.js); cada decisión llama a onChange(runNueva). */
export default function MRogue({ run, best, onChange, onBattle, onNew, onAbandon, onExit }) {
  const [card, setCard] = useState(null), [more, setMore] = useState(false)
  const r = run ?? { phase: 'start', perks: [], floor: 0 }
  return (
    <InspectCtx.Provider value={setCard}>
      <div className="m-screen">
        <div className="m-floor opacity-25" aria-hidden />
        <Header run={r} onExit={onExit} onMore={() => setMore(true)} />
        <main className="relative z-10 flex-1 min-h-0">
          {!run ? <Splash best={best} onNew={onNew} />
            : run.phase === 'start' ? <StartStep run={run} onChange={onChange} />
            : run.phase === 'intro' || run.phase === 'battle' ? <IntroStep run={run} onBattle={onBattle} />
            : run.phase === 'rooms' ? <RoomsStep run={run} onChange={onChange} />
            : run.phase === 'room' ? <RoomScreen run={run} onChange={onChange} />
            : <EndStep run={run} best={best} onNew={onNew} onExit={onExit} />}
        </main>
        {run && run.roster.length > 0 && !['won', 'lost'].includes(run.phase) && <DeckBar run={run} />}
        {run && <RunSheet run={run} open={more} onClose={() => setMore(false)} onAbandon={onAbandon} />}
        <CardSheet card={card} onClose={() => setCard(null)} z={110} />
      </div>
    </InspectCtx.Provider>)
}
