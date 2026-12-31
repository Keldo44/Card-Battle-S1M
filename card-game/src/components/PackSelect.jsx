import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { motion, animate, useMotionValue, useTransform, useReducedMotion } from 'framer-motion'

// ─────────────────────────────────────────────────────────────────────────────
// ELECCIÓN DEL SOBRE (fase previa a la apertura). Los sobres son IDÉNTICOS: elegir uno es solo un gesto, no cambia lo que contiene.
//   · PC  («3d»): carrusel circular pseudo-3D. Los sobres están en un anillo que gira: ARRASTRA (ratón o dedo) para girarlo, suelta y se
//                 encaja el más cercano; clic en el de delante (o «Abrir este sobre» / Enter) lo abre; clic en uno de los lados lo trae al frente.
//                 Solo se anima transform + opacity (compositor). Teclado: ← → giran, Enter/Espacio abre.
//   · Móvil («2d»): el 3D sale caro y se maneja mal con el pulgar, así que es una PILA de sobres tipo baraja: desliza el de arriba a un lado
//                 para pasar al siguiente (vuelve al fondo de la pila), TOCA o LÁNZALO hacia arriba para abrirlo. Gira ligeramente al arrastrarlo,
//                 flota, brilla y vibra (si el dispositivo lo permite).
// La variante la pasa quien lo usa (`variant`: '3d' | '2d'): ProfileBar (PC) → 3d, MProfile (móvil) → 2d. Por defecto '3d'. (Este componente es compartido y no puede importar de src/mobile.)
// Contrato: onPick(índice) se llama UNA vez, cuando termina la pequeña animación de apertura.
// ─────────────────────────────────────────────────────────────────────────────
const mod = (a, n) => ((a % n) + n) % n
const buzz = (p) => { try { navigator.vibrate?.(p) } catch { /* sin vibración */ } }
export const PACK_RATIO = 0.66 // ancho / alto del sobre

/** Envoltorio de sobre (solo CSS: no hay imágenes que cargar). */
export function PackArt({ icon = '🎴', shine = true }) {
  return (
    <div className="relative w-full select-none overflow-hidden" style={{ aspectRatio: String(PACK_RATIO), borderRadius: '7% / 5%', background: 'linear-gradient(155deg,#7c3aed 0%,#4c1d95 38%,#1e1b4b 72%,#0b0c1a 100%)', boxShadow: 'inset 0 0 0 2px rgba(167,139,250,.55), 0 16px 30px -10px rgba(0,0,0,.85), 0 0 26px -6px rgba(139,92,246,.7)' }}>
      {['top', 'bottom'].map((pos) => <div key={pos} aria-hidden className="absolute inset-x-0" style={{ [pos]: 0, height: '6.5%', background: 'repeating-linear-gradient(90deg,#c4b5fd 0 3px,#6d28d9 3px 6px)', opacity: 0.9 }} />)}
      <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 45%, rgba(253,224,71,.28), transparent 55%)' }} />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-[6%]">
        <span className="grid place-items-center rounded-full leading-none" style={{ width: '46%', aspectRatio: '1', fontSize: 'clamp(30px, 7vw, 58px)', background: 'radial-gradient(circle at 35% 30%, #fde68a, #b45309)', boxShadow: '0 0 0 3px rgba(255,255,255,.55), 0 6px 14px rgba(0,0,0,.5)' }} aria-hidden>{icon}</span>
        <span className="font-display font-black tracking-[.3em] text-[clamp(10px,1.6vw,15px)] text-amber-100" style={{ textShadow: '0 2px 6px #000' }}>SOBRE</span>
      </div>
      {shine && <div aria-hidden className="absolute inset-y-0 w-1/3 pack-shine" />}
    </div>)
}

/** Chispas que salen del sobre al abrirlo (decorativo). */
function Burst() {
  const sparks = useMemo(() => Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.2, d = 90 + (i % 3) * 38; return { i, x: Math.cos(a) * d, y: Math.sin(a) * d, s: 6 + (i % 4) * 3 } }), [])
  return (
    <div aria-hidden className="absolute left-1/2 top-1/2 pointer-events-none">
      {sparks.map((p) => <motion.span key={p.i} className="absolute block star4" style={{ width: p.s * 2, height: p.s * 2, marginLeft: -p.s, marginTop: -p.s, background: 'linear-gradient(135deg,#fff,#fde047)' }} initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }} animate={{ x: p.x, y: p.y, opacity: 0, scale: 1.2 }} transition={{ duration: 0.6, ease: 'easeOut' }} />)}
    </div>)
}

