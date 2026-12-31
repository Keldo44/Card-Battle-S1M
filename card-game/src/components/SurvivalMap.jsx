import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import Card from './Card.jsx'
import { PreviewProvider, usePreview } from './CardPreview.jsx'
import { LEVELS, AI_TIERS, KOS } from '../data/survival.js'
import { CATALOG, PREVIEW_CARDS } from '../data/deck.js'
import { buildPaths, nodePositions } from '../ui/mapPaths.js'

const N = LEVELS.length
const POS = nodePositions(N) // posición de cada nivel (en %); las LÍNEAS no salen de aquí: se generan midiendo los nodos reales (ui/mapPaths.js)
const resolve = (uid) => PREVIEW_CARDS.get(uid)
const have = (ids) => ids.map((id) => CATALOG.get(id)).filter(Boolean)

/** Cartas del enemigo (visibles en el mapa: es un enemigo prefijado). Hover = zoom. */
function Roster({ chars }) {
  const { bind } = usePreview()
  return (
    <div className="flex items-end gap-3 overflow-x-auto py-2 px-1" aria-label="Personajes del enemigo">
      {chars.map((c, i) => (
        <div key={c.id} className="shrink-0 relative" style={{ width: 'clamp(66px, 9.5vh, 104px)' }} {...bind(PREVIEW_CARDS.get(c.id))}>
          <Card card={c} glow={false} />
          {i === 0 && <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-neon text-black text-[10px] font-bold font-display whitespace-nowrap">SALE PRIMERA</span>}
        </div>))}
    </div>)
}

const Pips = ({ n }) => (
  <span className="flex items-center gap-1" aria-label={`Dificultad ${AI_TIERS[n]}`}>
    {AI_TIERS.map((_, i) => <span key={i} className={`w-3.5 h-3.5 rounded-sm rotate-45 ${i <= n ? 'bg-amber-300' : 'bg-white/15'}`} />)}
  </span>)

/**
 * Mapa de progresión de Survival: 10 niveles en un camino. Superado = verde ✓, siguiente = pulsa, bloqueado = 🔒 (se puede mirar al enemigo).
 * Abajo, ficha del nivel seleccionado. progress = niveles superados seguidos. onPlay(i) · onBack() · onReset().
 */
export default function SurvivalMap({ levels = LEVELS, progress, deckLabel, onPlay, onBack, onReset }) {
  const [sel, setSel] = useState(Math.min(progress, N - 1))
  const [sure, setSure] = useState(false)
  const lv = levels[sel]
  const unlocked = sel <= progress, cleared = sel < progress
  const chars = useMemo(() => have([...lv.team, ...lv.deck]).filter((c) => c.kind === 'creature'), [lv])
  const nItems = lv.items.length
  const kos = Math.min(KOS, chars.length)

  // Líneas PROCEDURALES: se miden los nodos reales (centro + radio en px) y se unen nivel i → nivel i+1. Se recalcula al cambiar el tamaño o el zoom.
  const areaRef = useRef(null), nodeRefs = useRef([])
  const [geo, setGeo] = useState({ w: 0, h: 0, paths: [] })
  const measure = useCallback(() => {
    const area = areaRef.current; if (!area) return
    const nodes = nodeRefs.current.map((el) => (el ? { x: el.anchor.offsetLeft, y: el.anchor.offsetTop, r: el.btn.offsetWidth / 2 } : null))
    setGeo({ w: area.clientWidth, h: area.clientHeight, paths: nodes.every(Boolean) ? buildPaths(nodes) : [] })
  }, [])
  useLayoutEffect(() => { measure() }, [measure])
  useEffect(() => {
    window.addEventListener('resize', measure)
    const ro = typeof ResizeObserver !== 'undefined' && areaRef.current ? new ResizeObserver(measure) : null
    ro?.observe(areaRef.current)
    return () => { window.removeEventListener('resize', measure); ro?.disconnect() }
  }, [measure])

  return (
    <PreviewProvider resolve={resolve} side="auto">
      <div className="h-screen flex flex-col overflow-hidden relative">
        <div className="floor opacity-30" style={{ inset: '30% 0 -25% 0' }} aria-hidden />
        <header className="relative z-10 h-16 shrink-0 px-6 flex items-center gap-5">
          <button type="button" data-hit="map-back" onClick={onBack} className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm">← Menú</button>
          <h1 className="font-display text-3xl font-bold tracking-[.2em]">CAM<span className="text-neon">PAÑA</span></h1>
          <span className="font-display text-sm px-3 py-1 rounded-lg bg-white/[.07]">Superados <b className="tabular-nums">{progress}</b>/{N}</span>
          <span className="text-sm text-neutral-400">Tu mazo: <b className="text-neutral-200">{deckLabel}</b></span>
          <div className="ml-auto flex items-center gap-2 text-sm">
            {progress > 0 && (sure
              ? <><span className="text-neutral-300">¿Borrar el progreso?</span>
                  <button type="button" onClick={() => { onReset(); setSel(0); setSure(false) }} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 font-semibold">Sí, borrar</button>
                  <button type="button" onClick={() => setSure(false)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">No</button></>
              : <button type="button" onClick={() => setSure(true)} className="px-3 py-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10">Reiniciar progreso</button>)}
          </div>
        </header>

        {/* Camino */}
        <section ref={areaRef} className="relative z-10 flex-1 min-h-0 mx-auto w-[min(1500px,96vw)]" aria-label="Mapa de niveles">
          {geo.w > 0 && (
            <svg className="absolute inset-0 pointer-events-none" width={geo.w} height={geo.h} viewBox={`0 0 ${geo.w} ${geo.h}`} aria-hidden data-testid="map-lines">
              {geo.paths.map((p) => {
                const done = p.from < progress // tramo recorrido: el nivel de origen ya está superado
                return <motion.path key={p.from} d={p.d} data-from={p.from} data-to={p.to} fill="none" strokeLinecap="round"
                  stroke={done ? '#7ff5ff' : 'rgba(255,255,255,.22)'} strokeWidth={done ? 4 : 3} strokeDasharray={done ? undefined : '3 10'}
                  initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ delay: 0.15 + p.from * 0.07, duration: 0.4 }} />
              })}
            </svg>)}
          {levels.map((l, i) => {
            const isCleared = i < progress, isCurrent = i === progress, isLocked = i > progress, boss = i === N - 1, on = i === sel
            const size = boss ? 'clamp(68px, 9vh, 96px)' : 'clamp(54px, 7vh, 76px)'
            return (
              // anchor: punto de tamaño 0 en el centro EXACTO del nivel (sin transformaciones: se mide con offsetLeft/Top). El botón y la etiqueta cuelgan de él.
              <div key={i} ref={(el) => { nodeRefs.current[i] = el ? { anchor: el, btn: el.firstChild } : null }} className="absolute w-0 h-0" style={{ left: `${POS[i].x}%`, top: `${POS[i].y}%` }}>
                <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2" style={{ width: size, height: size }}>{/* caja sin animar: la traslación va aquí para no chocar con la escala de framer-motion */}
                <motion.button type="button" data-hit="level-node" onClick={() => (on && !isLocked ? onPlay(i) : setSel(i))} title={on && !isLocked ? 'Pulsa otra vez para combatir' : undefined} aria-label={`Nivel ${i + 1}: ${l.name}${isLocked ? ' (bloqueado)' : isCleared ? ' (superado)' : ''}`} aria-pressed={on}
                  initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: on ? 1.14 : 1 }} whileHover={{ scale: 1.18 }} whileTap={{ scale: 0.95 }} transition={{ delay: i * 0.05, type: 'spring', stiffness: 300, damping: 20 }}
                  className={`relative w-full h-full grid place-items-center rounded-full font-display font-bold border-[3px] transition-colors ${boss ? 'text-3xl' : 'text-2xl'} ${
                    isCleared ? 'bg-emerald-500/90 border-emerald-200 text-black' : isCurrent ? 'bg-neon border-white text-black' : 'bg-[#15162b] border-white/25 text-white/50'} ${on ? 'ring-4 ring-white/70' : ''}`}
                  style={{ boxShadow: isCurrent ? '0 0 26px #7ff5ffaa' : '0 6px 14px rgba(0,0,0,.6)' }}>
                  {isCurrent && <span className="pulse-ring absolute inset-0 rounded-full border-2 border-neon" aria-hidden />}
                  {isLocked ? '🔒' : isCleared ? '✓' : boss ? '👑' : i + 1}
                </motion.button>
                </div>
                <span className={`absolute left-0 -translate-x-1/2 text-xs font-semibold whitespace-nowrap ${on ? 'text-white' : 'text-neutral-400'}`} style={{ top: `calc(${size} / 2 + 10px)` }}>{boss && !isLocked ? '👑 ' : ''}{l.name}</span>
              </div>)
          })}
        </section>

        {/* Ficha del nivel seleccionado */}
        <motion.section key={sel} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} aria-label="Ficha del nivel"
          className="relative z-10 shrink-0 mx-auto mb-4 w-[min(1500px,96vw)] rounded-2xl border border-white/15 bg-[#0d0e1c]/95 px-6 py-4 grid grid-cols-[minmax(240px,320px)_minmax(0,1fr)_auto] gap-6 items-center">
          <div className="min-w-0">
            <p className="font-display text-xs tracking-[.2em] text-neutral-400">NIVEL {sel + 1} DE {N}</p>
            <h2 className="font-display text-2xl font-bold leading-tight">{lv.name}</h2>
            <p className="text-sm text-neutral-300 leading-snug mt-1.5">{lv.blurb}</p>
            <div className="flex items-center gap-3 mt-3 text-sm text-neutral-300"><span>IA <b className="text-white">{AI_TIERS[lv.ai]}</b></span><Pips n={lv.ai} /></div>
            <div className="flex gap-2 mt-2 flex-wrap">
              <span className="chip bg-white/10">{chars.length} personaje{chars.length === 1 ? '' : 's'}</span>
              <span className="chip bg-white/10">{nItems} objeto{nItems === 1 ? '' : 's'}</span>
              <span className="chip bg-red-500/80">{kos === 1 ? '1 baja' : `${kos} bajas`} para ganar</span>
            </div>
          </div>
          <Roster chars={chars} />
          <div className="flex flex-col items-center gap-2">
            <button type="button" data-hit="level-play" disabled={!unlocked} onClick={() => onPlay(sel)}
              className="px-9 py-3.5 rounded-xl bg-neon text-black font-display font-bold text-xl hover:scale-[1.04] active:scale-95 transition-transform disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:scale-100">
              {cleared ? 'Repetir' : 'Combatir'}</button>
            {!unlocked && <p className="text-xs text-amber-300 text-center max-w-[160px] leading-snug">Supera antes el nivel {progress + 1}.</p>}
            {cleared && <p className="text-xs text-emerald-300">✓ Superado</p>}
          </div>
        </motion.section>
      </div>
    </PreviewProvider>)
}
