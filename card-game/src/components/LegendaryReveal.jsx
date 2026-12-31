import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useMotionValue, useSpring, useTransform, useReducedMotion } from 'framer-motion'
import Card from './Card.jsx'

// ─────────────────────────────────────────────────────────────────────────────
// EVENTO «LEGENDARIA» — luz divina. Secuencia (segundos):
//   0.0 – 1.1  oscuridad; un hilo de luz late en el centro y se alarga (la pantalla vibra poco a poco)
//   1.1 – 2.0  el hilo estalla: destello blanco-dorado, ondas de choque, rayos divinos y haces de luz cayendo desde arriba
//   1.2 – 2.7  la carta SE MATERIALIZA dentro de la luz (silueta blanca → ilustración), con halo y destello de lente
//   1.9 – 3.2  rótulo ¡LEGENDARIA!, estrellas, nombre y subtítulo
//   MIN_MS     ya se puede tocar para continuar (así un doble toque no se la salta sin verla)
//
// RENDIMIENTO (v23: la versión anterior «petardeaba» y se cortaba). Reglas que sigue esta animación:
//   · SOLO se anima transform y opacity (compositor, sin repintar ni recalcular layout). Nada de box-shadow / filter / letter-spacing / mask / mix-blend-mode animados.
//   · Los bucles infinitos son CSS (no JavaScript por fotograma); framer-motion solo hace las entradas de una vez.
//   · Capas pequeñas: los rayos son UNA capa de ~100vmax (antes dos de 150vmax con máscara) y el difuminado de los bordes lo hace un degradado ESTÁTICO encima.
//   · Pocas partículas (LEGEND.SPARKS / MOTES / BEAMS) y sin sombras por partícula.
//   · La imagen de la carta se precarga y decodifica al abrir el sobre (PackReveal), así que no aparece a mitad de la animación.
// Respeta «reducir movimiento». Tiempos ajustables en LEGEND (s / ms).
// ─────────────────────────────────────────────────────────────────────────────
export const LEGEND = { BURST_AT: 1.1, CARD_AT: 1.25, MIN_MS: 2800, SPARKS: 12, MOTES: 14, BEAMS: 3 }
const STAGE_W = 'min(62vw, calc((100dvh - 270px) * 0.7155), 320px)'
const RADIUS = '8% / 5.8%'
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) } // «azar» estable (sin saltos entre renders)
const GOLD_TEXT = 'linear-gradient(100deg,#b45309 0%,#fde68a 25%,#fff 42%,#fde047 58%,#f59e0b 80%,#b45309 100%)'
const CENTER = { left: '50%', top: '46%' }