const OpenButton = ({ onClick, disabled }) => (
  <motion.button type="button" onClick={onClick} disabled={disabled} data-hit="pack-select-open" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
    className="min-h-[56px] px-10 rounded-2xl bg-amber-300 text-black font-display font-black text-xl tracking-wide shadow-[0_0_28px_#fbbf2466,0_6px_0_#a16207] disabled:opacity-60">Abrir este sobre</motion.button>)

// ═════════════════════════════ PC · carrusel circular pseudo-3D ═════════════════════════════
const ringSize = () => { const w = typeof window === 'undefined' ? 1024 : window.innerWidth, h = typeof window === 'undefined' ? 768 : window.innerHeight; return Math.round(Math.max(110, Math.min(200, w * 0.2, (h - 340) * PACK_RATIO))) }

function Pack3D({ k, step, R, W, rot, icon, label, opening, onTap }) {
  const transform = useTransform(rot, (r) => { const a = k * step + r; return `rotateY(${a}deg) translateZ(${R}px) rotateY(${-a * 0.55}deg)` }) // el sobre «mira» algo hacia la cámara aunque esté en el lateral
  const opacity = useTransform(rot, (r) => 0.35 + 0.65 * ((Math.cos(((k * step + r) * Math.PI) / 180) + 1) / 2) ** 1.5) // los de atrás se apagan
  const H = W / PACK_RATIO
  return (
    <motion.div className="absolute" style={{ left: '50%', top: '50%', width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2, transform, opacity }}>
      <button type="button" aria-label={label} data-hit="pack-select-option" onClick={() => onTap(k)} className="block w-full h-full rounded-[7%/5%] focus-visible:outline-offset-4">
        <motion.div className="w-full" animate={opening ? { scale: [1, 1.08, 1.55], opacity: [1, 1, 0], rotate: [0, -3, 3] } : { scale: 1, opacity: 1, rotate: 0 }} transition={{ duration: 0.55, times: [0, 0.35, 1] }}>
          <PackArt icon={icon} />
        </motion.div>
      </button>
      {opening && <Burst />}
    </motion.div>)
}

