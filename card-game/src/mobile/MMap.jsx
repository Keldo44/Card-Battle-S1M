import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import MCard from './ui/MCard.jsx'
import CardSheet from './ui/CardSheet.jsx'
import { MBtn } from './ui/Sheet.jsx'
import { LEVELS, AI_TIERS, KOS } from '../data/survival.js'
import { CATALOG, PREVIEW_CARDS } from '../data/deck.js'
import { buildPaths } from '../ui/mapPaths.js'

const N = LEVELS.length, STEP = 104, TOP = 56
/** Camino VERTICAL en zig-zag: x en %, y en px (una fila por nivel). Solo sitúa los nodos; las líneas salen de buildPaths midiendo los nodos reales. */
const POS = Array.from({ length: N }, (_, i) => ({ x: 50 + 27 * Math.sin(i * 1.15 + 0.3) * (i === N - 1 ? 0 : 1), y: TOP + i * STEP }))
const have = (ids) => ids.map((id) => CATALOG.get(id)).filter(Boolean)

/**
 * Mapa de Campaña móvil: camino vertical desplazable + ficha del nivel fija abajo (botón «Combatir» siempre a mano).
 * Tocar un nivel lo selecciona; tocar el seleccionado (2.º toque) abre el combate. Las cartas del enemigo se tocan para verlas en grande.
 */
