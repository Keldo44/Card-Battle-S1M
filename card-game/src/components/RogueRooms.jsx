import { useState } from 'react'
import { motion } from 'framer-motion'
import { PERKS, UPGRADES, ROOMS, MAX_POWERS, RARITY, rarityOf, viewOf } from '../data/rogue.js'
import { PREVIEW_CARDS } from '../data/deck.js'
import * as R from '../rogue/run.js'
import { CardOption, BigOption, Btn, Frame } from './RogueParts.jsx'

/** Etiqueta de rareza con su probabilidad de aparición: «Rara · 30 %». */
const rar = (x) => { const r = RARITY[rarityOf(x)]; return { tag: `${r.name} · ${r.w} %`, tagColor: r.color, rarity: rarityOf(x) } }
const entryView = (e) => viewOf(e, e.uid)
const itemView = (id, uid) => ({ ...PREVIEW_CARDS.get(id), uid })

/** Etiqueta pequeña sobre una carta ofrecida. */
const Pill = ({ children, color = '#7ff5ff' }) => <span className="text-[10px] font-bold font-display tracking-wide px-2 py-0.5 rounded-full text-black whitespace-nowrap" style={{ background: color }}>{children}</span>

/** Cuadrícula con tu mazo de personajes (para Forja, Gemelos, Purga y Trueque). */
function RosterGrid({ run, selected, onSelect, disabledFn, hasSel, width = 'calc(var(--cw) * 0.8)' }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-6 gap-y-5 max-w-[1500px]">
      {run.roster.map((e) => <CardOption key={e.uid} card={entryView(e)} width={width} selected={selected === e.uid} dimmed={hasSel && selected !== e.uid} disabled={disabledFn?.(e)} onClick={() => onSelect(e.uid)} />)}
    </div>)
}

/** Cartas que se ofrecen (reclutamiento, trueque…): al elegir una, las demás se apagan. */
function Offer({ ids, make, sel, setSel, width = 'calc(var(--cw) * 1.1)', tag }) {
  return (
    <div className="flex gap-9 items-start justify-center flex-wrap">
      {ids.map((id) => { const c = make(id); return <CardOption key={id} card={c} width={width} selected={sel === id} dimmed={!!sel && sel !== id} onClick={() => setSel(id)} sub={tag?.(c)} /> })}
    </div>)
}