function Carousel3D({ n, icon, onPick }) {
  const calm = useReducedMotion()
  const [W, setW] = useState(ringSize), step = 360 / n
  useEffect(() => { const on = () => setW(ringSize()); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  const R = Math.round(Math.max(W * 1.1, (W * 0.62) / Math.tan(Math.PI / n)))   // radio del anillo: separa los sobres sin que se solapen
  const H = Math.round(W / PACK_RATIO)
  const rot = useMotionValue(0), [front, setFront] = useState(0), [opening, setOpening] = useState(null), [hint, setHint] = useState(true)
  const ctl = useRef(null), st = useRef(null), moved = useRef(false), frontRef = useRef(0), picked = useRef(false)
  useEffect(() => rot.on('change', (v) => { const f = mod(Math.round(-v / step), n); if (f !== frontRef.current) { frontRef.current = f; setFront(f); buzz(5) } }), [rot, step, n])
  useEffect(() => () => ctl.current?.stop(), [])

  const snap = useCallback((target) => { ctl.current?.stop(); if (calm) rot.set(target); else ctl.current = animate(rot, target, { type: 'spring', stiffness: 140, damping: 20, mass: 0.9 }) }, [rot, calm])
  const open = useCallback(() => {
    if (picked.current) return; picked.current = true
    const k = frontRef.current; setOpening(k); buzz([12, 30, 20]); setTimeout(() => onPick(k), calm ? 0 : 560)
  }, [onPick, calm])
  const tap = (k) => { if (moved.current) return; if (k === frontRef.current) return open(); const base = -k * step; snap(base + 360 * Math.round((rot.get() - base) / 360)) } // el lado más corto hasta ese sobre
  const go = (dir) => snap(Math.round(rot.get() / step) * step - dir * step)

  const DEG = step / (W * 1.1) // grados por píxel: arrastrar «un sobre de ancho» gira un paso
  const down = (e) => { if (e.button > 0 || opening !== null) return; ctl.current?.stop(); moved.current = false; st.current = { x: e.clientX, r0: rot.get(), lx: e.clientX, lt: performance.now(), v: 0, id: e.pointerId } }
  const move = (e) => {
    const s = st.current; if (!s) return; const dx = e.clientX - s.x
    if (!moved.current && Math.abs(dx) > 6) { moved.current = true; setHint(false); try { e.currentTarget.setPointerCapture(s.id) } catch { /* jsdom */ } } // se captura el puntero SOLO al arrastrar (un clic normal llega al sobre)
    if (!moved.current) return
    rot.set(s.r0 + dx * DEG); const t = performance.now(); s.v = 0.8 * s.v + 0.2 * (((e.clientX - s.lx) * DEG) / Math.max(1, t - s.lt)); s.lx = e.clientX; s.lt = t
  }
  const up = () => { const s = st.current; st.current = null; if (!s || !moved.current) return; snap(Math.round((rot.get() + Math.max(-step * 1.5, Math.min(step * 1.5, s.v * 220))) / step) * step); setTimeout(() => { moved.current = false }, 0) } // la inercia decide hasta dónde pasa
  const key = (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) } else if (e.key === 'ArrowRight') { e.preventDefault(); go(1) } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }

  return (
    <>
      <div className="relative w-full flex items-center justify-center gap-2 sm:gap-6" style={{ maxWidth: 'min(900px, 100%)' }}>
        <button type="button" onClick={() => go(-1)} aria-label="Sobre anterior" data-hit="pack-select-prev" className="shrink-0 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 text-2xl font-black grid place-items-center">‹</button>
        <div className="relative flex-1 min-w-0 cursor-grab active:cursor-grabbing select-none outline-none" tabIndex={0} role="group" aria-label="Carrusel de sobres: arrastra para girar" onKeyDown={key}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ height: H + 40, perspective: 1100, touchAction: 'pan-y' }} data-testid="pack-carousel" data-front={front}>
          <div aria-hidden className="absolute left-1/2 -translate-x-1/2 rounded-full pointer-events-none" style={{ bottom: 6, width: W * 1.5, height: 26, background: 'radial-gradient(ellipse, rgba(0,0,0,.65), transparent 70%)' }} />
          <div className="absolute inset-0" style={{ transformStyle: 'preserve-3d', transform: `translateZ(${-R}px)` }}>
            {Array.from({ length: n }, (_, k) => <Pack3D key={k} k={k} step={step} R={R} W={W} rot={rot} icon={icon} label={`Sobre ${k + 1}`} opening={opening === k} onTap={tap} />)}
          </div>
        </div>
        <button type="button" onClick={() => go(1)} aria-label="Sobre siguiente" data-hit="pack-select-next" className="shrink-0 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 text-2xl font-black grid place-items-center">›</button>
      </div>
      <p className="text-neutral-300 text-sm h-5 text-center" aria-live="polite">{hint ? '↔ Arrastra para girar los sobres' : `Sobre ${front + 1} de ${n}`}</p>
      <OpenButton onClick={open} disabled={opening !== null} />
    </>)
}

