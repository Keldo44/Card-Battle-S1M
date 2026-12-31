import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import Card from './Card.jsx'
import { PreviewProvider, usePreview } from './CardPreview.jsx'
import { CHARACTERS, ITEMS } from '../data/cards.js'
import { TYPES } from '../data/types.js'
import { MAX_COPIES, MAX_TOTAL, MIN_CHARS, PREVIEW_CARDS, deckTotals, validateDeck, allowedCopies } from '../data/deck.js'
import { Z } from '../ui/layers.js'
import { ownedLegendaries } from '../data/skins.js'
import { legendaryFace } from '../ui/legendaryArt.js'

const TPL = PREVIEW_CARDS
const ALL = [...CHARACTERS, ...ITEMS].map((c) => TPL.get(c.id))
const order = (a, b) => (a.kind === b.kind ? (a.type ?? '').localeCompare(b.type ?? '') || (b.rank ?? 0) - (a.rank ?? 0) || a.name.localeCompare(b.name) : a.kind === 'item' ? 1 : -1)
const SORTED = [...ALL].sort(order)
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Carta de la colección. memo + callbacks estables: añadir una unidad solo repinta ESA carta, no las ~90 restantes. */
const Tile = memo(function Tile({ card, n, locked, onAdd, onSub, bind, owned, skinLeg, skinOn, onSkin }) {
  const missing = owned === 0 // álbum: carta aún no conseguida (silueta apagada, no se puede añadir)
  return (
    <div className="relative group" {...bind(card)}>
      <button type="button" data-hit="tile" data-id={card.id} data-missing={missing || undefined} onClick={() => !missing && onAdd(card.id)} aria-disabled={missing || undefined} aria-label={missing ? `${card.name}: no conseguida` : `Añadir ${card.name} (${n} de ${owned ?? MAX_COPIES})`}
        className={`block w-full rounded-[8%/5.8%] transition-transform duration-150 ${missing ? 'opacity-30 grayscale cursor-not-allowed' : locked ? 'opacity-45 cursor-not-allowed' : 'hover:-translate-y-1 hover:scale-[1.03] cursor-pointer'}`}>
        <Card card={skinOn ? legendaryFace(skinLeg.id, card) : card} glow={n > 0} />
      </button>
      {skinLeg && <button type="button" data-hit="skin" data-skin={skinLeg.id} aria-pressed={!!skinOn} onClick={() => onSkin(card.id, skinOn ? null : skinLeg.id)} title={skinLeg.name}
        className={`absolute top-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full font-display font-black text-[10px] tracking-wider border ${skinOn ? 'bg-amber-300 text-black border-amber-100 shadow-[0_0_12px_#facc15]' : 'bg-black/80 text-amber-200 border-amber-300/60 hover:bg-amber-300/20'}`}>★ {skinOn ? 'SKIN PUESTA' : 'USAR SKIN'}</button>}
      {owned > 0 && <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-black/80 border border-white/20 text-[11px] font-display font-bold text-neutral-100 pointer-events-none">Tienes {owned}</span>}
      {missing && <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-fit px-2.5 py-1 rounded-md bg-black/85 text-[11px] font-display font-bold tracking-wide text-neutral-300 pointer-events-none">NO CONSEGUIDA</span>}
      {n > 0 && (
        <>
          <span key={n} className="pop absolute -top-2 -right-2 min-w-[28px] h-7 px-1.5 grid place-items-center rounded-full bg-neon text-black font-display font-bold text-sm shadow-[0_2px_8px_rgba(0,0,0,.6)] pointer-events-none">×{n}</span>
          <button type="button" data-hit="tile-sub" onClick={() => onSub(card.id)} aria-label={`Quitar una unidad de ${card.name}`}
            className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/80 border border-white/30 font-bold text-lg leading-none opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-red-600 transition-opacity">−</button>
        </>)}
    </div>)
})

/** Carta de la franja superior (tu mazo): clic = quitar una unidad. */
const Picked = memo(function Picked({ card, n, onSub, bind }) {
  return (
    <motion.button type="button" data-hit="picked" data-id={card.id} onClick={() => onSub(card.id)} aria-label={`Quitar una unidad de ${card.name} (${n})`} {...bind(card)}
      initial={{ opacity: 0, scale: 0.8, y: -12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.16 }}
      className="relative shrink-0 hover:-translate-y-0.5 transition-transform" style={{ width: 'var(--sw)' }}>
      <Card card={card} glow={false} />
      <span key={n} className="pop absolute -top-1.5 -right-1.5 min-w-[26px] h-6 px-1 grid place-items-center rounded-full bg-neon text-black font-display font-bold text-xs pointer-events-none">×{n}</span>
    </motion.button>)
})

const Tab = ({ on, children, ...p }) => (
  <button type="button" {...p} className={`px-4 py-1.5 rounded-lg font-semibold text-sm transition-colors ${on ? 'bg-neon text-black' : 'bg-white/10 hover:bg-white/20 text-neutral-200'}`}>{children}</button>)

/**
 * Constructor de mazo a pantalla completa (portal en <body>). Arriba: tu mazo (clic en una carta = quitar una unidad).
 * Debajo: la colección (clic = añadir una unidad; clics repetidos = más copias, hasta MAX_COPIES). Hover = zoom y descripción.
 * Trabaja sobre un BORRADOR: nada se guarda hasta «Guardar y usar». onSave(counts | null) · onClose().
 */
export default function DeckBuilder(props) {
  const resolve = useCallback((uid) => TPL.get(uid), [])
  return createPortal(
    <motion.div className="fixed inset-0 flex flex-col bg-[#080814]" style={{ zIndex: Z.panel, '--sw': 'clamp(84px, 11.5vh, 140px)' }} role="dialog" aria-label="Constructor de mazo"
      initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.985 }} transition={{ duration: 0.18 }}>
      <PreviewProvider resolve={resolve} side="auto"><Builder {...props} /></PreviewProvider>
    </motion.div>, document.body)
}

