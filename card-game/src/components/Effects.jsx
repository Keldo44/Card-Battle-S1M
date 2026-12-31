import { motion } from 'framer-motion'
import Card from './Card.jsx'

/** Animación de HABILIDAD (una para todas): onda expansiva + destellos + nombre flotante, con el color del tipo. */
export function AbilityAura({ color, name }) {
  return (
    <div className="absolute inset-0 pointer-events-none z-40">
      <motion.div className="absolute inset-[-8%] rounded-2xl" style={{ border: `3px solid ${color}`, boxShadow: `0 0 36px ${color}, inset 0 0 24px ${color}` }}
        initial={{ opacity: 0.95, scale: 0.9 }} animate={{ opacity: 0, scale: 1.45 }} transition={{ duration: 0.85, ease: 'easeOut' }} />
      <motion.div className="absolute inset-0 rounded-2xl" style={{ background: `radial-gradient(circle, ${color}aa, transparent 70%)` }}
        initial={{ opacity: 0 }} animate={{ opacity: [0, 0.9, 0] }} transition={{ duration: 0.7 }} />
      {Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return (
        <motion.span key={i} className="absolute left-1/2 top-1/2 text-xl leading-none" style={{ color, textShadow: `0 0 8px ${color}` }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{ x: Math.cos(a) * 120, y: Math.sin(a) * 120, opacity: 0, scale: 1.3, rotate: 200 }} transition={{ duration: 0.95, ease: 'easeOut' }}>✦</motion.span>) })}
      {name && (
        <div className="absolute left-0 right-0 -top-9 flex justify-center">
          <motion.div className="px-3 py-1 rounded-full text-xs font-bold text-white whitespace-nowrap" style={{ background: color, boxShadow: `0 0 14px ${color}` }}
            initial={{ opacity: 0, y: 10, scale: 0.8 }} animate={{ opacity: [0, 1, 1, 0], y: -6, scale: 1 }} transition={{ duration: 1.3 }}>✦ {name} ✦</motion.div>
        </div>)}
    </div>
  )
}

/** Animación de CURACIÓN: destello verde, cruces que suben y "+N" flotante. */
export function HealFx({ amount }) {
  return (
    <div className="absolute inset-0 pointer-events-none z-40">
      <motion.div className="absolute inset-0 rounded-2xl" style={{ boxShadow: '0 0 40px 8px #4ade80, inset 0 0 30px #4ade80', background: 'rgba(74,222,128,.25)' }}
        initial={{ opacity: 0 }} animate={{ opacity: [0, 0.9, 0], scale: [1, 1.04, 1] }} transition={{ duration: 1 }} />
      {Array.from({ length: 8 }, (_, i) => (
        <motion.span key={i} className="absolute text-2xl font-black leading-none text-green-300" style={{ left: `${8 + i * 11}%`, bottom: '10%', textShadow: '0 0 8px #16a34a' }}
          initial={{ y: 0, opacity: 0, scale: 0.6 }} animate={{ y: -130 - (i % 3) * 30, opacity: [0, 1, 0], scale: 1 }}
          transition={{ duration: 1.1, delay: i * 0.07, ease: 'easeOut' }}>✚</motion.span>))}
      <div className="absolute left-0 right-0 top-[35%] flex justify-center">
        <motion.div className="text-4xl font-black text-green-400" style={{ textShadow: '0 2px 8px #000' }}
          initial={{ opacity: 0, y: 0, scale: 0.6 }} animate={{ opacity: [0, 1, 1, 0], y: -60, scale: [0.6, 1.4, 1.2, 1.2] }} transition={{ duration: 1.2 }}>+{amount}</motion.div>
      </div>
    </div>
  )
}

/**
 * ✨ SEGUNDA OPORTUNIDAD: la carta NO cae. Columna de luz dorada que sube, halo que late, brasas que ascienden y un rótulo propio.
 * Solo opacidad/transform (compositor) y sin filtros: barata aunque haya muchas partículas.
 */
