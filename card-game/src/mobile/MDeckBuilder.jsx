import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import MCard from './ui/MCard.jsx'
import CardSheet from './ui/CardSheet.jsx'
import { MBtn, Sheet } from './ui/Sheet.jsx'
import { CHARACTERS, ITEMS } from '../data/cards.js'
import { TYPES } from '../data/types.js'
import { MAX_COPIES, MAX_TOTAL, MIN_CHARS, PREVIEW_CARDS, deckTotals, validateDeck, allowedCopies } from '../data/deck.js'
import { Z } from '../ui/layers.js'
import { ownedLegendaries } from '../data/skins.js'
import { legendaryFace } from '../ui/legendaryArt.js'

const ALL = [...CHARACTERS, ...ITEMS].map((c) => PREVIEW_CARDS.get(c.id))
const order = (a, b) => (a.kind === b.kind ? (a.type ?? '').localeCompare(b.type ?? '') || (b.rank ?? 0) - (a.rank ?? 0) || a.name.localeCompare(b.name) : a.kind === 'item' ? 1 : -1)
const SORTED = [...ALL].sort(order)
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Carta de la colección: tocar = +1 · «−» siempre visible (en el móvil no hay hover) · «i» = ver en grande. memo → solo se repinta la carta tocada. */
const Tile = memo(function Tile({ card, n, locked, onAdd, onSub, onInfo, owned, skinLeg, skinOn, onSkin }) {
  const missing = owned === 0 // álbum: carta aún no conseguida (silueta apagada, no se puede añadir)
  return (
    <div className="relative">
      <button type="button" data-id={card.id} data-missing={missing || undefined} onClick={() => !missing && onAdd(card.id)} aria-disabled={missing || undefined} aria-label={missing ? `${card.name}: no conseguida` : `Añadir ${card.name} (${n} de ${owned ?? MAX_COPIES})`} className={`m-press block w-full ${missing ? 'opacity-30 grayscale' : locked ? 'opacity-45' : ''}`} style={{ contentVisibility: 'auto' }}><MCard card={skinOn ? legendaryFace(skinLeg.id, card) : card} glow={n > 0} /></button>
      {skinLeg && <button type="button" data-skin={skinLeg.id} aria-pressed={!!skinOn} onClick={() => onSkin(card.id, skinOn ? null : skinLeg.id)} className={`m-press absolute top-1 left-1/2 -translate-x-1/2 h-8 px-2.5 rounded-full font-display font-black text-[10px] border ${skinOn ? 'bg-amber-300 text-black border-amber-100' : 'bg-black/80 text-amber-200 border-amber-300/60'}`}>★ {skinOn ? 'SKIN' : 'USAR'}</button>}
      <button type="button" aria-label={`Ver ${card.name}`} onClick={() => onInfo(card)} className="absolute top-1 left-1 w-8 h-8 rounded-full bg-black/75 border border-white/30 text-[13px] font-bold italic grid place-items-center">i</button>
      {owned > 0 && <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/80 border border-white/20 text-[10px] font-display font-bold text-neutral-100 pointer-events-none">Tienes {owned}</span>}
      {missing && <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-fit px-2 py-1 rounded-md bg-black/85 text-[10px] font-display font-bold tracking-wide text-neutral-300 pointer-events-none">NO CONSEGUIDA</span>}
      {n > 0 && <>
        <span key={n} className="pop absolute -top-2 -right-1 min-w-[28px] h-7 px-1.5 grid place-items-center rounded-full bg-neon text-black font-display font-bold text-sm pointer-events-none">×{n}</span>
        <button type="button" aria-label={`Quitar una unidad de ${card.name}`} onClick={() => onSub(card.id)} className="m-press absolute bottom-1.5 right-1.5 w-10 h-10 rounded-full bg-red-600 border border-white/40 font-bold text-xl leading-none grid place-items-center">−</button></>}
    </div>)
})

const Pill = ({ on, color, children, ...p }) => <button type="button" {...p} className={`m-press shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold border ${on ? 'text-black' : 'text-neutral-200 bg-white/[.07] border-white/15'}`} style={on ? { background: color ?? '#7ff5ff', borderColor: color ?? '#7ff5ff' } : undefined}>{children}</button>

/** Constructor de mazo móvil: filtros en una tira deslizable, cuadrícula de 3 columnas, contadores fijos arriba y barra de guardado abajo. Trabaja sobre un BORRADOR. */
export default function MDeckBuilder({ initial, onSave, onClose, album = null, legendaries = [], skins = {}, onSkin }) {
  const skinBy = useMemo(() => new Map(ownedLegendaries(legendaries).map((l) => [l.base, l])), [legendaries])
  const [draft, setDraft] = useState(() => ({ ...(initial || {}) })), [tab, setTab] = useState('all'), [type, setType] = useState(null), [q, setQ] = useState(''), [info, setInfo] = useState(null), [ask, setAsk] = useState(false), [note, setNote] = useState(null), [own, setOwn] = useState('all') // all | owned | missing (solo con álbum)
  const have = useCallback((id) => (album ? allowedCopies(album, id) : MAX_COPIES), [album])
  const { chars, items, total } = useMemo(() => deckTotals(draft), [draft]), check = useMemo(() => validateDeck(draft), [draft])
  const dirty = useMemo(() => JSON.stringify(Object.entries(draft).sort()) !== JSON.stringify(Object.entries(initial || {}).sort()), [draft, initial])
  const ref = useRef(draft); ref.current = draft
  const flash = (t) => { setNote({ k: Date.now(), t }); setTimeout(() => setNote((n) => (n && Date.now() - n.k >= 1700 ? null : n)), 1800) }
  const add = useCallback((id) => { const d = ref.current, n = d[id] || 0; if (n >= have(id)) return flash(have(id) >= MAX_COPIES ? `Máximo ${MAX_COPIES} unidades de la misma carta.` : `Solo tienes ${have(id)} en tu álbum.`); if (deckTotals(d).total >= MAX_TOTAL) return flash(`El mazo está lleno (${MAX_TOTAL} cartas).`); setDraft({ ...d, [id]: n + 1 }) }, [have])
  const sub = useCallback((id) => { const d = { ...ref.current }; if (d[id] > 1) d[id]--; else delete d[id]; setDraft(d) }, [])
  const shown = useMemo(() => { const s = norm(q.trim()); return SORTED.filter((c) => (tab === 'mine' ? !!draft[c.id] : tab === 'all' || c.kind === tab) && (!type || c.type === type) && (!s || norm(c.name).includes(s)) && (!album || own === 'all' || (own === 'owned') === ((album[c.id] || 0) > 0))) }, [tab, type, q, own, album, tab === 'mine' ? draft : null]) // eslint-disable-line
  const full = total >= MAX_TOTAL, empty = total === 0, canSave = empty || check.ok
  const tryClose = () => (dirty ? setAsk(true) : onClose())
  return createPortal(
    <motion.div className="m-screen bg-[#080814]" style={{ zIndex: Z.panel }} role="dialog" aria-label="Constructor de mazo" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ duration: 0.2 }}>
      <header className="shrink-0 px-3 pt-2 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <button type="button" onClick={tryClose} aria-label="Cerrar" className="m-press w-11 h-11 rounded-xl bg-white/10 text-lg">←</button>
          <h2 className="font-display text-xl font-bold tracking-[.1em] flex-1">TU <span className="text-neon">MAZO</span></h2>
          <button type="button" disabled={empty} onClick={() => setDraft({})} className="m-press h-11 px-3.5 rounded-xl bg-white/10 text-sm font-semibold disabled:opacity-35">Vaciar</button>
        </div>
        <div className="flex gap-1.5 mt-2 font-display text-[12px]" aria-live="polite">
          <span className={`flex-1 text-center py-1.5 rounded-lg bg-white/[.07] ${full ? 'text-amber-300' : ''}`}>Cartas <b>{total}</b>/{MAX_TOTAL}</span>
          <span className={`flex-1 text-center py-1.5 rounded-lg bg-white/[.07] ${!empty && chars < MIN_CHARS ? 'text-red-300' : ''}`}>Pers. <b>{chars}</b> (mín. {MIN_CHARS})</span>
          <span className="flex-1 text-center py-1.5 rounded-lg bg-white/[.07]">Objetos <b>{items}</b></span>
        </div>
        <p className="text-[12px] leading-snug mt-1.5 text-center">{!empty && !check.ok ? <span className="text-red-300">{check.error}</span> : empty ? <span className="text-neutral-400">{album ? 'Vacío = mazo aleatorio de tu álbum.' : 'Vacío = mazo aleatorio.'} Toca una carta para añadirla.</span> : <span className="text-emerald-300">Mazo válido.</span>}</p>
        <div className="m-hscroll flex gap-2 mt-2 -mx-3 px-3 pb-1">
          {[['all', 'Todas'], ['creature', 'Personajes'], ['item', 'Objetos'], ['mine', `Mi mazo (${total})`]].map(([k, l]) => <Pill key={k} on={tab === k} onClick={() => { setTab(k); if (k === 'item') setType(null) }}>{l}</Pill>)}
          {album && <><span className="shrink-0 w-px bg-white/15 mx-1" />{[['all', 'Todo el álbum'], ['owned', 'Conseguidas'], ['missing', 'Faltan']].map(([k, l]) => <Pill key={k} on={own === k} onClick={() => setOwn(k)}>{l}</Pill>)}</>}
          <span className="shrink-0 w-px bg-white/15 mx-1" />
          {Object.entries(TYPES).map(([k, t]) => <Pill key={k} on={type === k} color={t.color} disabled={tab === 'item'} aria-pressed={type === k} onClick={() => setType(type === k ? null : k)}>{t.name}</Pill>)}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre…" aria-label="Buscar carta" spellCheck={false} className="mt-2 w-full h-10 px-3 rounded-xl bg-white/[.06] border border-white/20 focus:border-neon outline-none placeholder:text-white/30" />
      </header>
      <section aria-label="Colección" className="m-scroll flex-1 min-h-0 px-3 pt-4 pb-6">
        {shown.length === 0 ? <p className="text-neutral-400 mt-10 text-center">{tab === 'mine' ? 'Aún no has elegido cartas.' : 'Ninguna carta coincide con el filtro.'}</p>
          : <div className="grid grid-cols-3 gap-x-3 gap-y-5">{shown.map((c) => <Tile key={c.id} card={c} n={draft[c.id] || 0} locked={(draft[c.id] || 0) >= have(c.id) || full} onAdd={add} onSub={sub} onInfo={setInfo} owned={album ? album[c.id] || 0 : null} skinLeg={skinBy.get(c.id)} skinOn={skinBy.get(c.id) && skins[c.id] === skinBy.get(c.id).id} onSkin={onSkin} />)}</div>}
      </section>
      <footer className="shrink-0 grid grid-cols-[1fr_2fr] gap-2.5 px-3 pt-2 pb-3 border-t border-white/10 bg-[#0b0c18]">
        <MBtn kind="ghost" onClick={tryClose}>Cancelar</MBtn>
        <MBtn disabled={!canSave} onClick={() => canSave && onSave(empty ? null : draft)}>{empty ? 'Usar aleatorio' : 'Guardar y usar'}</MBtn>
      </footer>
      <CardSheet card={info} onClose={() => setInfo(null)} z={Z.panel + 10} />
      <Sheet open={ask} onClose={() => setAsk(false)} title="¿Descartar los cambios?" z={Z.confirm}><p className="text-neutral-300 mb-4">Los cambios de este mazo no se han guardado.</p><div className="grid grid-cols-2 gap-2.5"><MBtn kind="ghost" onClick={() => setAsk(false)}>Seguir</MBtn><MBtn kind="danger" onClick={onClose}>Descartar</MBtn></div></Sheet>
      <AnimatePresence>{note && <motion.div key={note.k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status" className="fixed left-3 right-3 mx-auto w-fit max-w-[92vw] text-center bottom-24 px-4 py-2.5 rounded-xl bg-black border border-amber-300/60 text-amber-200 font-semibold text-sm pointer-events-none" style={{ zIndex: Z.toast }}>{note.t}</motion.div>}</AnimatePresence>
    </motion.div>, document.body)
}