/** FORJA: 1) mejora · 2) carta (de tu mazo o del rival vencido, que se queda contigo) · vista previa del resultado. «Yunque doble» = 2 mejoras seguidas. */
function Forge({ run, onChange, leave, title }) {
  const { options, foes = [], uses = 1 } = run.room
  const [up, setUp] = useState(null), [sel, setSel] = useState(null), [tab, setTab] = useState('mine')
  const u = up && UPGRADES[up]
  const isFoe = sel?.startsWith(R.FOE_PREFIX), foeId = isFoe ? sel.slice(R.FOE_PREFIX.length) : null
  const src = isFoe ? { uid: sel, id: foeId, atk: 0, hp: 0, powers: [] } : run.roster.find((e) => e.uid === sel)
  const after = src && u ? R.upgraded(src, u) : null
  const ok = (e) => !!up && R.canForge(e, up)
  const apply = () => { const r = R.forgeApply(run, up, sel); setSel(null); setUp(null); onChange(r) }
  const pickUp = (k) => { setUp(k); if (src && !R.canForge(src, k)) setSel(null) }
  return (
    <Frame kicker={uses > 1 ? `ESTANCIA · MEJORA 1 DE ${uses}` : 'ESTANCIA'} title={title} sub={`1) Elige la mejora · 2) Elige la carta que la recibe (máx. ${MAX_POWERS} poderes por carta).`}
      actions={<>{leave}<Btn disabled={!after} onClick={apply}>Forjar</Btn></>}>
      <div className="flex items-start justify-center gap-10 max-w-full">
        <div className="flex flex-col gap-3 shrink-0" aria-label="Mejoras disponibles">
          {options.map((k, i) => <BigOption key={k} row delay={i * 0.06} icon={UPGRADES[k].icon} title={UPGRADES[k].name} desc={UPGRADES[k].desc} {...rar(UPGRADES[k])} foot={UPGRADES[k].power ? 'PODER' : 'STATS'} selected={up === k} dimmed={!!up && up !== k} onClick={() => pickUp(k)} />)}
        </div>
        <div className="flex flex-col items-center gap-4 min-w-0">
        {foes.length > 0 && (
          <div role="tablist" aria-label="Origen de la carta" className="flex gap-2 p-1 rounded-xl bg-black/40 border border-white/10">
            {[['mine', `Mi mazo (${run.roster.length})`], ['foe', `⚔ Cartas del rival (${foes.length})`]].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} data-hit="forge-tab" onClick={() => setTab(k)}
                className={`px-4 py-1.5 rounded-lg text-sm font-display font-bold transition-colors ${tab === k ? 'bg-neon text-black' : 'text-neutral-300 hover:bg-white/10'}`}>{l}</button>))}
          </div>)}
        <div className="flex items-start gap-10 justify-center">
          {tab === 'mine' || !foes.length
            ? <RosterGrid run={run} selected={sel} hasSel={!!sel} onSelect={setSel} disabledFn={(e) => !ok(e)} />
            : <div className="flex flex-col items-center gap-3">
                <p className="text-sm text-amber-200 max-w-[520px] text-center leading-snug">Cartas del rival que acabas de vencer. La que forjes <b>se une a tu mazo</b> con la mejora aplicada.</p>
                <div className="flex flex-wrap justify-center gap-x-6 gap-y-5 max-w-[1100px]">
                  {foes.map((id) => { const c = viewOf({ id, atk: 0, hp: 0, powers: [] }, `${R.FOE_PREFIX}${id}`); return <CardOption key={id} card={c} width="calc(var(--cw) * 0.8)" selected={sel === c.uid} dimmed={!!sel && sel !== c.uid} disabled={!ok({ powers: [] })} onClick={() => setSel(c.uid)} sub={<Pill color="#fbbf24">DEL RIVAL</Pill>} /> })}
                </div>
              </div>}
          {after && (
            <motion.div key={`${up}:${sel}`} initial={{ opacity: 0, x: 24, scale: 0.9 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }} className="flex flex-col items-center gap-2">
              <p className="font-display text-sm tracking-[.14em] text-neon">RESULTADO</p>
              <CardOption card={viewOf({ ...after, uid: 'forge:preview' })} width="calc(var(--cw) * 0.8)" selected noSeal />
              {isFoe && <Pill color="#fbbf24">SE UNE A TU MAZO</Pill>}
            </motion.div>)}
        </div>
        </div>
      </div>
    </Frame>)
}