// ═════════════════════════════ MÓVIL · pila de sobres 2D ═════════════════════════════
const Pack2D = forwardRef(function Pack2D({ k, depth, icon, calm, label, onCycle, onOpen }, ref) {
  const x = useMotionValue(0), y = useMotionValue(0), s = useMotionValue(1), o = useMotionValue(1)
  const rotate = useTransform(x, [-220, 0, 220], [-16, 0, 16])
  const busy = useRef(false), [burst, setBurst] = useState(false)
  const back = (v) => animate(v, 0, calm ? { duration: 0.01 } : { type: 'spring', stiffness: 380, damping: 26 })
  const fling = async (dir) => {
    if (busy.current) return; busy.current = true; buzz(8)
    await animate(x, dir * (window.innerWidth * 0.9), { duration: calm ? 0.01 : 0.26, ease: 'easeIn' })
    onCycle(); x.set(0); y.set(0); busy.current = false              // el sobre vuelve al fondo de la pila (el padre reordena)
  }
  const open = async () => {
    if (busy.current) return; busy.current = true; buzz([12, 30, 20]); setBurst(true)
    await Promise.all([animate(y, -window.innerHeight * 0.18, { duration: calm ? 0.01 : 0.4, ease: [0.3, 0, 0.2, 1] }), animate(s, 1.35, { duration: calm ? 0.01 : 0.4 }), animate(o, 0, { duration: calm ? 0.01 : 0.4, delay: calm ? 0 : 0.12 })])
    onOpen(k)
  }
  useImperativeHandle(ref, () => ({ open, fling }))
  const top = depth === 0
  const onDragEnd = (_, { offset, velocity }) => {
    if (busy.current) return
    if (offset.y < -100 || (velocity.y < -650 && Math.abs(velocity.y) > Math.abs(velocity.x))) return open()       // lanzarlo hacia arriba = abrir
    if (Math.abs(offset.x) > 90 || Math.abs(velocity.x) > 500) return fling(Math.sign(offset.x || velocity.x))     // deslizar = siguiente
    back(x); back(y)
  }
  return (
    <motion.div className="absolute inset-0" style={{ zIndex: 10 - depth, pointerEvents: top ? 'auto' : 'none' }} initial={false}
      animate={{ scale: 1 - depth * 0.07, y: depth * 16, rotate: top ? 0 : (k % 2 ? 4 : -4) * depth, opacity: depth > 2 ? 0 : 1 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
      <motion.div className="w-full h-full" drag={top} dragElastic={0.6} dragMomentum={false} dragSnapToOrigin={false} onDragEnd={onDragEnd} onTap={top ? open : undefined}
        style={{ x, y, rotate, scale: s, opacity: o, touchAction: 'none' }} role={top ? 'button' : undefined} tabIndex={top ? 0 : -1} aria-label={top ? label : undefined} aria-hidden={top ? undefined : true}
        data-hit={top ? 'pack-select-option' : undefined} onKeyDown={top ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); fling(e.key === 'ArrowRight' ? 1 : -1) } } : undefined}>
        <div className={top && !calm ? 'bob w-full' : 'w-full'}><PackArt icon={icon} shine={top} /></div>
        {burst && <Burst />}
      </motion.div>
    </motion.div>)
})

function Swipe2D({ n, icon, onPick }) {
  const calm = useReducedMotion(), topRef = useRef(null), picked = useRef(false)
  const [order, setOrder] = useState(() => Array.from({ length: n }, (_, i) => i)), [hint, setHint] = useState(true)
  const cycle = () => { setHint(false); setOrder((o) => [...o.slice(1), o[0]]) }
  const pick = (k) => { if (picked.current) return; picked.current = true; onPick(k) }
  const W = 'min(62vw, calc((100dvh - 350px) * 0.66), 280px)'
  return (
    <>
      <div className="relative" style={{ width: W, aspectRatio: String(PACK_RATIO) }} data-testid="pack-stack">
        {[...order].reverse().map((k) => { const depth = order.indexOf(k); return <Pack2D key={k} ref={depth === 0 ? topRef : null} k={k} depth={depth} icon={icon} calm={calm} label={`Sobre ${k + 1}`} onCycle={cycle} onOpen={pick} /> })}
      </div>
      <div className="flex gap-1.5 h-2" aria-hidden>{order.slice().sort((a, b) => a - b).map((k) => <span key={k} className={`h-2 rounded-full transition-all ${k === order[0] ? 'w-6 bg-amber-300' : 'w-2 bg-white/25'}`} />)}</div>
      <p className={`text-neutral-300 text-sm text-center h-10 ${hint && !calm ? 'pack-hint' : ''}`} aria-live="polite">{hint ? '← Desliza para cambiar · Toca o lanza ↑ para abrir' : `Sobre ${order[0] + 1} de ${n}`}</p>
      <OpenButton onClick={() => topRef.current?.open()} />
    </>)
}

/** Selector de sobre. `variant`: '3d' (PC, por defecto) | '2d' (móvil). */
export default function PackSelect({ n = 3, title, icon = '🎴', variant = '3d', onPick }) {
  const v = variant
  return (
    <div className="flex flex-col items-center gap-4 sm:gap-5 px-4 w-full" data-testid="pack-select" data-variant={v}>
      <p className="font-display text-lg sm:text-2xl font-bold tracking-wide text-center">Elige tu sobre</p>
      {v === '3d' ? <Carousel3D n={n} icon={icon} onPick={onPick} /> : <Swipe2D n={n} icon={icon} onPick={onPick} />}
      <p className="text-neutral-400 text-sm text-center">{title}</p>
    </div>)
}
