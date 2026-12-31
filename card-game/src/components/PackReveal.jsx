import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import Card from './Card.jsx'
import { PREVIEW_CARDS } from '../data/deck.js'
import { CARD_BY_ID } from '../data/cardRows.js'
import { groupCards } from '../data/shop.js'
import { Z } from '../ui/layers.js'
import LegendaryReveal from './LegendaryReveal.jsx'
import { legendaryFace } from '../ui/legendaryArt.js'
import { LEGENDARY_BY_ID, LEGENDARY } from '../data/legendary.js'
import { imageCache, PRIORITY } from '../ui/imageCache.js'
import PackSelect from './PackSelect.jsx'

// ─────────────────────────────────────────────────────────────────────────────
// APERTURA DE SOBRES (PC y móvil: componente compartido, se adapta con unidades relativas).
// ORDEN DE FASES:  select (opcional) → legend (si hay legendarias) → reveal | bulkgrid → summary
//   «select»   (opcional): varios sobres IDÉNTICOS; el usuario elige uno (PC: carrusel 3D arrastrable · móvil: pila 2D; ver PackSelect.jsx). Solo es un gesto.
//   «legend»   LAS LEGENDARIAS VAN PRIMERO. Las cartas llegan ya sorteadas del servidor, así que al abrir se sabe de inmediato si hay alguna (`events`):
//              se reproduce la animación a pantalla completa de cada una (en orden) ANTES de revelar nada, tanto en apertura individual como masiva.
//              Después se presentan las cartas con normalidad (la legendaria sale en su sitio con su sello, sin repetir el evento). No se puede saltar.
//   «reveal»   (apertura individual, estilo Pokémon TCG): se ve el MAZO/grosor de lo que queda y las cartas se descubren UNA A UNA, EXCLUSIVAMENTE tras
//              un toque/clic (nunca solas): dorso → toque → gira → toque → siguiente.
//   «bulkgrid» (apertura MASIVA): se muestran y revelan TODAS en una cuadrícula, en el orden estricto del índice (nunca según termine de cargar cada imagen).
//   «Saltar»   botón GRANDE y siempre visible en reveal/bulkgrid: va directo al RESUMEN (las legendarias ya se vieron, así que nada queda sin animar).
//   «summary»  cuadrícula con todo lo obtenido, agrupando repetidas con «xN» y marcando las ¡NUEVAS!.
// ─────────────────────────────────────────────────────────────────────────────
// BULK_FROM: a partir de más cartas que esta cifra la apertura se considera MASIVA (varios sobres de golpe) y pasa al modo cuadrícula.
export const REVEAL = { FLIP_AT: 450, HOLD: 750, BULK_FROM: 6, BULK_STEP: 90 }
const RADIUS = '8% / 5.8%'
const STAGE_W = 'min(64vw, calc((100dvh - 250px) * 0.7155), 330px)'

const faceOf = (id, legendary) => { const base = PREVIEW_CARDS.get(id) || { ...CARD_BY_ID.get(id), image: null }; return (legendary && legendaryFace(legendary, base)) || base } // legendaria: misma carta, sprite único

function FlipCard({ id, legendary, flipped, isNew, onClick, label, deck }) {
  const face = faceOf(id, legendary)
  return (
    <motion.button type="button" onClick={onClick} data-hit="pack-card" aria-label={flipped ? face.name : label} className="relative block" style={{ width: STAGE_W, perspective: 1100 }}
      initial={{ opacity: 0, y: 70, scale: 0.8, rotate: -5 }} animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 18 }}>
      {!flipped && deck}
      <motion.div animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.55, type: 'spring', stiffness: 120, damping: 15 }} style={{ transformStyle: 'preserve-3d' }} className="relative">
        <div style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}><Card card={{ kind: face.kind === 'item' ? 'item' : 'creature' }} faceDown /></div>
        <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', borderRadius: RADIUS, boxShadow: flipped ? (legendary ? '0 0 60px 14px #fde047aa' : '0 0 34px 6px #fbbf2477') : 'none' }}><Card card={face} glow={false} /></div>
      </motion.div>
      {flipped && legendary && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 12 }} className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg font-display font-black text-xs tracking-[.2em] text-black shadow-lg whitespace-nowrap" style={{ background: 'linear-gradient(90deg,#fde68a,#fff,#fde047)', boxShadow: '0 0 20px #facc15' }}>★ LEGENDARIA ★</motion.span>}
      {flipped && isNew && <motion.span initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: -8 }} transition={{ type: 'spring', stiffness: 300, damping: 12 }} className="absolute -top-3 -left-3 px-3 py-1 rounded-lg bg-amber-300 text-black font-display font-bold text-sm shadow-lg">¡NUEVA!</motion.span>}
    </motion.button>)
}