/** La estancia actual (run.phase === 'room'). Cada pantalla confirma antes de aplicar y siempre se puede salir sin hacer nada. */
export default function RoomScreen({ run, onChange }) {
  const { kind, options } = run.room, meta = ROOMS[kind]
  const [sel, setSel] = useState(null)
  const leave = <Btn kind="ghost" onClick={() => onChange(R.leaveRoom(run))}>Salir sin elegir</Btn>
  const title = `${meta.icon} ${meta.name}`
  const done = (r) => { setSel(null); onChange(r) }

  if (kind === 'draft') return (
    <Frame kicker="ESTANCIA" title={title} sub="Elige 1 personaje: se une a tu mazo para el resto de la run." actions={<>{leave}<Btn disabled={!sel} onClick={() => done(R.draftPick(run, sel))}>Reclutar</Btn></>}>
      <Offer ids={options} make={(id) => viewOf({ id }, `d:${id}`)} sel={sel} setSel={setSel} />
    </Frame>)

  if (kind === 'loot') return (
    <Frame kicker="ESTANCIA" title={title} sub="Elige 1 objeto: lo tendrás disponible en los próximos combates." actions={<>{leave}<Btn disabled={!sel} onClick={() => done(R.lootPick(run, sel))}>Llevármelo</Btn></>}>
      <Offer ids={options} make={(id) => itemView(id, `l:${id}`)} sel={sel} setSel={setSel} />
    </Frame>)

  if (kind === 'shrine') return (
    <Frame kicker="ESTANCIA" title={title} sub="Elige 1 mejora permanente: te acompañará hasta el final de la run." actions={<>{leave}<Btn disabled={!sel} onClick={() => done(R.shrinePick(run, sel))}>Aceptar mejora</Btn></>}>
      <div className="flex gap-6 justify-center flex-wrap">{options.map((k, i) => <BigOption key={k} delay={i * 0.07} icon={PERKS[k].icon} title={PERKS[k].name} desc={PERKS[k].desc} {...rar(PERKS[k])}
        foot={PERKS[k].playerOnly ? 'SOLO PARA TI' : undefined} selected={sel === k} dimmed={!!sel && sel !== k} onClick={() => setSel(k)} />)}</div>
    </Frame>)

  if (kind === 'forge') return <Forge key={`${run.room.uses}:${run.roster.length}`} run={run} onChange={onChange} leave={leave} title={title} />

  if (kind === 'twins') return (
    <Frame kicker="ESTANCIA" title={title} sub="Elige el personaje que quieres duplicar (la copia conserva sus mejoras)." actions={<>{leave}<Btn disabled={!sel} onClick={() => done(R.twinsApply(run, sel))}>Duplicar</Btn></>}>
      <RosterGrid run={run} selected={sel} hasSel={!!sel} onSelect={setSel} />
    </Frame>)

  if (kind === 'purge') {
    const last = run.roster.length <= 1
    const items = run.items.map((id, i) => ({ id, i }))
    const target = sel?.startsWith('c:') ? { char: sel.slice(2) } : sel?.startsWith('i:') ? { item: Number(sel.slice(2)) } : null
    return (
      <Frame kicker="ESTANCIA" title={title} sub={last ? 'Solo tienes un personaje: no puedes eliminarlo, pero sí quitar objetos.' : 'Elige una carta para eliminarla de tu mazo para siempre.'}
        actions={<>{leave}<Btn kind="danger" disabled={!target} onClick={() => done(R.purgeApply(run, target))}>Eliminar</Btn></>}>
        <div className="flex flex-col items-center gap-6">
          <RosterGrid run={run} selected={sel?.startsWith('c:') ? sel.slice(2) : null} hasSel={!!sel} onSelect={(uid) => setSel(`c:${uid}`)} disabledFn={() => last} />
          {items.length > 0 && <>
            <p className="font-display text-sm tracking-[.14em] text-neutral-400">OBJETOS</p>
            <div className="flex flex-wrap justify-center gap-5">{items.map(({ id, i }) => <CardOption key={i} card={itemView(id, `pi:${i}`)} width="calc(var(--cw) * 0.62)" selected={sel === `i:${i}`} dimmed={!!sel && sel !== `i:${i}`} onClick={() => setSel(`i:${i}`)} label={false} />)}</div></>}
        </div>
      </Frame>)
  }

  if (kind === 'trade') {
    const source = run.roster.find((e) => e.uid === run.room.source)
    if (!source) return (
      <Frame kicker="ESTANCIA" title={title} sub="Elige el personaje que entregas a cambio de otro." actions={<>{leave}<Btn disabled={!sel} onClick={() => { const s = sel; setSel(null); onChange(R.tradeChoose(run, s)) }}>Entregar esta carta</Btn></>}>
        <RosterGrid run={run} selected={sel} hasSel={!!sel} onSelect={setSel} />
      </Frame>)
    return (
      <Frame kicker="ESTANCIA" title={title} sub="Elige tu nueva carta. La anterior se pierde con sus mejoras." actions={<>{leave}<Btn disabled={!sel} onClick={() => done(R.tradePick(run, sel))}>Quedármela</Btn></>}>
        <div className="flex items-center gap-12 justify-center">
          <div className="flex flex-col items-center gap-2"><p className="font-display text-sm tracking-[.14em] text-red-300">ENTREGAS</p><CardOption card={entryView(source)} width="calc(var(--cw) * 0.8)" dim /></div>
          <span className="text-4xl" aria-hidden>→</span>
          <Offer ids={options} make={(id) => viewOf({ id }, `t:${id}`)} sel={sel} setSel={setSel} width="calc(var(--cw) * 1.05)" />
        </div>
      </Frame>)
  }
  return null
}