export default function LegendaryReveal({ face, title, badge, onDone }) {
  const calm = useReducedMotion()
  const d = (s) => (calm ? Math.min(s, 0.25) : s) // con «reducir movimiento» todo ocurre casi de golpe
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setReady(true), calm ? 600 : LEGEND.MIN_MS); return () => clearTimeout(t) }, [calm])
  const go = () => { if (ready) onDone() }
  const goRef = useRef(go); goRef.current = go
  useEffect(() => { const on = (e) => { if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); goRef.current() } }; window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true) }, [])

  // inclinación 3D de la carta siguiendo el puntero (solo transform; en táctil queda quieta y solo flota)
  const px = useMotionValue(0.5), py = useMotionValue(0.5)
  const sx = useSpring(px, { stiffness: 90, damping: 16 }), sy = useSpring(py, { stiffness: 90, damping: 16 })
  const rotY = useTransform(sx, [0, 1], [-12, 12]), rotX = useTransform(sy, [0, 1], [9, -9])
  const onMove = (e) => { if (calm) return; px.set(e.clientX / window.innerWidth); py.set(e.clientY / window.innerHeight) }

  const sparks = useMemo(() => Array.from({ length: LEGEND.SPARKS }, (_, i) => { const a = rnd(i, 1) * Math.PI * 2, r = 16 + rnd(i, 2) * 34; return { i, x: 50 + Math.cos(a) * r * 0.9, y: 46 + Math.sin(a) * r * 0.75, s: 10 + rnd(i, 3) * 16, t: 1.7 + rnd(i, 4) * 1.8, dl: 1.5 + rnd(i, 5) * 3.2 } }), [])
  const motes = useMemo(() => Array.from({ length: LEGEND.MOTES }, (_, i) => ({ i, x: rnd(i, 6) * 100, s: 3 + rnd(i, 7) * 4, t: 5.5 + rnd(i, 8) * 6, dl: -rnd(i, 9) * 8, dx: `${(rnd(i, 10) - 0.5) * 90}px`, o: 0.45 + rnd(i, 11) * 0.5 })), [])
  const beams = useMemo(() => Array.from({ length: LEGEND.BEAMS }, (_, i) => { const c = (i - (LEGEND.BEAMS - 1) / 2); return { i, left: 50 + c * 20 - 9, w: 17 + rnd(i, 12) * 8, r0: c * 5 - 3, r1: c * 5 + 3, sw: 6 + rnd(i, 13) * 4, sd: -rnd(i, 14) * 5 } }), [])

  return (
    <motion.div className="fixed inset-0 overflow-hidden cursor-pointer select-none" style={{ zIndex: 5, background: '#05030a', contain: 'layout paint' }} onClick={go} onPointerMove={onMove} role="alertdialog" aria-label="¡Carta legendaria!" data-testid="legendary" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
      <div className={`absolute inset-0 grid place-items-center ${calm ? '' : 'leg-shake'}`}>

        {/* resplandor de fondo: aparece con el estallido */}
        <motion.div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 46%, #6b4408 0%, #2e1c03 36%, #05030a 76%)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(LEGEND.BURST_AT), duration: d(1.6) }} />

        {/* ── ANTES: latido y hilo de luz (un solo degradado, sin sombras) ── */}
        {!calm && <>
          <motion.div aria-hidden className="absolute rounded-full will-change-transform" style={{ ...CENTER, width: '46vmin', height: '46vmin', marginLeft: '-23vmin', marginTop: '-23vmin', background: 'radial-gradient(circle, rgba(253,224,71,.65), rgba(245,158,11,.18) 45%, transparent 70%)' }}
            initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: [0.2, 0.45, 0.3, 0.62, 0.4, 1.5], opacity: [0, 0.7, 0.4, 0.9, 0.6, 0] }} transition={{ duration: LEGEND.BURST_AT + 0.1, times: [0, 0.2, 0.4, 0.6, 0.8, 1], ease: 'easeInOut' }} />
          <motion.div aria-hidden className="absolute will-change-transform" style={{ ...CENTER, width: 4, height: '74vh', marginLeft: -2, marginTop: '-37vh', background: 'linear-gradient(180deg, transparent, #fff 18%, #fff 82%, transparent)', transformOrigin: '50% 50%' }}
            initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: [0, 1, 1], opacity: [0, 1, 1, 0] }} transition={{ duration: LEGEND.BURST_AT + 0.15, times: [0, 0.72, 1], ease: 'easeIn' }} />
        </>}

        {/* ── ESTALLIDO: dos ondas de choque (solo borde: transform + opacity) ── */}
        {!calm && [0, 1].map((k) => <motion.div key={k} aria-hidden className="absolute rounded-full will-change-transform" style={{ ...CENTER, width: '22vmin', height: '22vmin', marginLeft: '-11vmin', marginTop: '-11vmin', border: `${3 - k}px solid rgba(253,230,138,.9)` }}
          initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 7], opacity: [0.95, 0] }} transition={{ delay: LEGEND.BURST_AT + k * 0.25, duration: 1.6, ease: 'easeOut' }} />)}

        {/* rayos divinos: UNA capa que gira (CSS) con un degradado estático encima que los difumina hacia los bordes */}
        <motion.div aria-hidden className="absolute inset-0 pointer-events-none" initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: d(LEGEND.BURST_AT), duration: d(1.6), ease: 'easeOut' }}>
          <div className={calm ? 'leg-rays' : 'leg-rays leg-rays-spin'} />
          <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 46%, transparent 0%, transparent 18%, rgba(5,3,10,.55) 40%, #05030a 66%)' }} />
        </motion.div>

        {/* haces de luz cayendo desde arriba (opacity + rotación CSS) */}
        <div aria-hidden className="absolute inset-0 pointer-events-none">
          {beams.map((b) => <motion.div key={b.i} className={calm ? 'leg-beam' : 'leg-beam leg-beam-sway'} style={{ left: `${b.left}%`, width: `${b.w}%`, '--r0': `${b.r0}deg`, '--r1': `${b.r1}deg`, '--sw': `${b.sw}s`, '--sd': `${b.sd}s` }} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.7] }} transition={{ delay: d(LEGEND.BURST_AT + 0.15 + b.i * 0.12), duration: d(1.5) }} />)}
        </div>

        {/* columna de luz detrás de la carta */}
        <motion.div aria-hidden className="absolute top-0 bottom-0 pointer-events-none will-change-transform" style={{ left: '50%', width: 'min(60vw, 380px)', marginLeft: 'max(-30vw, -190px)', background: 'linear-gradient(90deg, transparent, rgba(255,247,194,.30) 50%, transparent)', transformOrigin: '50% 0' }} initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} transition={{ delay: d(LEGEND.BURST_AT), duration: d(1.2), ease: 'easeOut' }} />

        {/* motas / brasas doradas que suben (CSS) y estrellas que titilan (CSS) */}
        {!calm && <motion.div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: LEGEND.BURST_AT, duration: 1.2 }}>
          {motes.map((m) => <span key={m.i} className="dust" style={{ left: `${m.x}%`, width: m.s, height: m.s, background: '#fde047', animationDuration: `${m.t}s`, animationDelay: `${m.dl}s`, '--dx': m.dx, '--o': m.o }} />)}
        </motion.div>}
        <div aria-hidden className="absolute inset-0 pointer-events-none">
          {sparks.map((s) => <span key={s.i} className="absolute star4 twinkle" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, marginLeft: -s.s / 2, marginTop: -s.s / 2, background: 'linear-gradient(135deg,#fff,#fde047)', opacity: 0, '--t': `${s.t}s`, '--d': `${d(LEGEND.CARD_AT) + s.dl * (calm ? 0.1 : 1)}s` }} />)}
        </div>

        {/* ── CONTENIDO ── */}
        <div className="relative z-10 flex flex-col items-center gap-[clamp(8px,1.8vh,18px)] px-4 text-center">
          <div className="relative">
            <div aria-hidden className="absolute pointer-events-none" style={{ inset: '-30% -20%', background: 'radial-gradient(ellipse, rgba(250,204,21,.38), transparent 68%)' }} />
            <motion.p className="relative font-display font-black text-[clamp(26px,7vw,52px)] text-transparent bg-clip-text tracking-[.26em] pl-[.26em] will-change-transform" style={{ backgroundImage: GOLD_TEXT }} initial={{ opacity: 0, scale: 0.5, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ delay: d(1.9), duration: d(0.9), ease: 'easeOut' }}>¡LEGENDARIA!</motion.p>
          </div>

          <div className={calm ? '' : 'bob'}>
            <motion.div style={{ width: STAGE_W, perspective: 900 }} className="relative will-change-transform" initial={{ opacity: 0, scale: 0.4, y: 46 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ delay: d(LEGEND.CARD_AT), duration: d(1.4), ease: [0.16, 1, 0.3, 1] }}>
              <motion.div style={{ rotateX: rotX, rotateY: rotY, transformPerspective: 900, borderRadius: RADIUS }} className="relative">
                {/* halo que respira (CSS: solo transform + opacity) */}
                <div aria-hidden className={`absolute pointer-events-none ${calm ? '' : 'halo-breathe'}`} style={{ inset: '-14%', borderRadius: '50%', background: 'radial-gradient(circle, rgba(253,224,71,.55), rgba(245,158,11,.2) 50%, transparent 72%)' }} />
                {/* brillo de la carta: sombra ESTÁTICA; lo que pulsa es la opacidad de una capa con la sombra grande */}
                <div className="relative" style={{ borderRadius: RADIUS, boxShadow: '0 0 34px 8px rgba(250,204,21,.5)' }}>
                  <div aria-hidden className={`absolute inset-0 pointer-events-none ${calm ? '' : 'leg-pulse'}`} style={{ borderRadius: RADIUS, boxShadow: '0 0 76px 18px rgba(253,224,71,.75)' }} />
                  <Card card={face} glow={false} />
                  {/* silueta de luz: la carta se «enciende» desde blanco puro */}
                  <motion.div aria-hidden className="absolute inset-0 pointer-events-none" style={{ borderRadius: RADIUS, background: 'radial-gradient(circle at 50% 40%, #fffbe0, #fde68a 70%)' }} initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: d(LEGEND.CARD_AT + 0.25), duration: d(1.2), ease: 'easeOut' }} />
                  {/* destello que recorre la carta (transform) */}
                  {!calm && <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none" style={{ borderRadius: RADIUS }}><div className="leg-sweep" /></div>}
                </div>
                {/* estrellas en las esquinas */}
                {[['-6%', '-4%'], ['94%', '-4%'], ['-6%', '96%'], ['94%', '96%']].map(([l, t], k) => <span key={k} aria-hidden className="absolute pointer-events-none star4 twinkle" style={{ left: l, top: t, width: 26, height: 26, marginLeft: -13, marginTop: -13, background: '#fff', opacity: 0, '--t': '2.2s', '--d': `${d(LEGEND.CARD_AT + 1.2 + k * 0.45)}s` }} />)}
              </motion.div>
            </motion.div>
          </div>

          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: d(2.5), duration: d(0.7) }}>
            <div className="flex justify-center gap-1.5 mb-1" aria-hidden>{[0, 1, 2, 3, 4].map((k) => <motion.span key={k} className="text-amber-300 text-base sm:text-lg leading-none" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: d(2.6 + k * 0.1), type: 'spring', stiffness: 380, damping: 12 }}>★</motion.span>)}</div>
            <p className="font-display text-[clamp(18px,4.4vw,30px)] font-bold text-amber-200" style={{ textShadow: '0 0 18px rgba(250,204,21,.55)' }}>{face.name}</p>
            {title && <p className="text-sm sm:text-base text-amber-100/80 italic mt-0.5">{title}</p>}
            {badge && <p className="text-xs text-amber-200/80 tracking-widest uppercase mt-1">{badge}</p>}
            <p className="text-xs text-amber-100/60 mt-2.5 h-4" aria-live="polite">{ready ? 'Toca para continuar' : '\u00a0'}</p>
          </motion.div>
        </div>

        {/* destello inicial (blanco-dorado) */}
        <motion.div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(circle at 50% 46%, #fff 0%, #fff7c2 45%, #fde047 100%)' }} initial={{ opacity: 0 }} animate={{ opacity: calm ? [0.8, 0] : [0, 0, 1, 0] }} transition={calm ? { duration: 0.4 } : { duration: 2.1, times: [0, 0.5, 0.58, 1], ease: 'easeOut' }} />
      </div>
    </motion.div>)
}