export function ReviveFx({ name }) {
  return (
    <div className="absolute inset-0 pointer-events-none z-50" data-testid="revive-fx">
      <motion.div className="absolute left-[8%] right-[8%] bottom-0 rounded-t-full" style={{ height: '150%', background: 'linear-gradient(to top, rgba(253,224,71,.0), rgba(253,224,71,.55) 45%, rgba(255,255,255,.0))' }}
        initial={{ opacity: 0, scaleY: 0.2, originY: 1 }} animate={{ opacity: [0, 0.95, 0.6, 0], scaleY: [0.2, 1, 1, 1.1] }} transition={{ duration: 1.8, times: [0, 0.25, 0.7, 1], ease: 'easeOut' }} />
      <motion.div className="absolute inset-[-10%] rounded-3xl" style={{ border: '3px solid #fde047', boxShadow: '0 0 44px 6px #fbbf24, inset 0 0 30px #fde047' }}
        initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: [0, 1, 0.5, 1, 0], scale: [0.92, 1, 1.03, 1, 1.12] }} transition={{ duration: 1.8, ease: 'easeInOut' }} />
      {Array.from({ length: 14 }, (_, i) => (
        <motion.span key={i} className="absolute text-xl leading-none" style={{ left: `${6 + (i * 7) % 88}%`, bottom: '6%', color: '#fde047', textShadow: '0 0 10px #f59e0b' }}
          initial={{ y: 0, opacity: 0, scale: 0.5 }} animate={{ y: -180 - (i % 4) * 40, opacity: [0, 1, 0], scale: [0.5, 1.2, 0.8], x: ((i % 5) - 2) * 14 }} transition={{ duration: 1.5, delay: 0.1 + i * 0.05, ease: 'easeOut' }}>{i % 3 ? '✦' : '✨'}</motion.span>))}
      <div className="absolute left-1/2 top-[-34px] -translate-x-1/2">
        <motion.div className="px-4 py-1.5 rounded-full text-sm font-display font-extrabold text-black whitespace-nowrap" style={{ background: 'linear-gradient(90deg,#fde047,#fbbf24,#fde047)', boxShadow: '0 0 20px #fbbf24' }}
          initial={{ opacity: 0, y: 10, scale: 0.7 }} animate={{ opacity: [0, 1, 1, 0], y: -4, scale: [0.7, 1.15, 1, 1] }} transition={{ duration: 2, times: [0, 0.2, 0.8, 1] }}>✨ SEGUNDA OPORTUNIDAD{name ? ` · ${name}` : ''} ✨</motion.div>
      </div>
    </div>)
}

/** OBJETO usado: la carta vuela desde la mano de su dueño hasta el centro, brilla y se desvanece (también revela los objetos del rival). */
export function ItemFlash({ item, side }) {
  const from = side === 'p1' ? 220 : -220
  return (
    <motion.div className="absolute left-1/2 top-1/2 z-[60] pointer-events-none" style={{ width: 'calc(var(--cw) * 1.1)', marginLeft: 'calc(var(--cw) * -0.55)', marginTop: 'calc(var(--cw) * -0.8)' }}
      initial={{ y: from, opacity: 0, scale: 0.35, rotate: side === 'p1' ? -20 : 20 }}
      animate={{ y: [from, 0, 0, -30], opacity: [0, 1, 1, 0], scale: [0.35, 1.06, 1, 1.3], rotate: [side === 'p1' ? -20 : 20, -3, 3, 0] }}
      transition={{ duration: 1.5, times: [0, 0.35, 0.78, 1], ease: 'easeOut' }}>
      <div style={{ borderRadius: '8% / 5.8%', boxShadow: '0 0 30px 4px #fde68acc' }}><Card card={item} glow={false} /></div>
      {/* Nombre completo: más ancho que la carta, centrado y con salto de línea si hace falta (nunca se recorta) */}
      <div className="absolute left-1/2 top-full mt-3 -translate-x-1/2 w-max max-w-[min(460px,80vw)] px-4 py-1.5 rounded-xl bg-amber-400 text-black text-base font-extrabold leading-snug text-center shadow-[0_4px_16px_rgba(0,0,0,.6)]">{item.name}</div>
    </motion.div>
  )
}

/** Polvo al caer una carta KO. */
export function DustPuff() {
  return (
    <div className="absolute inset-0 pointer-events-none z-30">
      {Array.from({ length: 7 }, (_, i) => (
        <motion.span key={i} className="absolute bottom-[8%] w-6 h-6 rounded-full bg-white/25" style={{ left: `${10 + i * 12}%` }}
          initial={{ opacity: 0.8, scale: 0.3, y: 0 }} animate={{ opacity: 0, scale: 1.8, y: -26 - (i % 3) * 10, x: (i - 3) * 8 }} transition={{ duration: 0.8, ease: 'easeOut' }} />))}
    </div>
  )
}

/** Confeti de victoria (CSS puro: ver .confetti en index.css). */
export function Confetti() {
  const colors = ['#7ff5ff', '#a855f7', '#22c55e', '#ef4444', '#facc15']
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 55 }}>
      {Array.from({ length: 50 }, (_, i) => (
        <span key={i} className="confetti" style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], '--dx': `${((i % 7) - 3) * 30}px`, '--rot': `${360 * (1 + (i % 3))}deg`,
          animationDuration: `${2.6 + (i % 5) * 0.4}s`, animationDelay: `${(i % 10) * 0.12}s` }} />))}
    </div>
  )
}