/** Mazo/grosor de cartas que quedan por revelar, asomando detrás de la carta actual (estilo Pokémon TCG). */
function DeckStack({ left }) {
  const n = Math.min(left, 5)
  if (n <= 0) return null
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none">
      {Array.from({ length: n }, (_, k) => (
        <div key={k} className="absolute inset-0" style={{ transform: `translate(${(k + 1) * 3}px, ${(k + 1) * 3}px)`, opacity: 1 - k * 0.12 }}>
          <Card card={{ kind: 'creature' }} faceDown glow={false} />
        </div>))}
    </div>)
}

/** Resumen: una miniatura por carta DISTINTA; las repetidas llevan «xN». */
function Summary({ cards }) {
  const groups = useMemo(() => groupCards(cards), [cards])
  const news = groups.filter((g) => g.isNew).length
  return (
    <>
      <div className="text-center px-4">
        <h2 className="font-display text-[clamp(22px,3.2vw,34px)] font-bold tracking-wide">{cards.length === 1 ? '¡Tu carta!' : '¡Tus cartas nuevas!'}</h2>
        <p className="text-neutral-300 text-sm mt-1" data-testid="pack-summary-count">{cards.length} carta{cards.length === 1 ? '' : 's'}{groups.length < cards.length ? ` · ${groups.length} distinta${groups.length === 1 ? '' : 's'}` : ''}{news > 0 ? ` · ${news} nueva${news === 1 ? '' : 's'}` : ''}</p>
      </div>
      <div className="w-full min-h-0 overflow-y-auto px-4 pt-5 pb-3" style={{ maxHeight: 'calc(100dvh - 230px)' }}>
        <div className="mx-auto grid justify-center gap-x-4 gap-y-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(clamp(88px, 12vw, 150px), 1fr))', maxWidth: 'min(960px, 100%)' }} data-testid="pack-summary">
          {groups.map((g, i) => (
            <motion.div key={`${g.id}#${g.legendary || ""}`} initial={{ opacity: 0, y: 24, scale: 0.85 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.045, type: 'spring', stiffness: 260, damping: 20 }} className="relative" data-testid="pack-group">
              <div style={g.legendary ? { borderRadius: RADIUS, boxShadow: '0 0 0 2px #fde047, 0 0 26px 4px #facc15aa' } : undefined}><Card card={faceOf(g.id, g.legendary)} glow={false} /></div>
              {g.legendary && <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md font-display font-black text-[9px] tracking-widest text-black whitespace-nowrap" style={{ background: 'linear-gradient(90deg,#fde68a,#fff,#fde047)' }}>★ LEGENDARIA</span>}
              {g.n > 1 && <span className="absolute -top-2 -right-2 min-w-[34px] h-[28px] px-1.5 grid place-items-center rounded-full bg-amber-300 text-black font-display font-black text-[15px] tabular-nums shadow-lg border-2 border-black/40" aria-label={`${g.n} copias`}>x{g.n}</span>}
              {g.isNew && <span className="absolute -top-2 -left-2 px-1.5 py-0.5 rounded-md bg-neon text-black font-display font-bold text-[10px] -rotate-6 shadow">NUEVA</span>}
            </motion.div>))}
        </div>
      </div>
    </>)
}

/** Cuadrícula de apertura MASIVA: todas las cartas se muestran y revelan en el orden estricto del array (índice), nunca según
 * la carga asíncrona de sus imágenes (todas van precargadas antes de llegar aquí). `revealed` = cuántas, de izquierda a derecha, ya giradas. */
function BulkGrid({ cards, revealed }) {
  return (
    <div className="w-full min-h-0 overflow-y-auto px-4 pt-5 pb-3" style={{ maxHeight: 'calc(100dvh - 260px)' }}>
      <div className="mx-auto grid justify-center gap-x-4 gap-y-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(clamp(78px, 11vw, 140px), 1fr))', maxWidth: 'min(960px, 100%)' }} data-testid="bulk-grid">
        {cards.map((c, k) => {
          const flipped = k < revealed, face = faceOf(c.id, c.legendary)
          return (
            <div key={k} className="relative" style={{ perspective: 1000 }} data-testid="bulk-card" data-flipped={flipped ? 'true' : 'false'}>
              <motion.div animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.45, type: 'spring', stiffness: 150, damping: 16 }} style={{ transformStyle: 'preserve-3d' }} className="relative">
                <div style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}><Card card={{ kind: face.kind === 'item' ? 'item' : 'creature' }} faceDown glow={false} /></div>
                <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', borderRadius: RADIUS, boxShadow: flipped && c.legendary ? '0 0 26px 4px #facc15aa' : 'none' }}><Card card={face} glow={false} /></div>
              </motion.div>
              {flipped && c.legendary && <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md font-display font-black text-[9px] tracking-widest text-black whitespace-nowrap" style={{ background: 'linear-gradient(90deg,#fde68a,#fff,#fde047)' }}>★ LEGENDARIA</span>}
              {flipped && c.isNew && <span className="absolute -top-2 -left-2 px-1.5 py-0.5 rounded-md bg-neon text-black font-display font-bold text-[10px] -rotate-6 shadow">NUEVA</span>}
            </div>)
        })}
      </div>
    </div>)
}