function Builder({ initial, onSave, onClose, album = null, legendaries = [], skins = {}, onSkin }) {
  const skinBy = useMemo(() => new Map(ownedLegendaries(legendaries).map((l) => [l.base, l])), [legendaries]) // carta base → legendaria que la camufla
  const { bind, hide } = usePreview()
  const [draft, setDraft] = useState(() => ({ ...(initial || {}) }))
  const [tab, setTab] = useState('all')       // all | creature | item
  const [own, setOwn] = useState('all')       // all | owned | missing (solo con álbum)
  const have = useCallback((id) => (album ? allowedCopies(album, id) : MAX_COPIES), [album])
  const [type, setType] = useState(null)      // null | 'A' | 'V' | 'F'
  const [q, setQ] = useState('')
  const [askDiscard, setAskDiscard] = useState(false)
  const [note, setNote] = useState(null)
  const strip = useRef(null)
  const { chars, items, total } = useMemo(() => deckTotals(draft), [draft])
  const check = useMemo(() => validateDeck(draft), [draft])
  const dirty = useMemo(() => JSON.stringify(Object.entries(draft).sort()) !== JSON.stringify(Object.entries(initial || {}).sort()), [draft, initial])
  const draftRef = useRef(draft); draftRef.current = draft

  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 1800); return () => clearTimeout(t) }, [note])

  const add = useCallback((id) => {
    const d = draftRef.current, n = d[id] || 0
    if (n >= have(id)) return setNote({ k: Date.now(), t: have(id) >= MAX_COPIES ? `Máximo ${MAX_COPIES} unidades de la misma carta.` : `Solo tienes ${have(id)} en tu álbum.` })
    if (deckTotals(d).total >= MAX_TOTAL) return setNote({ k: Date.now(), t: `El mazo está lleno (${MAX_TOTAL} cartas).` })
    setDraft({ ...d, [id]: n + 1 })
  }, [have])
  const sub = useCallback((id) => {
    const d = { ...draftRef.current }; if (d[id] > 1) d[id]--; else delete d[id]
    setDraft(d)
  }, [])

  const tryClose = useCallback(() => { if (dirty) setAskDiscard(true); else onClose() }, [dirty, onClose])
  useEffect(() => {
    const on = (e) => { if (e.key === 'Escape') { e.stopPropagation(); askDiscard ? setAskDiscard(false) : tryClose() } }
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true)
  }, [askDiscard, tryClose])

  const picked = useMemo(() => SORTED.filter((c) => draft[c.id]), [draft])
  const shown = useMemo(() => {
    const s = norm(q.trim())
    return SORTED.filter((c) => (tab === 'all' || c.kind === tab) && (!type || c.type === type) && (!s || norm(c.name).includes(s))
      && (!album || own === 'all' || (own === 'owned') === ((album[c.id] || 0) > 0)))
  }, [tab, type, q, own, album])
  const ownedCount = useMemo(() => (album ? SORTED.filter((c) => (album[c.id] || 0) > 0).length : null), [album])
  useEffect(() => { if (askDiscard) hide() }, [askDiscard, hide])
  const full = total >= MAX_TOTAL
  const empty = total === 0
  const canSave = empty || check.ok
  const save = () => canSave && onSave(empty ? null : draft)

  return (
      <>
        {/* Cabecera */}
        <header className="shrink-0 h-16 px-6 flex items-center gap-5 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-[.14em]">TU <span className="text-neon">MAZO</span></h2>
          {album && <span className="px-3 py-1 rounded-lg bg-amber-300/15 border border-amber-300/40 text-amber-200 font-display text-sm" title="Cartas distintas conseguidas">Álbum <b className="tabular-nums">{ownedCount}</b>/{SORTED.length}</span>}
          <div className="flex items-center gap-2 font-display text-sm" aria-live="polite">
            <span className={`px-3 py-1 rounded-lg bg-white/[.07] ${full ? 'text-amber-300' : ''}`}>Cartas <b className="tabular-nums">{total}</b>/{MAX_TOTAL}</span>
            <span className={`px-3 py-1 rounded-lg bg-white/[.07] ${!empty && chars < MIN_CHARS ? 'text-red-300' : ''}`}>Personajes <b className="tabular-nums">{chars}</b> <span className="text-neutral-400">(mín. {MIN_CHARS})</span></span>
            <span className="px-3 py-1 rounded-lg bg-white/[.07]">Objetos <b className="tabular-nums">{items}</b></span>
          </div>
          <p className="min-w-0 flex-1 text-sm leading-snug text-neutral-300 text-right">
            {!empty && !check.ok ? <span className="text-red-300">{check.error}</span> : empty ? (album ? 'Vacío = mazo aleatorio de tu álbum.' : 'Vacío = mazo aleatorio.') : <span className="text-emerald-300">Mazo válido.</span>}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={empty} onClick={() => setDraft({})} className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm disabled:opacity-35 disabled:cursor-not-allowed">Vaciar</button>
            <button type="button" onClick={tryClose} className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm">Cancelar · Esc</button>
            <button type="button" disabled={!canSave} onClick={save} className="px-5 py-2 rounded-lg bg-neon text-black font-display font-bold disabled:opacity-35 disabled:cursor-not-allowed">{empty ? 'Usar mazo aleatorio' : 'Guardar y usar'}</button>
          </div>
        </header>

        {/* Cartas elegidas (arriba del todo). La rueda del ratón desplaza en horizontal. */}
        <section aria-label="Cartas de tu mazo" className="shrink-0 border-b border-white/10 bg-white/[.025]">
          <div ref={strip} onWheel={(e) => { if (strip.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current.scrollLeft += e.deltaY }}
            className="flex items-center gap-3 overflow-x-auto overflow-y-hidden px-6 py-3" style={{ height: 'calc(var(--sw) * 1.4 + 28px)' }}>
            <AnimatePresence initial={false}>
              {picked.map((c) => <Picked key={c.id} card={c} n={draft[c.id]} onSub={sub} bind={bind} />)}
            </AnimatePresence>
            {empty && <p className="text-neutral-400 text-[15px] mx-auto">Pulsa cartas de tu colección para añadirlas. Pulsa una carta de aquí para quitarla. Hasta {MAX_COPIES} unidades de cada una (si las tienes).</p>}
          </div>
        </section>

        {/* Filtros */}
        <div className="shrink-0 px-6 py-3 flex items-center gap-3 flex-wrap">
          <div className="flex gap-2">
            <Tab on={tab === 'all'} onClick={() => setTab('all')}>Todas</Tab>
            <Tab on={tab === 'creature'} onClick={() => setTab('creature')}>Personajes</Tab>
            <Tab on={tab === 'item'} onClick={() => { setTab('item'); setType(null) }}>Objetos</Tab>
          </div>
          <div className="flex gap-2 pl-3 border-l border-white/15">
            {Object.entries(TYPES).map(([k, t]) => (
              <button key={k} type="button" disabled={tab === 'item'} onClick={() => setType(type === k ? null : k)} aria-pressed={type === k}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${type === k ? 'text-black' : 'text-neutral-200 bg-white/[.06] hover:bg-white/15'}`}
                style={{ borderColor: t.color, background: type === k ? t.color : undefined }}>{t.name}</button>))}
          </div>
          {album && <div className="flex gap-2 pl-3 border-l border-white/15">
            <Tab on={own === 'all'} onClick={() => setOwn('all')}>Todo el álbum</Tab>
            <Tab on={own === 'owned'} onClick={() => setOwn('owned')}>Conseguidas</Tab>
            <Tab on={own === 'missing'} onClick={() => setOwn('missing')}>Faltan</Tab>
          </div>}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre…" aria-label="Buscar carta" spellCheck={false}
            className="ml-auto w-64 px-3 py-1.5 rounded-lg bg-white/[.06] border border-white/20 focus:border-neon outline-none text-sm placeholder:text-white/30" />
          <span className="text-sm text-neutral-400 tabular-nums">{shown.length} cartas</span>
        </div>

        {/* Colección */}
        <section aria-label="Colección" className="flex-1 min-h-0 overflow-y-auto px-6 pb-8 pt-3">
          {shown.length === 0 ? <p className="text-neutral-400 mt-10 text-center">Ninguna carta coincide con el filtro.</p> : (
            <div className="grid gap-x-4 gap-y-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(clamp(118px, 9.5vw, 170px), 1fr))' }}>
              {shown.map((c) => {
                const n = draft[c.id] || 0
                return <Tile key={c.id} card={c} n={n} locked={n >= have(c.id) || full} onAdd={add} onSub={sub} bind={bind} owned={album ? album[c.id] || 0 : null} skinLeg={skinBy.get(c.id)} skinOn={skinBy.get(c.id) && skins[c.id] === skinBy.get(c.id).id} onSkin={onSkin} />
              })}
            </div>)}
        </section>

        <AnimatePresence>
          {note && <motion.div key={note.k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"
            className="fixed left-1/2 -translate-x-1/2 bottom-8 px-5 py-2.5 rounded-xl bg-black/90 border border-amber-300/60 text-amber-200 font-semibold pointer-events-none" style={{ zIndex: Z.toast }}>{note.t}</motion.div>}
          {askDiscard && (
            <motion.div key="discard" className="fixed inset-0 grid place-items-center bg-black/70" style={{ zIndex: Z.confirm }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="w-[min(420px,90vw)] rounded-2xl border border-white/15 bg-[#0d0e1c] p-6 text-center">
                <h3 className="font-display text-xl font-bold">¿Descartar los cambios?</h3>
                <p className="text-sm text-neutral-300 mt-1.5">Los cambios de este mazo no se han guardado.</p>
                <div className="flex gap-3 mt-5">
                  <button type="button" autoFocus onClick={() => setAskDiscard(false)} className="flex-1 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">Seguir editando</button>
                  <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 font-display font-bold">Descartar</button>
                </div>
              </div>
            </motion.div>)}
        </AnimatePresence>
      </>
  )
}