export default function MMap({ levels = LEVELS, progress, deckLabel, onPlay, onBack, onReset }) {
  const [sel, setSel] = useState(Math.min(progress, N - 1)), [sure, setSure] = useState(false), [info, setInfo] = useState(null)
  const lv = levels[sel], unlocked = sel <= progress, cleared = sel < progress
  const chars = useMemo(() => have([...lv.team, ...lv.deck]).filter((c) => c.kind === 'creature'), [lv])
  const kos = Math.min(KOS, chars.length)
  const areaRef = useRef(null), scroller = useRef(null), nodeRefs = useRef([])
  const [geo, setGeo] = useState({ w: 0, h: 0, paths: [] })
  const measure = useCallback(() => {
    const area = areaRef.current; if (!area) return
    const nodes = nodeRefs.current.map((el) => (el ? { x: el.anchor.offsetLeft, y: el.anchor.offsetTop, r: el.btn.offsetWidth / 2 } : null))
    setGeo({ w: area.clientWidth, h: area.clientHeight, paths: nodes.every(Boolean) ? buildPaths(nodes) : [] })
  }, [])
  useLayoutEffect(() => { measure() }, [measure])
  useEffect(() => { const ro = typeof ResizeObserver !== 'undefined' && areaRef.current ? new ResizeObserver(measure) : null; ro?.observe(areaRef.current); window.addEventListener('resize', measure); return () => { ro?.disconnect(); window.removeEventListener('resize', measure) } }, [measure])
  useEffect(() => { const s = scroller.current; if (s) s.scrollTo({ top: Math.max(0, POS[Math.min(progress, N - 1)].y - s.clientHeight / 2), behavior: 'auto' }) }, []) // eslint-disable-line  centra el nivel actual

  return (
    <div className="m-screen">
      <div className="m-floor opacity-30" aria-hidden />
      <header className="relative z-10 shrink-0 px-3 pt-2 pb-2 flex items-center gap-2.5">
        <button type="button" onClick={onBack} data-hit="map-back" className="m-press h-11 px-3.5 rounded-xl bg-white/10 font-semibold text-sm">← Menú</button>
        <div className="min-w-0 flex-1"><h1 className="font-display text-[22px] leading-none font-bold tracking-[.14em]">CAM<span className="text-neon">PAÑA</span></h1><p className="text-[11px] text-neutral-400 mt-1">Superados <b className="text-neutral-100">{progress}</b>/{N} · mazo <b className="text-neutral-200">{deckLabel}</b></p></div>
        {progress > 0 && (sure ? <div className="flex gap-1.5"><button type="button" onClick={() => { onReset(); setSel(0); setSure(false) }} className="m-press h-10 px-3 rounded-lg bg-red-600 text-sm font-semibold">Borrar</button><button type="button" onClick={() => setSure(false)} className="m-press h-10 px-3 rounded-lg bg-white/10 text-sm font-semibold">No</button></div>
          : <button type="button" onClick={() => setSure(true)} className="m-press h-10 px-2.5 rounded-lg text-[12px] text-neutral-300 leading-tight text-right">Reiniciar<br />progreso</button>)}
      </header>

      <div ref={scroller} className="m-scroll relative z-10 flex-1 min-h-0">
        <section ref={areaRef} className="relative mx-auto w-full" style={{ height: TOP * 2 + (N - 1) * STEP + 20 }} aria-label="Mapa de niveles">
          {geo.w > 0 && <svg className="absolute inset-0 pointer-events-none" width={geo.w} height={geo.h} viewBox={`0 0 ${geo.w} ${geo.h}`} aria-hidden data-testid="map-lines">
            {geo.paths.map((p) => { const done = p.from < progress
              return <motion.path key={p.from} d={p.d} data-from={p.from} data-to={p.to} fill="none" strokeLinecap="round" stroke={done ? '#7ff5ff' : 'rgba(255,255,255,.25)'} strokeWidth={done ? 4 : 3} strokeDasharray={done ? undefined : '3 10'}
                initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ delay: 0.1 + p.from * 0.05, duration: 0.35 }} /> })}
          </svg>}
          {levels.map((l, i) => {
            const isCleared = i < progress, isCurrent = i === progress, isLocked = i > progress, boss = i === N - 1, on = i === sel, size = boss ? 78 : 62
            return (
              <div key={i} ref={(el) => { nodeRefs.current[i] = el ? { anchor: el, btn: el.firstChild.firstChild } : null }} className="absolute w-0 h-0" style={{ left: `${POS[i].x}%`, top: POS[i].y }}>
                <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2" style={{ width: size, height: size }}>
                  <motion.button type="button" data-hit="level-node" onClick={() => (on && !isLocked ? onPlay(i) : setSel(i))} aria-label={`Nivel ${i + 1}: ${l.name}${isLocked ? ' (bloqueado)' : isCleared ? ' (superado)' : ''}`} aria-pressed={on}
                    initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: on ? 1.12 : 1 }} whileTap={{ scale: 0.92 }} transition={{ delay: i * 0.04, type: 'spring', stiffness: 300, damping: 20 }}
                    className={`relative w-full h-full grid place-items-center rounded-full font-display font-bold border-[3px] ${boss ? 'text-3xl' : 'text-2xl'} ${isCleared ? 'bg-emerald-500/90 border-emerald-200 text-black' : isCurrent ? 'bg-neon border-white text-black' : 'bg-[#15162b] border-white/30 text-white/60'} ${on ? 'ring-4 ring-white/70' : ''}`}
                    style={{ boxShadow: isCurrent ? '0 0 24px #7ff5ffaa' : '0 6px 14px rgba(0,0,0,.6)' }}>
                    {isCurrent && <span className="pulse-ring absolute inset-0 rounded-full border-2 border-neon" aria-hidden />}
                    {isLocked ? '🔒' : isCleared ? '✓' : boss ? '👑' : i + 1}
                  </motion.button>
                </div>
                {/* nombre a un lado (hacia donde hay sitio) para no pisar la línea que baja al siguiente nivel */}
                <span className={`absolute top-0 -translate-y-1/2 text-[12px] font-semibold leading-tight max-w-[34vw] ${POS[i].x > 50 ? 'right-full mr-[44px] text-right' : 'left-full ml-[44px]'} ${on ? 'text-white' : 'text-neutral-400'}`} style={{ marginLeft: POS[i].x > 50 ? undefined : size / 2 + 8, marginRight: POS[i].x > 50 ? size / 2 + 8 : undefined }}>{l.name}</span>
              </div>)
          })}
        </section>
      </div>

      <motion.section key={sel} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} aria-label="Ficha del nivel" className="relative z-10 shrink-0 mx-2 mb-2 rounded-2xl border border-white/15 bg-[#0d0e1c]/97 p-3">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-[10px] tracking-[.18em] text-neutral-400">NIVEL {sel + 1} DE {N} · IA {AI_TIERS[lv.ai]}</p>
            <h2 className="font-display text-xl font-bold leading-tight">{lv.name}</h2>
            <p className="text-[12px] text-neutral-300 leading-snug mt-0.5">{lv.blurb}</p>
          </div>
        </div>
        <div className="flex gap-1.5 mt-2 flex-wrap text-[11px] font-semibold"><span className="chip bg-white/10">{chars.length} personaje{chars.length === 1 ? '' : 's'}</span><span className="chip bg-white/10">{lv.items.length} objeto{lv.items.length === 1 ? '' : 's'}</span><span className="chip bg-red-500/80">{kos === 1 ? '1 baja' : `${kos} bajas`} para ganar</span></div>
        <div className="m-hscroll flex items-end gap-2.5 pt-3 pb-1" aria-label="Personajes del enemigo">
          {chars.map((c, i) => (
            <button key={c.id} type="button" onClick={() => setInfo(PREVIEW_CARDS.get(c.id))} aria-label={`Ver ${c.name}`} className="m-press relative shrink-0" style={{ width: 54 }}>
              <MCard card={c} />{i === 0 && <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 rounded-full bg-neon text-black text-[8px] font-bold font-display whitespace-nowrap">1.ª</span>}</button>))}
          <div className="ml-auto sticky right-0 pl-2 shrink-0 self-center">
            <MBtn data-hit="level-play" disabled={!unlocked} onClick={() => onPlay(sel)} className="px-6 text-lg">{cleared ? 'Repetir' : 'Combatir'}</MBtn>
          </div>
        </div>
        {!unlocked && <p className="text-xs text-amber-300 leading-snug mt-1">Supera antes el nivel {progress + 1}.</p>}
        {cleared && <p className="text-xs text-emerald-300 mt-1">✓ Superado</p>}
      </motion.section>
      <CardSheet card={info} onClose={() => setInfo(null)} />
    </div>)
}