// OJO: el contenedor de la apertura NO lleva `exit`. Con él, al cerrar quedaba una capa invisible (opacidad 0) a pantalla completa que nunca se desmontaba y se comía todos los toques (bloqueo en móvil, había que refrescar).
const ART_WAIT_MS = 2500 // como mucho se espera esto a que baje la ilustración de la legendaria (conexión lenta) antes de reproducir el evento

/**
 * Pop-up de apertura. cards = [{ id, isNew, legendary?, firstLegendary? }]. `onAnother` (opcional) = comprar otro igual (con `price` y `coins` para habilitarlo).
 * `autoSkip` (se lee al montar): la apertura anterior se saltó → no hay elección de sobre ni carta a carta: tras las legendarias (que SIEMPRE se reproducen) va directa al resumen. `onSkipChange(bool)` avisa de si el jugador salta (true) o lo ve entero (false).
 * `choosePack` (opcional): si es > 1, antes de abrir se ven esa cantidad de sobres idénticos para elegir uno · `variant`: '3d' (PC, por defecto) | '2d' (móvil) · `icon`: emoji del sobre.
 */
export default function PackReveal({ cards, coins = 0, price = 0, busy = false, onAnother, onClose, title = 'Sobre abierto', choosePack = 0, variant, icon, autoSkip = false, onSkipChange }) {
  const n = cards.length, bulk = n > REVEAL.BULK_FROM
  // Posiciones de las cartas legendarias de ESTA apertura (se conocen al instante: vienen con las cartas).
  const events = useMemo(() => cards.reduce((a, c, k) => (c?.legendary && (!LEGENDARY.FIRST_ONLY_EVENT || c.firstLegendary) ? [...a, k] : a), []), [cards])
  const auto = useRef(autoSkip).current                      // se decide al montar (la preferencia puede cambiar mientras se ve)
  const afterLegend = auto ? 'summary' : bulk ? 'bulkgrid' : 'reveal'
  const [phase, setPhase] = useState(choosePack > 1 && !auto ? 'select' : events.length ? 'legend' : afterLegend)
  const [ev, setEv] = useState(0)                              // cuántos eventos legendarios ya se han visto
  const [i, setI] = useState(0), [flipped, setFlipped] = useState(false), [afterglow, setAfterglow] = useState(0)
  const [revealed, setRevealed] = useState(0)                  // modo masivo: cuántas cartas de la cuadrícula ya están giradas (izquierda→derecha)
  const art = useMemo(() => [...new Set(events.map((k) => faceOf(cards[k].id, cards[k].legendary).image).filter(Boolean))], [events, cards]) // ilustraciones únicas de las legendarias
  const [artReady, setArtReady] = useState(() => art.every((u) => imageCache.has(u))) // si ya están en caché no se espera nada
  const legend = phase === 'legend' && artReady ? cards[events[ev]] : null
  const toSummary = useCallback(() => setPhase('summary'), [])
  const skip = useCallback(() => { onSkipChange?.(true); setPhase('summary') }, [onSkipChange])      // «Saltar» / Esc: se recuerda para el siguiente «otro igual»
  const seenAll = useCallback(() => { onSkipChange?.(false); setPhase('summary') }, [onSkipChange])  // verlo entero: el siguiente vuelve a ser carta por carta
  const advance = useCallback(() => { if (i + 1 < n) { setI(i + 1); setFlipped(false) } else seenAll() }, [i, n, seenAll])
  // Apertura manual tipo Pokémon TCG: SOLO avanza con un toque/clic del usuario; nunca sola.
  const tap = useCallback(() => { if (phase !== 'reveal') return; flipped ? advance() : setFlipped(true) }, [phase, flipped, advance])
  const begin = () => setPhase(events.length ? 'legend' : afterLegend)             // tras elegir sobre
  const legendDone = () => { setAfterglow((k) => k + 1); if (ev + 1 < events.length) setEv(ev + 1); else { setRevealed(0); setPhase(afterLegend) } }

  // Cuadrícula masiva: revela estrictamente en orden de índice (izquierda→derecha, fila a fila), a ritmo fijo — nunca según la carga de imágenes.
  useEffect(() => {
    if (phase !== 'bulkgrid' || revealed >= n) return
    const t = setTimeout(() => setRevealed((r) => r + 1), REVEAL.BULK_STEP)
    return () => clearTimeout(t)
  }, [phase, revealed, n])
  // PRECARGA (caché LRU): las imágenes de TODA la apertura se piden ya con prioridad máxima, y las de las legendarias además quedan FIJADAS (no se expulsan
  // mientras dure) y se espera a que lleguen (máx. ART_WAIT_MS) para que el evento no se corte esperando la imagen.
  useEffect(() => {
    imageCache.preload(cards.map((c) => faceOf(c.id, c.legendary).image), { priority: PRIORITY.NOW })
    if (!art.length) { setArtReady(true); return }
    let alive = true; const ready = () => alive && setArtReady(true), t = setTimeout(ready, ART_WAIT_MS)
    imageCache.preload(art, { priority: PRIORITY.NOW, pin: true }).then(() => { clearTimeout(t); ready() })
    return () => { alive = false; clearTimeout(t); imageCache.unpin(art) }
  }, []) // eslint-disable-line
  useEffect(() => {
    const on = (e) => {
      if (phase === 'legend') return                               // el evento gestiona sus propias teclas
      if (e.key === 'Escape') return phase === 'reveal' || phase === 'bulkgrid' ? skip() : phase !== 'select' ? onClose() : null
      if ((e.key === ' ' || e.key === 'Enter') && phase === 'reveal') { e.preventDefault(); tap() }
    }
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on)
  }, [phase, onClose, tap, skip])

  const cur = cards[i]
  return createPortal(
    <motion.div className="fixed inset-0 flex flex-col items-center justify-center bg-black/90 overflow-hidden" style={{ zIndex: Z.confirm, paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="dialog" aria-label={title} data-phase={phase}>
      {legend && <LegendaryReveal key={`leg-${ev}`} face={faceOf(legend.id, legend.legendary)} title={LEGENDARY_BY_ID.get(legend.legendary)?.title} badge={events.length > 1 ? `Legendaria ${ev + 1} de ${events.length}` : null} onDone={legendDone} />}
      {phase === 'legend' && !legend && <p className="text-amber-200/70 text-sm animate-pulse" role="status">Preparando…</p>}
      {afterglow > 0 && <motion.div key={`glow-${afterglow}`} aria-hidden className="absolute inset-0 pointer-events-none" style={{ zIndex: 4, background: 'radial-gradient(circle at 50% 45%, #fff7c2, #fde04788 45%, transparent 75%)' }} initial={{ opacity: 0.95 }} animate={{ opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut' }} />}

      {phase === 'select' && <PackSelect n={choosePack} title={title} icon={icon} variant={variant} onPick={begin} />}

      {phase === 'reveal' && (
        <div className="flex flex-col items-center gap-5 px-4 w-full">
          <p className="font-display text-lg sm:text-2xl font-bold tracking-wide text-center" role="status">Carta <span className="tabular-nums text-amber-200">{i + 1}</span> de {n}</p>
          <FlipCard key={i} id={cur.id} legendary={cur.legendary} flipped={flipped} isNew={cur.isNew} onClick={tap} label={`Carta ${i + 1} de ${n} boca abajo: toca para girar`} deck={<DeckStack left={n - i - 1} />} />
          <div className="flex gap-1.5 h-2 max-w-full flex-wrap justify-center" aria-hidden>{cards.map((_, k) => <span key={k} className={`h-2 rounded-full transition-all ${k < i || (k === i && flipped) ? 'w-6 bg-amber-300' : k === i ? 'w-6 bg-white/50' : 'w-2 bg-white/20'}`} />)}</div>
          {!flipped && <p className="text-neutral-400 text-xs -mt-2" aria-hidden>Toca la carta para girarla</p>}
          {n > 1 && <motion.button type="button" onClick={skip} data-hit="pack-skip" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
            className="mt-1 min-h-[56px] px-10 rounded-2xl bg-amber-300 text-black font-display font-black text-xl tracking-wide shadow-[0_0_28px_#fbbf2466,0_6px_0_#a16207]">Saltar ⏭</motion.button>}
        </div>)}

      {phase === 'bulkgrid' && (
        <div className="flex flex-col items-center gap-3 w-full">
          <p className="font-display text-lg sm:text-2xl font-bold tracking-wide text-center" role="status">Revelando… <span className="tabular-nums text-amber-200">{Math.min(revealed, n)}</span> / {n}</p>
          <BulkGrid cards={cards} revealed={revealed} />
          <motion.button type="button" onClick={revealed >= n ? seenAll : skip} data-hit="pack-skip" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
            className="mt-1 min-h-[56px] px-10 rounded-2xl bg-amber-300 text-black font-display font-black text-xl tracking-wide shadow-[0_0_28px_#fbbf2466,0_6px_0_#a16207]">{revealed >= n ? 'Ver resumen ▶' : 'Saltar ⏭'}</motion.button>
        </div>)}

      {phase === 'summary' && (
        <div className="flex flex-col items-center gap-3 w-full">
          <Summary cards={cards} />
          <div className="flex gap-3 items-center justify-center flex-wrap px-4 pt-1">
            {onAnother && <button type="button" onClick={onAnother} disabled={coins < price || busy} data-hit="pack-again" className="min-h-[48px] px-6 rounded-xl bg-amber-300 text-black font-display font-bold disabled:opacity-35 disabled:cursor-not-allowed">Otro igual · <span className="tabular-nums">🪙 {price}</span></button>}
            <button type="button" onClick={onClose} autoFocus data-hit="pack-close" className="min-h-[48px] px-8 rounded-xl bg-neon text-black font-display font-bold">Cerrar</button>
          </div>
        </div>)}
    </motion.div>, document.body)
}
