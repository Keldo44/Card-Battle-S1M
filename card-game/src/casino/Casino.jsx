import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, animate } from 'framer-motion'
import TutorialGate from '../tutorial/Tutorial.jsx'
import Card from '../components/Card.jsx'
import CardBack from '../components/CardBack.jsx'
import { AbilityAura } from '../components/Effects.jsx'
import { Coin } from '../components/ProfileBar.jsx'
import { PREVIEW_CARDS } from '../data/deck.js'
import { TYPES } from '../data/types.js'
import { useServer } from '../net/useServer.js'
import { CASINO_NAME, CASINO_ICON, BET, BJ, WHEEL_ORDER, RED, colorOf, fmtOdds, roulettePayout } from '../data/casino.js'
import imgRoulette from './img/roulette.png'
import imgRooster from './img/rooster.png'
import imgBlackjack from './img/blackjack.png'

// ─────────────────────────────────────────────────────────────────────────────
// EL CASINO DE IAN (PC y móvil: un único componente que se adapta). Tres mesas: Ruleta europea · Apuestas a combates · Blackjack.
// El SERVIDOR sortea y paga (net/server.js → roulette / bjDeal / bjAct / newMatch / betMatch); aquí solo se pinta y se anima.
// Para que el saldo no «destripe» el resultado, durante cada animación se muestra un saldo congelado (`hold`) y se actualiza al terminar.
// Cifras (apuestas, pagos, cuotas) → src/data/casino.js.
// v27.2 (merge de v27.1.2 + 27.1): casino rediseñado + aviso «Neutro» en MatchupAnnouncer.
// v27.1.2: menú de mesas en grid (imagen monocroma + multiply) · fichas nuevas: <Chip>, <ChipStack> (pila con canto visible), <Chips> (selector) y <BetSpot> (resumen).
// ESTÉTICA: la misma del combate (fondo azul noche, suelo 2.5D con rejilla, borde cian→morado→rojo del reverso de las cartas, tipografía
// Chakra Petch, halos de turno). El dorado queda para el dinero (monedas, fichas, premios).
// ─────────────────────────────────────────────────────────────────────────────
export const CASINO_TIMING = { SPIN_MS: 3600, HIT_MS: 750, DEAL_MS: 350 }
const ERR = { no_coins: 'No tienes monedas suficientes.', bad_bet: `La apuesta debe estar entre ${BET.MIN} y ${BET.MAX} 🪙.`, bet_too_high: `Máximo ${BET.MAX_PER_SPIN} 🪙 por tirada.`, network: 'Sin conexión con el servidor.',
  round_open: 'Ya tienes una mano abierta.', no_round: 'No hay mano abierta.', cant_double: 'Solo puedes doblar con 9, 10 u 11.', no_match: 'Ese combate ya no está disponible.', auth: 'Tu sesión ha caducado.' }
const errText = (e) => ERR[e?.message] || 'Algo ha fallado. Inténtalo de nuevo.'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
const COLOR = { red: '#dc2626', black: '#111827', green: '#15803d' }
export const TILE = { red: 'linear-gradient(180deg,#ef4444,#b91c1c)', black: 'linear-gradient(180deg,#273043,#06070f)', green: 'linear-gradient(180deg,#22c55e,#14532d)' }
const RIM = 'linear-gradient(135deg,#7ff5ff,#a855f7 55%,#ef4444)' // el mismo borde que el reverso de las cartas
const GOLD_RIM = 'linear-gradient(135deg,#fde68a,#f59e0b 55%,#fde68a)'
/** ¿El panel de apuesta va APILADO bajo la mesa (móvil / pantalla estrecha)? Misma ruptura (lg) que usa TableLayout. */
const stacked = () => { try { return !window.matchMedia('(min-width: 1024px)').matches } catch { return false } }
/** Devuelve [ref para el panel de apuesta, aviso()]. `aviso` lleva el scroll al panel (solo si va apilado, y solo si el componente sigue montado). */
function useToPanel() {
  const ref = useRef(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  return [ref, (delay = 0) => setTimeout(() => { if (alive.current && stacked()) ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' }) }, delay)]
}
const GOLD_BTN = 'linear-gradient(180deg,#fde68a,#fbbf24 60%,#d97706)'

// ═════════════════════════════ PIEZAS COMUNES ═════════════════════════════
/** Panel con el borde degradado de las cartas. */
const Panel = ({ children, className = '', inner = '', rim = RIM, ...p }) => (
  <div {...p} className={`rounded-2xl p-[1.5px] ${className}`} style={{ background: rim, boxShadow: '0 18px 40px -18px rgba(0,0,0,.9)' }}>
    <div className={`rounded-[15px] h-full w-full bg-[#0b0c1a]/95 ${inner}`}>{children}</div>
  </div>)

const BTN = {
  go: 'bg-neon text-black shadow-[0_5px_0_#0e7490] active:shadow-[0_2px_0_#0e7490] hover:brightness-110',
  gold: 'text-black shadow-[0_5px_0_#92400e] active:shadow-[0_2px_0_#92400e] hover:brightness-110',
  ghost: 'bg-white/10 hover:bg-white/20 border border-white/15',
  danger: 'bg-rose-400 text-black shadow-[0_5px_0_#9f1239] active:shadow-[0_2px_0_#9f1239] hover:brightness-110',
}
export const Btn = ({ children, className = '', variant = 'ghost', style, ...p }) => (
  <button type="button" {...p} style={variant === 'gold' ? { background: GOLD_BTN, ...style } : style}
    className={`min-h-[46px] px-5 rounded-xl font-display font-bold tracking-wide touch-manipulation disabled:opacity-35 disabled:cursor-not-allowed disabled:shadow-none transition-all active:translate-y-[3px] disabled:active:translate-y-0 ${BTN[variant]} ${className}`}>{children}</button>)

export const Msg = ({ children }) => children ? <p role="alert" className="text-center text-sm text-red-300">{children}</p> : null
const Eyebrow = ({ children }) => (
  <div className="flex items-center gap-3 w-full max-w-[560px]" aria-hidden>
    <span className="h-px flex-1" style={{ background: 'linear-gradient(90deg,transparent,rgba(127,245,255,.5))' }} />
    <span className="font-display text-[11px] tracking-[.32em] text-cyan-200/80">{children}</span>
    <span className="h-px flex-1" style={{ background: 'linear-gradient(270deg,transparent,rgba(239,68,68,.5))' }} />
  </div>)

/**
 * Layout de mesa: deja la ruleta/tablero de juego a la izquierda y TODO lo demás (fichas, botones, mensajes, resultado, historial…)
 * en un panel fijo a la derecha (se apila debajo en pantallas estrechas). El panel reserva su propio alto para cada bloque dinámico
 * (mensaje, resultado) para que aparecer/desaparecer NO desplace nada más: nunca hay layout shift al jugar.
 */
function TableLayout({ table, panel, panelRef }) {
  return (
    <div className="w-full flex flex-col lg:flex-row gap-5 lg:items-start justify-center">
      <div className="flex-1 min-w-0 flex flex-col items-center gap-4">{table}</div>
      <div ref={panelRef} className="w-full max-w-[420px] lg:max-w-none lg:w-[304px] shrink-0 scroll-mb-3"><Panel inner="p-4 flex flex-col items-center gap-3.5">{panel}</Panel></div>
    </div>)
}

/**
 * Tapete en perspectiva (solo móvil/táctil): el paño se inclina como si lo miraras desde el borde de la mesa, y en vez de
 * un scroll horizontal plano, se recorre arrastrando con el dedo en diagonal (x e y a la vez) — sensación de moverte
 * físicamente alrededor de la mesa en vez de deslizar una imagen. En PC/ratón se queda plano con scroll normal, sin tocar nada.
 */
function TiltTable({ children }) {
  // ¿interfaz táctil? Misma decisión que main.jsx (que ya dejó guardada en sessionStorage, incluido ?m=1 / ?pc=1). No se importa nada de src/mobile:
  // el aislamiento PC ↔ móvil exige que solo main.jsx los conozca.
  const tilt = useMemo(() => {
    try {
      const forced = sessionStorage.getItem('cardbattle.view'); if (forced) return forced === 'm'
      return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover) and (any-pointer: fine)').matches && Math.min(screen.width, screen.height) <= 820
    } catch { return false }
  }, [])
  const wrap = useRef(null), inner = useRef(null)
  const pos = useRef({ x: 0, y: 0 }), drag = useRef(null)
  const [, force] = useState(0)
  const clamp = () => {
    const w = wrap.current, i = inner.current; if (!w || !i) return
    const maxX = Math.max(0, i.scrollWidth - w.clientWidth), maxY = Math.max(0, i.scrollHeight * 0.55)
    pos.current.x = Math.min(0, Math.max(-maxX, pos.current.x))
    pos.current.y = Math.min(0, Math.max(-maxY, pos.current.y))
  }
  const onDown = (e) => { drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.current.x, oy: pos.current.y }; e.currentTarget.setPointerCapture?.(e.pointerId) }
  const onMove = (e) => {
    if (!drag.current) return
    pos.current.x = drag.current.ox + (e.clientX - drag.current.sx); pos.current.y = drag.current.oy + (e.clientY - drag.current.sy)
    clamp(); force((n) => n + 1)
  }
  const onUp = () => { drag.current = null }
  if (!tilt) return <div className="pb-1 overflow-x-auto overscroll-x-contain" data-testid="roulette-scroll">{children}</div>
  return (
    <div ref={wrap} className="relative overflow-hidden rounded-xl select-none" data-testid="roulette-scroll" style={{ perspective: 900, touchAction: 'none' }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onUp}>
      <div ref={inner} style={{ transform: `rotateX(28deg) translate(${pos.current.x}px, ${pos.current.y}px)`, transformOrigin: 'center top', transition: drag.current ? 'none' : 'transform .25s ease-out', willChange: 'transform' }}>
        {children}
      </div>
      <p className="absolute bottom-1 right-2 text-[10px] text-cyan-100/50 pointer-events-none" aria-hidden>↘ arrastra para recorrer la mesa</p>
    </div>)
}

// ═════════════════════════════ FICHAS ═════════════════════════════
// Una sola pieza visual (<Chip>) y una sola regla: la apuesta se descompone en fichas (las grandes abajo) y se apila con
// grosor visible, así cuántas hay se lee de un vistazo por el alto de la pila y por los colores, sin números por todas partes.
const DENOMS = [5000, 1000, 500, 100, 25, 10, 5]
/** Color de ficha según su valor (rojo 5 · azul 10 · verde 25 · gris oscuro 100 · morado 500 · dorado 1000 · rosa 5000). */
const chipColor = (v) => (v < 10 ? '#dc2626' : v < 25 ? '#2563eb' : v < 100 ? '#16a34a' : v < 500 ? '#4b5563' : v < 1000 ? '#7e22ce' : v < 5000 ? '#d97706' : '#e11d48')
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (sh) => Math.max(0, Math.min(255, Math.round(((n >> sh) & 255) * k))); return `rgb(${f(16)},${f(8)},${f(0)})` }
/** 135 → { list: [100, 25, 10], count: 3 }. `list` se limita (12 por valor) para no pintar miles de discos; `count` es el número real de fichas. */
const split = (amount) => {
  let left = Math.max(0, Math.floor(amount)); const list = []; let count = 0
  for (const d of DENOMS) { const k = Math.floor(left / d); left -= k * d; count += k; for (let i = 0; i < Math.min(k, 12); i++) list.push(d) }
  if (left > 0) { list.push(left); count++ }
  return { list, count }
}
const fichas = (n) => `${n} ${n === 1 ? 'ficha' : 'fichas'}`

/** Una ficha. `flat` < 1 la aplasta como vista desde arriba (para apilar); `shadow` solo en la de abajo de una pila. */
export function Chip({ v, size = 48, flat = 1, label, glow, shadow = true, className = '' }) {
  const c = chipColor(v), e = Math.max(2, Math.round(size * (flat < 1 ? 0.15 : 0.08)))
  return (
    <span className={`relative inline-grid place-items-center rounded-full select-none shrink-0 ${className}`} style={{ width: size, height: size * flat, background: `repeating-conic-gradient(from 0deg, #f1f5f9 0deg 13deg, ${c} 13deg 30deg)`, boxShadow: `0 ${e}px 0 ${shade(c, 0.62)}, 0 ${e}px 0 1.5px rgba(255,255,255,.22)${shadow ? `, 0 ${e + 2}px ${Math.round(size / 6)}px rgba(0,0,0,.5)` : ''}${glow ? `, 0 0 ${size / 2}px ${glow}` : ''}` }}>
      <span className="absolute rounded-full grid place-items-center font-display font-black tabular-nums text-white leading-none" style={{ inset: '15%', background: `radial-gradient(circle at 40% 30%, ${shade(c, 1.3)}, ${c} 70%)`, border: '1.5px solid rgba(255,255,255,.6)', fontSize: Math.max(8, size * 0.27), textShadow: '0 1px 2px #0009' }}>{label ?? short(v)}</span>
    </span>)
}
/** Pila de fichas de una cantidad: cada ficha sube `e` px sobre la anterior, así se ve el canto de cada una. La de arriba lleva el total. */
function ChipStack({ amount, size = 34, flat = 0.6, hit, dim, max = 7 }) {
  const { list } = split(amount), shown = list.length > max ? list.slice(0, max) : list
  const e = Math.max(3, Math.round(size * 0.15)), n = shown.length, h = size * flat
  return (
    <span aria-hidden className="relative block pointer-events-none" style={{ width: size, height: h + n * e, filter: hit ? 'drop-shadow(0 0 6px #fbbf24)' : undefined }}>
      {shown.map((v, i) => (
        <motion.span key={i} className="absolute left-0" style={{ bottom: e + i * e }} initial={{ y: -size * 0.7, opacity: 0, scale: 1.12 }} animate={{ y: 0, opacity: dim ? 0.5 : 1, scale: 1 }} transition={{ type: 'spring', stiffness: 460, damping: 24 }}>
          <Chip v={v} size={size} flat={flat} shadow={i === 0} label={i === n - 1 ? short(amount) : ''} />
        </motion.span>))}
    </span>)
}
/** Selector de fichas. `select`: elige el valor con el que se apuesta (ruleta). `add`: cada pulsación AÑADE una ficha a la apuesta (blackjack y combates). */
export const Chips = ({ value, onChange, disabled, mode = 'select', limit = Infinity, size = 52 }) => (
  <div className="flex gap-2.5 justify-center items-end pt-1" role={mode === 'select' ? 'radiogroup' : 'group'} aria-label={mode === 'select' ? 'Valor de la ficha' : 'Añadir fichas'} data-tut="roulette-chips">
    {BET.STEP_CHIPS.map((v) => {
      const on = mode === 'select' && value === v, off = disabled || v > limit
      return (
        <motion.button key={v} type="button" role={mode === 'select' ? 'radio' : undefined} aria-checked={mode === 'select' ? on : undefined} aria-label={mode === 'add' ? `Añadir ficha de ${v}` : undefined} disabled={off} onClick={() => onChange(v)}
          animate={{ y: on ? -6 : 0 }} whileHover={off ? undefined : { y: on ? -8 : -4 }} whileTap={off ? undefined : { scale: 0.9 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }}
          className="flex flex-col items-center gap-1 rounded-full disabled:opacity-35 disabled:cursor-not-allowed">
          <Chip v={v} size={size} glow={on ? '#fbbf24aa' : null} />
          <span aria-hidden className={`h-[3px] rounded-full transition-all duration-200 ${on ? 'w-5 bg-amber-300' : 'w-1 bg-transparent'}`} />
        </motion.button>)
    })}
  </div>)
/** Apuesta como lista de fichas puestas (para blackjack y combates): suma, deshacer la última y limpiar. */
function useChipBet(start = [25]) {
  const [chips, setChips] = useState(start), bet = chips.reduce((a, b) => a + b, 0)
  return { bet, add: (v) => setChips((c) => [...c, v]), undo: () => setChips((c) => c.slice(0, -1)), clear: () => setChips([]), has: chips.length > 0 }
}
/** Resumen de la apuesta: pila de fichas (opcional) + importe + nº de fichas. Reserva su alto para que no salte el diseño al apostar. */
function BetSpot({ amount, caption, sub, testid, pile = true }) {
  const { count } = split(amount)
  return (
    <div className="flex items-center gap-3 w-full rounded-xl bg-white/[.06] border border-white/10 px-3 py-2 min-h-[78px]">
      {pile ? <div className="w-[48px] h-[66px] shrink-0 flex items-end justify-center">{amount > 0 ? <ChipStack amount={amount} size={42} max={6} /> : <span aria-hidden className="mb-1 w-[42px] h-[27px] rounded-[50%] border-2 border-dashed border-white/25" />}</div> : null}
      <div className="min-w-0 flex-1">
        <p className="font-display text-[10px] tracking-[.22em] text-cyan-100/65">{caption}</p>
        <p className="font-display font-black text-2xl leading-tight text-amber-200 tabular-nums"><b className="font-black" data-testid={testid}>{amount}</b> 🪙</p>
        <p className="text-[11px] text-neutral-400 leading-none">{amount > 0 ? fichas(count) : 'Sin fichas'}{sub ? ` · ${sub}` : ''}</p>
      </div>
    </div>)
}

/** Lluvia de monedas al ganar (decorativa, se retira sola). */
export function CoinShower({ n = 22 }) {
  const [on, setOn] = useState(true)
  useEffect(() => { const t = setTimeout(() => setOn(false), 3600); return () => clearTimeout(t) }, [])
  const coins = useMemo(() => Array.from({ length: n }, (_, i) => ({ i, x: rnd(i, 1) * 100, dx: `${(rnd(i, 2) - 0.5) * 120}px`, d: rnd(i, 3) * 0.9, t: 1.8 + rnd(i, 4) * 1.2, s: 18 + rnd(i, 5) * 16 })), [n])
  if (!on) return null
  return createPortal(<div aria-hidden className="fixed inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 30 }}>{coins.map((c) => <span key={c.i} className="coin-fall" style={{ left: `${c.x}%`, fontSize: c.s, '--dx': c.dx, '--d': `${c.d}s`, '--t': `${c.t}s`, filter: 'drop-shadow(0 0 6px #fbbf24)' }}>🪙</span>)}</div>, document.body)
}

/** Saldo del casino: cuenta hacia arriba/abajo y parpadea en verde (ganas) o rojo (pierdes). */
/** Si recibe `onClick`, el saldo es el acceso a la Tienda (en el casino no hay otro botón). `disabled` mientras hay animación: la Tienda enseña el saldo real y destriparía el resultado. */
function Balance({ n, onClick, disabled }) {
  const [v, setV] = useState(n), [tone, setTone] = useState(null), prev = useRef(n)
  useEffect(() => {
    const from = prev.current; prev.current = n
    if (from === n) return
    setTone(n > from ? 'up' : 'down')
    const c = animate(from, n, { duration: 0.7, ease: 'easeOut', onUpdate: (x) => setV(Math.round(x)) })
    const t = setTimeout(() => setTone(null), 1200)
    return () => { c.stop(); clearTimeout(t); setV(n) }
  }, [n])
  const pill = (
    <motion.span data-tut="casino-coins" data-testid="casino-coins" animate={tone ? { scale: [1, 1.14, 1] } : { scale: 1 }} transition={{ duration: 0.5 }} className="inline-block">
      <Coin n={v} className={`px-2.5 sm:px-3.5 py-1.5 rounded-xl border font-display font-bold text-base sm:text-lg transition-colors duration-300 ${tone === 'up' ? 'bg-emerald-400/20 border-emerald-300/70 text-emerald-200' : tone === 'down' ? 'bg-red-500/20 border-red-400/70 text-red-200' : 'bg-amber-300/15 border-amber-300/45 text-amber-200'}`} />
    </motion.span>)
  if (!onClick) return pill
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-hit="casino-shop" aria-label={`Abrir la Tienda (saldo: ${n} monedas)`} title="Abrir la Tienda"
      className="shrink-0 min-h-[44px] flex items-center rounded-xl touch-manipulation active:scale-95 transition-transform disabled:cursor-default disabled:active:scale-100">{pill}</button>)
}

// ═════════════════════════════ RULETA ═════════════════════════════
export function Wheel({ angle, ball, spinId, size = 'min(78vw, 330px)' }) {
  const N = WHEEL_ORDER.length, A = 360 / N
  const slices = useMemo(() => WHEEL_ORDER.map((n, k) => {
    const a0 = ((k - 0.5) * A - 90) * Math.PI / 180, a1 = ((k + 0.5) * A - 90) * Math.PI / 180, R = 100, r = 66, am = (k * A - 90) * Math.PI / 180
    return { n, d: `M${R * Math.cos(a0)} ${R * Math.sin(a0)} A${R} ${R} 0 0 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)} L${r * Math.cos(a1)} ${r * Math.sin(a1)} A${r} ${r} 0 0 0 ${r * Math.cos(a0)} ${r * Math.sin(a0)}Z`, tx: 83 * Math.cos(am), ty: 83 * Math.sin(am), rot: k * A }
  }), [A, N])
  const studs = useMemo(() => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return { i, x: 104.2 * Math.cos(a), y: 104.2 * Math.sin(a) } }), [])
  const spinning = ball === 'spin'
  return (
    <div className="relative mx-auto" style={{ width: size, aspectRatio: '1' }} data-testid="wheel">
      <div aria-hidden className={`absolute rounded-full ${spinning ? 'halo-breathe' : ''}`} style={{ inset: '-9%', background: `radial-gradient(circle, ${spinning ? 'rgba(168,85,247,.55)' : 'rgba(127,245,255,.2)'}, transparent 68%)`, transition: 'background .6s' }} />
      <div aria-hidden className="absolute left-[8%] right-[8%] -bottom-[7%] h-[12%] rounded-[50%]" style={{ background: 'radial-gradient(ellipse, rgba(0,0,0,.8), transparent 70%)' }} />
      <motion.svg viewBox="-110 -110 220 220" className="relative w-full h-full" animate={{ rotate: angle }} transition={{ duration: CASINO_TIMING.SPIN_MS / 1000, ease: [0.12, 0.7, 0.1, 1] }}>
        <defs>
          <radialGradient id="whRim" cx="50%" cy="35%" r="75%"><stop offset="0" stopColor="#3b3f6b" /><stop offset="1" stopColor="#0a0b18" /></radialGradient>
          <radialGradient id="whHub" cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#272a55" /><stop offset="1" stopColor="#0c0d1e" /></radialGradient>
          <radialGradient id="whGold" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff7c2" /><stop offset="1" stopColor="#d97706" /></radialGradient>
        </defs>
        <circle r="109" fill="url(#whRim)" stroke="#7ff5ff" strokeOpacity=".55" strokeWidth="1" /><circle r="102" fill="#090a16" stroke="#fbbf24" strokeWidth="1" />
        {studs.map((s) => <circle key={s.i} cx={s.x} cy={s.y} r="1.9" fill={s.i % 2 ? '#fbbf24' : '#7ff5ff'} />)}
        {slices.map((s) => <g key={s.n}><path d={s.d} fill={COLOR[colorOf(s.n)]} stroke="#fbbf24" strokeWidth=".55" /><path d={s.d} fill="url(#whRim)" opacity=".28" />
          <text x={s.tx} y={s.ty} fontSize="7.6" fill="#fff" textAnchor="middle" dominantBaseline="middle" fontWeight="700" transform={`rotate(${s.rot} ${s.tx} ${s.ty})`}>{s.n}</text></g>)}
        <circle r="66" fill="none" stroke="#fbbf24" strokeWidth="1.4" />
        <circle r="60" fill="url(#whHub)" stroke="#7ff5ff" strokeOpacity=".5" strokeWidth=".8" />
        {[0, 45, 90, 135].map((r) => <line key={r} x1="-54" y1="0" x2="54" y2="0" stroke="#fbbf24" strokeOpacity=".55" strokeWidth="1.3" transform={`rotate(${r})`} />)}
        <circle r="24" fill="none" stroke="#a855f7" strokeOpacity=".6" strokeWidth=".9" />
        <circle r="13" fill="url(#whGold)" stroke="#92400e" strokeWidth=".8" /><circle r="4.5" fill="#1a0f02" />
      </motion.svg>
      {/* la bola: gira en sentido contrario, baja de la pista al bolsillo y se queda quieta en el número ganador */}
      {ball === 'spin' && <motion.div key={spinId} aria-hidden className="absolute inset-0 pointer-events-none" initial={{ rotate: 0 }} animate={{ rotate: -360 * 6 }} transition={{ duration: CASINO_TIMING.SPIN_MS / 1000, ease: [0.2, 0.65, 0.2, 1] }}>
        <motion.span className="absolute left-1/2 block rounded-full" style={{ width: '3.8%', aspectRatio: '1', marginLeft: '-1.9%', background: 'radial-gradient(circle at 35% 30%, #fff, #cbd5e1 60%, #64748b)', boxShadow: '0 0 8px #fff, 0 2px 3px rgba(0,0,0,.6)' }} initial={{ top: '1.8%' }} animate={{ top: ['1.8%', '1.8%', '10.4%'] }} transition={{ duration: CASINO_TIMING.SPIN_MS / 1000, times: [0, 0.68, 1], ease: 'easeIn' }} />
      </motion.div>}
      {ball === 'rest' && <span aria-hidden className="absolute left-1/2 block rounded-full" style={{ top: '10.4%', width: '3.8%', aspectRatio: '1', marginLeft: '-1.9%', background: 'radial-gradient(circle at 35% 30%, #fff, #cbd5e1 60%, #64748b)', boxShadow: '0 0 10px #fff' }} />}
      <div aria-hidden className="absolute inset-0 rounded-full pointer-events-none" style={{ background: 'radial-gradient(ellipse at 30% 18%, rgba(255,255,255,.2), transparent 45%)' }} />
      <div className="absolute left-1/2 -top-3 -translate-x-1/2 pointer-events-none" aria-hidden style={{ width: 0, height: 0, borderLeft: '10px solid transparent', borderRight: '10px solid transparent', borderTop: '20px solid #7ff5ff', filter: 'drop-shadow(0 0 6px #7ff5ff)' }} />
    </div>)
}

export const keyOf = (type, value) => `${type}:${value ?? ''}`
export const short = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n))
/** Casilla del paño. Definida FUERA de Roulette (si no, se vuelve a montar en cada render y pierde animaciones y foco).
 *  La pila de fichas se planta abajo-centro de la casilla y crece hacia arriba; el número de la casilla se encoge a la esquina
 *  mientras haya apuesta, para que ficha y número no se pisen. */
function BetCell({ type, value, label, amount, hit, dim, disabled, onPut, onEnter, onTap, className = '', bg }) {
  const count = amount ? split(amount).count : 0
  return (
    <button type="button" disabled={disabled} onPointerDown={() => onPut(type, value)} onPointerEnter={() => onEnter?.(type, value)} onClick={() => onTap?.(type, value)} aria-label={`Apostar a ${label}`} title={amount ? `${label}: ${amount} 🪙 · ${fichas(count)}` : undefined} style={{ background: bg, touchAction: 'none' }}
      className={`relative min-h-[38px] sm:min-h-[44px] rounded-md border text-white font-display font-bold text-[13px] sm:text-sm grid place-items-center transition-[filter,box-shadow,transform] ${hit ? 'z-10 border-amber-200 halo-breathe' : amount ? 'z-[5] border-white/30' : 'border-white/15 hover:brightness-125 hover:z-10 hover:border-white/40'} ${disabled ? '' : 'active:scale-95'} ${className}`}
      >{hit && <span aria-hidden className="absolute inset-0 rounded-md pointer-events-none" style={{ boxShadow: 'inset 0 0 14px 2px #fbbf24, 0 0 14px 2px #fbbf2499' }} />}
      <span className={amount ? 'absolute top-[3px] left-[5px] text-[9px] leading-none opacity-80' : 'relative z-10'}>{label}</span>
      <AnimatePresence>{amount ? <motion.span key="stack" exit={{ scale: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="absolute left-1/2 -translate-x-1/2 bottom-[5px] z-10 pointer-events-none"><ChipStack amount={amount} size={34} hit={hit} dim={dim} /></motion.span> : null}</AnimatePresence>
    </button>)
}

/** Estado y reglas de la mesa de ruleta, compartidos por PC y móvil: cada interfaz solo pinta. `onSettled` se llama al terminar la tirada. */
export function useRoulette({ client, coins, hold, onSettled }) {
  const lock = useRef(false)
  const [chip, setChip] = useState(BET.STEP_CHIPS[1]), [bets, setBets] = useState({}), [stack, setStack] = useState([]), [angle, setAngle] = useState(0), [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null), [err, setErr] = useState(null), [hist, setHist] = useState([]), [ball, setBall] = useState('none'), [spinId, setSpinId] = useState(0), [shower, setShower] = useState(0)
  const list = Object.entries(bets).map(([k, amount]) => { const [type, v] = k.split(':'); return { type, value: v === '' ? undefined : Number(v), amount } })
  const total = list.reduce((s, b) => s + b.amount, 0)
  const put = (type, value) => { if (busy) return; setRes(null); setErr(null); const k = keyOf(type, value); setBets((b) => ({ ...b, [k]: Math.min(BET.MAX, (b[k] || 0) + chip) })); setStack((s) => [...s, { k, a: chip }]) }
  const undo = () => { if (busy || !stack.length) return; const { k, a, prev } = stack[stack.length - 1]; if (prev) { setBets(prev.bets); setStack(prev.stack); return } setStack((s) => s.slice(0, -1)); setBets((b) => { const left = (b[k] || 0) - a, n = { ...b }; if (left > 0) n[k] = left; else delete n[k]; return n }) }
  const clear = () => { setBets({}); setStack([]); setRes(null) }
  const doubleAll = () => { if (busy) return; setBets((b) => Object.fromEntries(Object.entries(b).map(([k, a]) => [k, Math.min(BET.MAX, a * 2)]))); setStack([]) }
  const spin = async () => {
    if (lock.current) return; lock.current = true
    setBusy(true); setErr(null); setRes(null); hold(coins - total)
    try {
      const r = await client.roulette(list)
      const k = WHEEL_ORDER.indexOf(r.n), turns = Math.ceil(angle / 360) + 6
      setSpinId((x) => x + 1); setBall('spin'); setAngle(turns * 360 - k * (360 / WHEEL_ORDER.length)); await wait(CASINO_TIMING.SPIN_MS + 250)
      setBall('rest'); setRes(r); setHist((h) => [r.n, ...h].slice(0, 12)); if (r.payout > r.bet) setShower(Date.now())
      onSettled?.()
    } catch (e) { setErr(errText(e)) } finally { hold(null); setBusy(false); lock.current = false }
  }
  /** «Todo al rojo / negro»: sustituye la mesa por UNA apuesta con todo el saldo. No gira; ↶ recupera lo que había. */
  const allIn = (type) => {
    if (busy) return
    setRes(null)
    const amount = Math.min(coins, BET.MAX_PER_SPIN)
    if (amount < BET.MIN) return setErr(ERR.no_coins)
    const k = keyOf(type)
    setErr(null); setBets({ [k]: amount }); setStack([{ k, a: amount, prev: { bets, stack } }])
  }
  const hitOf = (type, value) => !!res && roulettePayout([{ type, value, amount: BET.MIN }], res.n) > 0
  return { chip, setChip, bets, stack, angle, busy, res, err, hist, ball, spinId, shower, list, total, put, undo, clear, doubleAll, allIn, spin, hitOf }
}

function Roulette({ client, coins, hold }) {
  const [panelRef, toPanel] = useToPanel()
  const { chip, setChip, bets, stack, angle, busy, res, err, hist, ball, spinId, shower, list, total, put, undo, clear, doubleAll, spin, hitOf } = useRoulette({ client, coins, hold, onSettled: () => toPanel(250) }) // móvil: al terminar, el scroll vuelve a la apuesta
  // Pintar apostando: al arrastrar el dedo/ratón sobre varias casillas con el botón pulsado, cada casilla nueva que toca recibe una ficha
  // (una sola vez por casilla y por arrastre, para no amontonar fichas sin querer al pasar varias veces por la misma).
  const dragging = useRef(false), painted = useRef(new Set()), lastDown = useRef(null)
  const beginPaint = (type, value) => { const k = keyOf(type, value); dragging.current = true; painted.current = new Set([k]); lastDown.current = { k, t: Date.now() }; put(type, value) }
  const paintEnter = (type, value) => { if (!dragging.current || busy) return; const k = keyOf(type, value); if (painted.current.has(k)) return; painted.current.add(k); put(type, value) }
  // El click normal (ratón, teclado, o el `click` sintético que sigue a un toque) sólo apuesta si NO vino ya de un pointerdown
  // de arrastre-para-apostar sobre esa misma casilla hace un instante (si no, un tap normal apostaría dos veces).
  const tapPlace = (type, value) => { const k = keyOf(type, value); if (lastDown.current && lastDown.current.k === k && Date.now() - lastDown.current.t < 500) { lastDown.current = null; return } put(type, value) }
  useEffect(() => { const end = () => { dragging.current = false }; window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); return () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end) } }, [])
  const cell = (type, value, label, extra = {}) => {
    const amount = bets[keyOf(type, value)], hit = hitOf(type, value)
    return <BetCell key={`${type}${value ?? ''}`} type={type} value={value} label={label} amount={amount} hit={hit} dim={!!res && !!amount && !hit} disabled={busy} onPut={beginPaint} onEnter={paintEnter} onTap={tapPlace} {...extra} />
  }
  const rows = [3, 2, 1].map((r) => Array.from({ length: 12 }, (_, c) => c * 3 + r))
  const glass = 'rgba(255,255,255,.07)'
  return (
    <div className="flex flex-col gap-4 items-center w-full">
      <TutorialGate id="casino_roulette" />
      <Eyebrow>RULETA EUROPEA · UN SOLO CERO</Eyebrow>
      <TableLayout panelRef={panelRef}
        table={<>
          <div className="relative pt-3 pb-2">
            <Wheel angle={angle} ball={ball} spinId={spinId} />
            <AnimatePresence>{busy && <motion.p initial={{ opacity: 0, y: 8, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} className="absolute left-1/2 -translate-x-1/2 -bottom-3 whitespace-nowrap px-4 py-1 rounded-full font-display font-black text-xs tracking-[.25em] text-black bg-neon shadow-[0_0_18px_#7ff5ff]" role="status">¡NO VA MÁS!</motion.p>}</AnimatePresence>
          </div>
          <Panel className="w-full max-w-[780px]" inner="p-1.5 sm:p-2" data-tut="roulette-board">
            <TiltTable>
              <div className="min-w-[560px] grid relative rounded-xl p-2 gap-[3px] pt-5" style={{ gridTemplateColumns: '44px repeat(12, 1fr) 48px', background: 'repeating-linear-gradient(0deg, rgba(127,245,255,.07) 0 1px, transparent 1px 40px), repeating-linear-gradient(90deg, rgba(127,245,255,.07) 0 1px, transparent 1px 40px), radial-gradient(ellipse at 50% 0%, #11413f 0%, #0a2230 60%, #070d1a 100%)' }}>
                {cell('straight', 0, '0', { className: 'row-span-3', bg: TILE.green })}
                {rows.map((row, ri) => row.map((n) => cell('straight', n, String(n), { bg: TILE[RED.has(n) ? 'red' : 'black'] })).concat(cell('column', ri === 0 ? 3 : ri === 1 ? 2 : 1, '2:1', { bg: glass, className: 'text-cyan-200' })))}
                <span />
                {[1, 2, 3].map((dz) => cell('dozen', dz, `${(dz - 1) * 12 + 1}–${dz * 12}`, { bg: glass, className: 'col-span-4 text-cyan-200' }))}<span />
                <span />
                {cell('low', undefined, '1–18', { bg: glass, className: 'col-span-2 text-cyan-200' })}{cell('even', undefined, 'Par', { bg: glass, className: 'col-span-2 text-cyan-200' })}
                {cell('red', undefined, 'Rojo', { bg: TILE.red, className: 'col-span-2' })}{cell('black', undefined, 'Negro', { bg: TILE.black, className: 'col-span-2' })}
                {cell('odd', undefined, 'Impar', { bg: glass, className: 'col-span-2 text-cyan-200' })}{cell('high', undefined, '19–36', { bg: glass, className: 'col-span-2 text-cyan-200' })}<span />
              </div>
            </TiltTable>
          </Panel>
          <p className="sm:hidden -mt-2 text-[11px] text-cyan-100/60 text-center" aria-hidden>↘ Arrastra el tapete en diagonal para recorrer la mesa</p>
        </>}
        panel={<>
          <div className="w-full">
            <p className="font-display text-[10px] tracking-[.25em] text-cyan-100/60 mb-1.5 text-center" aria-hidden>ÚLTIMOS NÚMEROS</p>
            <div className="flex gap-1.5 flex-wrap justify-center min-h-[36px] items-center" aria-label="Últimos números" role="list">
              {hist.length === 0 && <span className="text-xs text-neutral-500">Aún no ha salido ningún número</span>}
              {hist.map((n, i) => <motion.span key={`${hist.length}-${i}`} initial={i === 0 ? { scale: 0, y: -10 } : false} animate={{ scale: 1, y: 0 }} role="listitem" className={`rounded-full grid place-items-center font-display font-bold text-white border ${i === 0 ? 'w-9 h-9 text-sm border-amber-300 shadow-[0_0_12px_#fbbf24]' : 'w-7 h-7 text-xs border-white/20 opacity-80'}`} style={{ background: TILE[colorOf(n)] }}>{n}</motion.span>)}
            </div>
          </div>
          <BetSpot amount={total} caption="APUESTA TOTAL" sub={list.length ? `${list.length} ${list.length === 1 ? 'casilla' : 'casillas'}` : null} testid="roulette-total" />
          <Chips value={chip} onChange={setChip} disabled={busy} />
          <div className="grid grid-cols-[auto_1fr_auto] gap-2 w-full">
            <Btn onClick={undo} disabled={busy || !stack.length} aria-label="Deshacer la última ficha" className="!px-4 !min-h-[44px]">↶</Btn>
            <Btn onClick={clear} disabled={busy || !total} className="!min-h-[44px] !px-2 text-sm whitespace-nowrap">Quitar apuestas</Btn>
            <Btn onClick={doubleAll} disabled={busy || !total || total * 2 > Math.min(coins, BET.MAX_PER_SPIN)} aria-label="Duplicar todas las apuestas" className="!px-4 !min-h-[44px]">×2</Btn>
          </div>
          <Btn onClick={spin} disabled={busy || !total || total > coins || total > BET.MAX_PER_SPIN} data-tut="roulette-spin" variant="gold" className="w-full !min-h-[56px] text-lg">Girar 🎡</Btn>
          <div className="min-h-[1.4em] flex items-center">
            <Msg>{err || (total > coins ? 'No tienes monedas suficientes para esa apuesta.' : total > BET.MAX_PER_SPIN ? `Máximo ${BET.MAX_PER_SPIN} 🪙 por tirada.` : null)}</Msg>
          </div>
          <div className="min-h-[108px] w-full flex items-center justify-center">
            <AnimatePresence>{res && <motion.div initial={{ opacity: 0, scale: 0.7, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }} className="text-center" role="status" data-testid="roulette-result">
              <div className="inline-grid place-items-center w-[72px] h-[72px] rounded-full text-4xl font-display font-black text-white border-4 border-amber-300 shadow-[0_0_26px_#fbbf24aa]" style={{ background: TILE[colorOf(res.n)] }}>{res.n}</div>
              <p className="mt-2 font-display text-xl font-bold">{res.payout > res.bet ? <span className="text-emerald-300">¡Ganas +{res.net} 🪙!</span> : res.payout > 0 ? <span className="text-amber-200">Recuperas {res.payout} 🪙 ({res.net} 🪙)</span> : <span className="text-red-300">Pierdes {res.bet} 🪙</span>}</p></motion.div>}</AnimatePresence>
          </div>
        </>} />
      {shower ? <CoinShower key={shower} /> : null}
    </div>)
}

// ═════════════════════════════ BLACKJACK ═════════════════════════════
const isRed = (s) => s === '♥' || s === '♦'
const CARD_W = 'var(--card-w, clamp(54px, 15vw, 84px))' // la vista móvil ajusta --card-w al alto libre
function PlayingCard({ c, delay = 0, i, overlap = 0.3 }) {
  const hidden = !!c.hidden, col = isRed(c.s) ? '#dc2626' : '#0f172a'
  const idx = <span className="flex flex-col items-center leading-[.95]"><span>{c.r}</span><span className="text-[.85em]">{c.s}</span></span>
  return (
    <motion.div aria-label={hidden ? 'Carta oculta' : `${c.r}${c.s}`} initial={{ opacity: 0, x: 140, y: -90, rotate: 22, scale: 0.8 }} animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} transition={{ delay, type: 'spring', stiffness: 190, damping: 20 }}
      className="relative shrink-0" style={{ width: CARD_W, aspectRatio: '410/573', perspective: 700, marginLeft: i ? `calc(${CARD_W} * -${overlap})` : 0 }}>
      <motion.div className="absolute inset-0" style={{ transformStyle: 'preserve-3d' }} initial={{ rotateY: 180 }} animate={{ rotateY: hidden ? 180 : 0 }} transition={{ delay: hidden ? 0 : delay + 0.2, duration: 0.5, type: 'spring', stiffness: 140, damping: 16 }}>
        <div className="absolute inset-0 select-none" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', borderRadius: '8% / 5.8%', background: 'linear-gradient(160deg,#fff,#e2e8f0)', border: '1px solid #cbd5e1', boxShadow: '0 8px 14px -4px rgba(0,0,0,.7)', color: col }}>
          <div className="absolute top-[6%] left-[9%] font-display font-black text-[clamp(13px,3.7vw,21px)]">{idx}</div>
          <div className="absolute inset-0 grid place-items-center font-black text-[clamp(28px,8.5vw,48px)] opacity-90">{c.s}</div>
          <div className="absolute bottom-[6%] right-[9%] font-display font-black text-[clamp(13px,3.7vw,21px)] rotate-180">{idx}</div>
        </div>
        <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', boxShadow: '0 8px 14px -4px rgba(0,0,0,.7)', borderRadius: '8% / 5.8%' }}><CardBack glow={false} /></div>
      </motion.div>
    </motion.div>)
}
export const Hand = ({ cards, seat, skip = 0 }) => (
  <div className={`flex min-h-[calc(var(--card-w,clamp(54px,15vw,84px))*1.4)] items-center justify-center max-w-full ${cards.length ? '' : 'gap-2'}`}>
    {cards.length === 0 ? <><Slot /><Slot /></> : cards.map((c, i) => <PlayingCard key={i} c={c} i={i} overlap={cards.length <= 4 ? 0.24 : cards.length <= 6 ? 0.45 : 0.6} delay={i < 2 && skip === 0 ? i * 0.16 + (seat === 'dealer' ? 0.08 : 0) : Math.max(0, i - Math.max(skip, 2)) * 0.4} />)}
  </div>)
export const FELT = 'radial-gradient(ellipse at 50% 42%, #1b6d5c 0%, #0f4b4b 48%, #0a2535 82%, #08141f 100%)'
/** Hueco vacío de carta (antes de repartir): el tapete no lleva texto, solo la forma de dónde irá cada cosa. */
const Slot = () => <span aria-hidden className="shrink-0 border-2 border-dashed border-white/15" style={{ width: CARD_W, aspectRatio: '410/573', borderRadius: '8% / 5.8%' }} />
/** Total de la mano: solo el número, en una píldora. Reserva su alto aunque no haya total (nada salta al repartir). */
export function TotalBadge({ n, testid }) {
  const bust = n > 21, top = n === 21
  return (
    <div className="h-8 flex items-center justify-center" aria-live="polite">
      {n == null ? null : <motion.span key={n} initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} data-testid={testid} title={bust ? `${n}: te pasas` : `Total ${n}`}
        className={`min-w-[38px] h-7 px-2.5 grid place-items-center rounded-full font-display font-black text-sm tabular-nums border ${bust ? 'bg-red-500/35 border-red-300 text-red-100' : top ? 'bg-amber-300/30 border-amber-200 text-amber-100 shadow-[0_0_14px_#fbbf24aa]' : 'bg-black/40 border-white/25 text-white'}`}>{n}</motion.span>}
    </div>)
}

export const BJ_OUT = { blackjack: ['¡BLACKJACK! 3:2', 'text-amber-300'], win: ['¡Ganas!', 'text-emerald-300'], push: ['Empate: recuperas la apuesta', 'text-neutral-200'], lose: ['Pierdes', 'text-red-300'] }
/** Estado y reglas del blackjack, compartidos por PC y móvil. */
export function useBlackjack({ client, coins, hold, onSettled }) {
  const { bet, add, undo, clear } = useChipBet([25]), [g, setG] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(null), [skip, setSkip] = useState({ d: 0, p: 0 }), [shower, setShower] = useState(0)
  const lock = useRef(false)
  const playing = g?.state === 'playing', shownBet = g ? g.bet : bet
  const run = async (fn) => {
    if (lock.current) return; lock.current = true
    setBusy(true); setErr(null); hold(coins) // el saldo se actualiza junto con la carta, no antes
    try {
      const r = await fn(), pd = g && g.state === 'playing' ? g.dealer.length : 0, pp = g && g.state === 'playing' ? g.player.length : 0
      setSkip({ d: pd, p: pp }); setG(r)
      await wait(CASINO_TIMING.DEAL_MS + Math.max(0, r.dealer.length - Math.max(pd, 2)) * 400)
      if (r.state === 'done') { if (r.net > 0) setShower(Date.now()); onSettled?.() }
    }
    catch (e) { if (e.message === 'round_open') { setErr('Tenías una mano abierta: se ha resuelto al reconectar. Reparte de nuevo.') } else setErr(errText(e)) }
    finally { hold(null); setBusy(false); lock.current = false }
  }
  const won = g?.state === 'done' && g.net > 0
  return { bet, add, undo, clear, g, busy, err, skip, shower, playing, shownBet, run, won }
}

function Blackjack({ client, coins, hold }) {
  const [panelRef, toPanel] = useToPanel()
  const { bet, add, undo, clear, g, busy, err, skip, shower, playing, shownBet, run, won } = useBlackjack({ client, coins, hold, onSettled: () => toPanel(350) }) // móvil: terminada la mano, el scroll vuelve a la apuesta
  return (
    <div className="flex flex-col gap-4 items-center w-full max-w-[1040px]">
      <TutorialGate id="casino_blackjack" />
      <Eyebrow>BLACKJACK · LLEGA A 21</Eyebrow>
      <TableLayout panelRef={panelRef}
        table={
          <Panel className="w-full max-w-[680px]" inner="overflow-hidden" rim={won ? GOLD_RIM : RIM} data-tut="bj-table" data-testid="bj-table">
            <div className="relative px-3 sm:px-6 py-5 sm:py-7 flex flex-col items-center gap-2 min-h-[440px] sm:min-h-[500px]" style={{ background: FELT }}>
              <span aria-hidden className="absolute inset-2.5 sm:inset-3 rounded-[14px] pointer-events-none" style={{ border: '1px solid rgba(253,230,138,.22)', boxShadow: 'inset 0 0 46px rgba(0,0,0,.4)' }} />
              <div aria-hidden className="absolute top-5 right-5 sm:top-7 sm:right-7 w-[30px] sm:w-[36px]" style={{ transform: 'rotate(8deg)' }}><div className="absolute inset-0 translate-x-[3px] -translate-y-[3px] opacity-60"><CardBack glow={false} /></div><CardBack glow={false} /></div>
              {/* crupier (arriba) */}
              <div className="relative flex flex-col items-center gap-1.5 pt-1">
                <Hand cards={g ? g.dealer : []} seat="dealer" skip={skip.d} />
                <TotalBadge n={g ? g.dealerTotal : null} />
              </div>
              <div className="flex-1" />
              {/* jugador (abajo) */}
              <div className="relative flex flex-col items-center gap-1.5">
                <TotalBadge n={g ? g.playerTotal : null} testid="bj-total" />
                <Hand cards={g ? g.player : []} seat="player" skip={skip.p} />
              </div>
              {/* círculo de apuesta con la pila */}
              <div className="relative w-[110px] h-[96px] flex items-end justify-center shrink-0">
                <span aria-hidden className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[96px] h-[46px] rounded-[50%] border-2 border-dashed border-amber-200/30" style={{ boxShadow: 'inset 0 0 16px rgba(0,0,0,.35)' }} />
                {shownBet > 0 && <span className="relative mb-[7px]"><ChipStack amount={shownBet} size={56} max={8} /></span>}
              </div>
            </div>
          </Panel>}
        panel={<>
          {playing ? (
            <div className="flex flex-col items-center gap-3 w-full min-h-[210px]" data-tut="bj-actions">
              <BetSpot amount={g.bet} caption="EN JUEGO" pile={false} />
              <div className="grid grid-cols-2 gap-2.5 w-full">
                <Btn onClick={() => run(() => client.bjAct('hit'))} disabled={busy} variant="go" className="!min-h-[54px] text-lg">Pedir</Btn>
                <Btn onClick={() => run(() => client.bjAct('stand'))} disabled={busy} variant="gold" className="!min-h-[54px] text-lg">Plantarme</Btn>
                <Btn onClick={() => run(() => client.bjAct('double'))} disabled={busy || !g.canDouble || coins < g.bet} variant="danger" className="col-span-2">Doblar ×2</Btn>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 w-full min-h-[210px]" data-tut="bj-actions">
              <BetSpot amount={bet} caption="TU APUESTA" pile={false} />
              <Chips mode="add" onChange={add} limit={coins - bet} disabled={busy} />
              <div className="grid grid-cols-[auto_1fr] gap-2 w-full">
                <Btn onClick={undo} disabled={busy || !bet} aria-label="Quitar la última ficha" className="!px-4 !min-h-[44px]">↶</Btn>
                <Btn onClick={clear} disabled={busy || !bet} className="!min-h-[44px] text-sm">Limpiar</Btn>
              </div>
              <Btn onClick={() => run(() => client.bjDeal(bet))} disabled={busy || bet < BET.MIN || coins < bet} variant="gold" className="w-full !min-h-[56px] text-lg">Repartir · {bet} 🪙</Btn>
            </div>)}
          <div className="min-h-[1.4em] flex items-center"><Msg>{err || (!playing && bet > coins ? 'No tienes monedas suficientes para esa apuesta.' : null)}</Msg></div>
          <div className="min-h-[84px] w-full flex items-center justify-center">
            <AnimatePresence>{g?.state === 'done' && <motion.p key="out" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.3, type: 'spring', stiffness: 260, damping: 16 }} className={`text-center font-display text-2xl font-black ${BJ_OUT[g.outcome][1]}`} role="status" data-testid="bj-outcome">{BJ_OUT[g.outcome][0]}{g.net > 0 ? ` +${g.net} 🪙` : g.net < 0 ? ` ${g.net} 🪙` : ''}</motion.p>}</AnimatePresence>
          </div>
          <p className="text-[11px] text-neutral-400 text-center leading-snug">Blackjack paga {`${BJ.BLACKJACK_PAYS * 2}:2`} · el dealer se planta con {BJ.DEALER_STANDS} · doblar con {BJ.DOUBLE_ON.join(', ')}</p>
        </>} />
      {shower ? <CoinShower key={shower} /> : null}
    </div>)
}

// ═════════════════════════════ APUESTAS A COMBATES ═════════════════════════════
const faceOf = (f) => PREVIEW_CARDS.get(f.id) || { ...f, kind: 'creature', image: null }
const STYLE_ICON = { agresiva: '🔥', equilibrada: '⚖️', cautelosa: '🛡' }
const hpColor = (p) => (p > 50 ? '#34d399' : p > 25 ? '#fbbf24' : '#ef4444')
export function Fighter({ f, side, hp, pick, onPick, state, floating, disabled, fav, width }) {
  const pct = Math.max(0, Math.round((hp / f.hp) * 100)), color = TYPES[f.type]?.color ?? '#9ca3af'
  const hit = floating && floating.kind !== 'guard'
  return (
    <div className="flex flex-col items-center gap-2 min-w-0 w-[clamp(96px,32vw,200px)]" style={width ? { width } : undefined}>
      <div className="relative w-full">
        <motion.div key={floating?.k ?? 'idle'} animate={floating ? { x: floating.kind === 'guard' ? [0, 0] : [0, side === 'a' ? 12 : -12, -8, 6, 0], scale: floating.kind === 'crit' ? [1, 1.06, 1] : 1 } : { x: 0 }} transition={{ duration: 0.4 }}
          className={`relative rounded-xl transition-[filter,opacity,box-shadow] duration-500 ${state === 'lost' ? 'opacity-45 grayscale' : ''}`}
          style={{ boxShadow: state === 'won' ? '0 0 36px 6px #fbbf24aa' : pick ? '0 0 0 3px #fbbf24, 0 0 26px #fbbf2499' : `0 0 22px -2px ${color}88` }}>
          <Card card={faceOf(f)} glow={false} />
          <AnimatePresence>{hit && <motion.div key={floating.k} aria-hidden className="absolute inset-0 rounded-xl pointer-events-none" style={{ background: floating.kind === 'crit' ? 'rgba(251,191,36,.55)' : 'rgba(239,68,68,.5)' }} initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} transition={{ duration: 0.5 }} />}</AnimatePresence>
          {floating?.kind === 'crit' && <AbilityAura key={floating.k} color="#fbbf24" name="CRÍTICO" />}
          {floating?.kind === 'guard' && <AbilityAura key={floating.k} color="#38bdf8" />}
        </motion.div>
        <AnimatePresence>{floating && <motion.span key={floating.k} initial={{ opacity: 1, y: 0, scale: 0.7 }} animate={{ opacity: 0, y: -56, scale: floating.kind === 'crit' ? 1.5 : 1.1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }} className={`absolute left-1/2 -translate-x-1/2 top-1/3 font-display font-black text-3xl pointer-events-none ${floating.kind === 'crit' ? 'text-amber-300' : floating.kind === 'guard' ? 'text-sky-300' : 'text-red-400'}`} style={{ textShadow: '0 2px 0 #000, 0 0 12px #000' }}>{floating.kind === 'guard' ? '🛡' : `-${floating.dmg}${floating.kind === 'crit' ? '!' : ''}`}</motion.span>}</AnimatePresence>
        {pick && !state && <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-amber-300 text-black text-[10px] font-display font-bold whitespace-nowrap shadow-[0_0_12px_#fbbf24]">★ TU ELECCIÓN</span>}
        {fav && !state && !pick && <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-sky-400 text-black text-[10px] font-display font-bold whitespace-nowrap shadow-[0_0_12px_#38bdf8]">FAVORITO</span>}
        <AnimatePresence>{state === 'won' && <motion.span initial={{ scale: 0, y: 10, rotate: -20 }} animate={{ scale: 1, y: 0, rotate: -8 }} transition={{ type: 'spring', stiffness: 300, damping: 12 }} className="absolute -top-5 left-1/2 -translate-x-1/2 text-4xl drop-shadow-[0_0_10px_#fbbf24]" aria-hidden>👑</motion.span>}</AnimatePresence>
        {state === 'lost' && <motion.span initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="absolute inset-0 grid place-items-center font-display font-black text-4xl text-red-400 -rotate-12 pointer-events-none" style={{ textShadow: '0 2px 0 #000, 0 0 14px #000' }} aria-hidden>K.O.</motion.span>}
      </div>
      <div className="w-full">
        <div className="relative h-3.5 rounded-full bg-black/60 overflow-hidden border border-white/20" role="progressbar" aria-valuenow={hp} aria-valuemax={f.hp} aria-label={`Vida de ${f.name}`}>
          <div className="absolute inset-y-0 left-0 bg-white/60" style={{ width: `${pct}%`, transition: 'width .9s ease .3s' }} />
          <div className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, background: `linear-gradient(180deg, ${hpColor(pct)}, ${hpColor(pct)}cc)`, boxShadow: `0 0 10px ${hpColor(pct)}`, transition: 'width .35s ease, background .3s' }} />
        </div>
        <p className="text-right text-[10px] font-display tabular-nums text-neutral-400 mt-0.5">{Math.max(0, hp)} / {f.hp}</p>
      </div>
      <p className="text-center leading-tight"><b className="font-display text-sm break-words">{f.name}</b><br /><span className="chip bg-white/10 text-neutral-300 mt-1">{STYLE_ICON[f.style] || '🤖'} IA {f.style}</span></p>
      <button type="button" data-tut="fight-odds" disabled={disabled} onClick={onPick} aria-pressed={pick} aria-label={`Apostar por ${f.name}, cuota ${fmtOdds(f.odds)}`}
        className={`min-h-[48px] w-full rounded-xl font-display font-black text-lg border-2 transition-all active:scale-95 leading-none ${pick ? 'text-black border-amber-100 shadow-[0_0_20px_#fbbf24aa]' : 'bg-white/10 border-white/25 text-amber-200 hover:bg-white/20'} disabled:opacity-60 disabled:cursor-not-allowed`} style={pick ? { background: GOLD_BTN } : undefined}>
        <span className="block text-[9px] tracking-[.25em] opacity-70 mb-0.5 font-bold">CUOTA</span>{fmtOdds(f.odds)}</button>
    </div>)
}

/** Estado y reglas de las apuestas a combates, compartidos por PC y móvil. */
export function useFights({ client, coins, hold, onSettled }) {
  const [m, setM] = useState(null), [side, setSide] = useState(null), { bet, add, undo, clear } = useChipBet([25]), [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const [hp, setHp] = useState({ a: 0, b: 0 }), [res, setRes] = useState(null), [fx, setFx] = useState(null), [shower, setShower] = useState(0), alive = useRef(true), lock = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const load = async () => { if (lock.current) return; lock.current = true; setBusy(true); setErr(null); setRes(null); setSide(null); setFx(null); try { const n = await client.newMatch(); setM(n); setHp({ a: n.a.hp, b: n.b.hp }) } catch (e) { setErr(errText(e)) } finally { setBusy(false); lock.current = false } }
  useEffect(() => { load() }, []) // eslint-disable-line
  const fight = async () => {
    if (lock.current) return; lock.current = true
    setBusy(true); setErr(null); hold(coins - bet)
    try {
      const r = await client.betMatch(m.matchId, side, bet)
      for (const [k, e] of r.events.entries()) { if (!alive.current) return; setHp({ a: e.a, b: e.b }); setFx({ k, who: e.kind === 'guard' ? e.who : e.who === 'a' ? 'b' : 'a', kind: e.kind, dmg: e.dmg }); await wait(CASINO_TIMING.HIT_MS) } // el golpe lo recibe el OTRO
      setFx(null); setRes(r); if (r.won) setShower(Date.now()); onSettled?.()
    } catch (e) { setErr(errText(e)) } finally { hold(null); setBusy(false); lock.current = false }
  }
  const over = !!res, stateOf = (s) => (!over ? null : res.winner === s ? 'won' : 'lost'), favSide = m && m.a.odds <= m.b.odds ? 'a' : 'b'
  return { m, side, setSide, bet, add, undo, clear, busy, err, hp, res, fx, shower, load, fight, over, stateOf, favSide }
}

function Fights({ client, coins, hold }) {
  const [panelRef, toPanel] = useToPanel()
  const { m, side, setSide, bet, add, undo, clear, busy, err, hp, res, fx, shower, load, fight, over, stateOf, favSide } = useFights({ client, coins, hold, onSettled: () => toPanel(300) }) // móvil: el scroll vuelve a la apuesta
  if (!m) return <div className="text-neutral-300 flex items-center gap-3" role="status"><motion.span className="inline-block w-5 h-5 rounded-full border-2 border-neon border-t-transparent" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }} />{err || 'Buscando combate…'}</div>
  return (
    <div className="flex flex-col gap-4 items-center w-full max-w-[1060px]">
      <TutorialGate id="casino_fights" />
      <Eyebrow>COMBATE DE EXHIBICIÓN · IA CONTRA IA</Eyebrow>
      <TableLayout panelRef={panelRef}
        table={
          <Panel className="w-full max-w-[760px]" inner="overflow-hidden" data-testid="fight-arena">
          <div className="relative pt-9 pb-4 px-2" style={{ background: 'radial-gradient(ellipse at 50% 0%, #1f2356 0%, #0f1233 55%, #080918 100%)' }}>
            <div aria-hidden className="absolute inset-x-0 bottom-0 h-[55%] pointer-events-none" style={{ background: 'repeating-linear-gradient(0deg, rgba(127,245,255,.08) 0 1px, transparent 1px 32px), repeating-linear-gradient(90deg, rgba(127,245,255,.08) 0 1px, transparent 1px 32px)', WebkitMaskImage: 'linear-gradient(0deg, #000 10%, transparent)', maskImage: 'linear-gradient(0deg, #000 10%, transparent)' }} />
            <div aria-hidden className="absolute left-0 top-[5%] w-[55%] h-[70%] pointer-events-none" style={{ background: 'radial-gradient(ellipse at center, rgba(127,245,255,.2), transparent 68%)' }} />
            <div aria-hidden className="absolute right-0 top-[5%] w-[55%] h-[70%] pointer-events-none" style={{ background: 'radial-gradient(ellipse at center, rgba(239,68,68,.22), transparent 68%)' }} />
            <div className="relative flex items-start justify-center gap-[clamp(4px,3vw,36px)] w-full">
              <Fighter f={m.a} side="a" hp={hp.a} pick={side === 'a'} onPick={() => setSide('a')} state={stateOf('a')} floating={fx?.who === 'a' ? fx : null} disabled={busy || over} fav={favSide === 'a'} />
              <div className="self-center pt-6 relative">
                <motion.div animate={busy && !over ? { scale: [1, 1.15, 1] } : { scale: 1 }} transition={{ repeat: busy && !over ? Infinity : 0, duration: 0.9 }} className="font-display text-3xl sm:text-5xl font-black italic text-white" style={{ textShadow: '-3px 0 #7ff5ff, 3px 0 #ef4444, 0 0 24px rgba(168,85,247,.9)' }}>VS</motion.div>
              </div>
              <Fighter f={m.b} side="b" hp={hp.b} pick={side === 'b'} onPick={() => setSide('b')} state={stateOf('b')} floating={fx?.who === 'b' ? fx : null} disabled={busy || over} fav={favSide === 'b'} />
            </div>
          </div>
          </Panel>}
        panel={<>
          <div className="min-h-[300px] w-full flex items-center justify-center">
            {!over ? (
              <div className="flex flex-col items-center gap-3 w-full" data-tut="fight-bet">
                <BetSpot amount={bet} caption="TU APUESTA" />
                <Chips mode="add" onChange={add} limit={coins - bet} disabled={busy} />
                <div className="grid grid-cols-[auto_1fr] gap-2 w-full">
                  <Btn onClick={undo} disabled={busy || !bet} aria-label="Quitar la última ficha" className="!px-4 !min-h-[44px]">↶</Btn>
                  <Btn onClick={clear} disabled={busy || !bet} className="!min-h-[44px] text-sm">Limpiar</Btn>
                </div>
                <Btn onClick={fight} disabled={busy || !side || bet < BET.MIN || coins < bet} variant="gold" className="w-full !min-h-[56px] text-base leading-tight py-2">{side ? `Apostar ${bet} 🪙 por ${(side === 'a' ? m.a : m.b).name}` : 'Elige a tu favorito'}</Btn>
                <p className="text-xs text-neutral-300 min-h-[1.2em] text-center">{side ? <>Si gana pagas {bet} y recibes <b className="text-amber-200">{Math.floor(bet * (side === 'a' ? m.a : m.b).odds)} 🪙</b></> : null}</p>
              </div>
            ) : (
              <motion.div initial={{ opacity: 0, scale: 0.8, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 240, damping: 18 }} className="text-center flex flex-col items-center gap-3 w-full" role="status" data-testid="fight-result">
                <p className="font-display text-2xl font-black">{res.won ? <span className="text-emerald-300">¡Aciertas! +{res.net} 🪙</span> : <span className="text-red-300">Pierdes {res.bet} 🪙</span>}</p>
                <Btn onClick={load} disabled={busy} variant="go" className="w-full !min-h-[54px] text-lg">Otro combate ▶</Btn>
              </motion.div>)}
          </div>
          <div className="min-h-[1.4em] flex items-center"><Msg>{err || (!over && bet > coins ? 'No tienes monedas suficientes para esa apuesta.' : null)}</Msg></div>
        </>} />
      {shower ? <CoinShower key={shower} /> : null}
    </div>)
}

// ═════════════════════════════ PANTALLA ═════════════════════════════
const MODES = [
  { id: 'roulette', icon: '🎡', title: 'Ruleta', sub: 'Ruleta europea: del 0 al 36, un solo cero.', tag: 'Pleno ×36', accent: '#a855f7', img: imgRoulette },
  { id: 'fights', icon: '⚔️', title: 'Apuestas', sub: 'Dos luchadores, dos IAs. Apuesta por quién gana.', tag: 'Cuotas en vivo', accent: '#ef4444', img: imgRooster },
  { id: 'blackjack', icon: '🃏', title: 'Blackjack', sub: 'Llega a 21 sin pasarte.', tag: `Paga ${BJ.BLACKJACK_PAYS * 2}:2`, accent: '#7ff5ff', img: imgBlackjack },
]
const DUST = Array.from({ length: 16 }, (_, i) => ({ i, x: rnd(i, 21) * 100, s: 2 + rnd(i, 22) * 3, t: 16 + rnd(i, 23) * 16, d: -rnd(i, 24) * 20, dx: `${(rnd(i, 25) - 0.5) * 120}px` }))
/** Fondo de la sala: el mismo ambiente del tablero (azul noche, halos cian/rojo de turno, suelo con rejilla) y polvo dorado. */
const Ambient = () => (
  <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
    <div className="absolute left-[-10%] top-[-6%] w-[70%] h-[50%]" style={{ background: 'radial-gradient(ellipse at center, rgba(127,245,255,.16), transparent 68%)' }} />
    <div className="absolute right-[-10%] top-[10%] w-[60%] h-[45%]" style={{ background: 'radial-gradient(ellipse at center, rgba(168,85,247,.18), transparent 68%)' }} />
    <div className="absolute inset-x-0 bottom-0 h-[70%] opacity-60"><div className="floor" /></div>
    <div className="absolute left-1/2 -translate-x-1/2 bottom-[-4%] w-[80%] h-40" style={{ background: 'radial-gradient(ellipse at center, rgba(239,68,68,.2), transparent 68%)' }} />
    {DUST.map((p) => <span key={p.i} className="dust" style={{ left: `${p.x}%`, width: p.s, height: p.s, background: '#fde68a', opacity: 0.5, boxShadow: '0 0 6px #fbbf24', animationDuration: `${p.t}s`, animationDelay: `${p.d}s`, '--dx': p.dx, '--o': 0.5 }} />)}
  </div>)

/**
 * Encaja el contenido de la mesa en el espacio libre. REGLAS (v25, antes encogía también en móvil y dejaba todo ilegible/descentrado):
 *   · ANCHO: nunca se resuelve con `scale`; lo resuelve el CSS (cada mesa es fluida y lo que es más ancho que la pantalla —el tapete de la ruleta— hace scroll
 *     horizontal DENTRO de su panel). Así la página nunca se desborda por los lados.
 *   · ALTO en pantallas anchas (≥ FIT_MIN_WIDTH, p. ej. portátil): si no cabe, se reduce con `transform: scale` (nunca se agranda, mínimo FIT_MIN_SCALE) para jugar sin scroll.
 *   · ALTO en móvil/estrecho (< FIT_MIN_WIDTH): NO se encoge; la mesa mantiene su tamaño real (botones tocables) y la zona central se desplaza en vertical.
 * Se recalcula al cambiar la ventana o el contenido. Si ni con el mínimo cabe, deja scroll.
 */
export const FIT_MIN_SCALE = 0.4
export const FIT_MIN_WIDTH = 768
function FitStage({ children, className = '' }) {
  const box = useRef(null), inner = useRef(null), [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const b = box.current, i = inner.current; if (!b || !i) return
    const calc = () => {
      const nh = Math.max(i.scrollHeight, i.offsetHeight) // tamaño natural: no lo altera el transform
      if (!nh || !b.clientHeight || b.clientWidth < FIT_MIN_WIDTH) return setScale(1)
      const s = Math.max(FIT_MIN_SCALE, Math.min(1, b.clientHeight / nh))
      setScale((o) => (Math.abs(o - s) < 0.002 ? o : s))
    }
    calc()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(calc) : null
    ro?.observe(b); ro?.observe(i); window.addEventListener('resize', calc)
    return () => { ro?.disconnect(); window.removeEventListener('resize', calc) }
  }, [])
  const shrunk = scale < 1 && scale > FIT_MIN_SCALE // ya cabe gracias al escalado: sin scroll (el layout conserva su alto natural y mostraría una barra de más)
  return (
    <main ref={box} className="relative z-10 flex-1 min-h-0 overflow-x-hidden overscroll-contain" style={{ overflowY: shrunk ? 'hidden' : 'auto', WebkitOverflowScrolling: 'touch', scrollbarGutter: 'stable' }} data-testid="casino-stage" data-scale={scale.toFixed(2)}>
      <div ref={inner} className={`${className} pb-6`} style={{ transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: 'top center' }}>{children}</div>
    </main>)
}

export { CASINO_ICON }
/**
 * `views` (opcional): { roulette, blackjack, fights } sustituye el INTERIOR de las mesas por vistas a pantalla fija (lo usa MobileApp).
 * `renderShop(open, onClose)` (opcional): pinta la Tienda de la plataforma; con él, el saldo del casino la abre.
 * El menú de mesas es el mismo en PC y móvil.
 */
export default function Casino({ onExit, startAt = null, views = null, renderShop = null }) {
  const { client, profile } = useServer()
  const [mode, setMode] = useState(startAt), [hold, setHold] = useState(null), [shop, setShop] = useState(false)
  const coins = profile?.coins ?? 0, shown = hold ?? coins
  const View = { roulette: Roulette, blackjack: Blackjack, fights: Fights }[mode]
  const Compact = views?.[mode]
  return (
    <div className="fixed inset-0 flex flex-col text-white overflow-hidden select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none]" style={{ background: 'radial-gradient(ellipse at 50% -10%, #1a1b3a 0%, #0a0a16 55%, #05050a 100%)', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <Ambient />
      <TutorialGate id="casino" when={!mode} />
      <header className={`relative z-10 shrink-0 ${Compact ? 'h-14' : 'h-16'} px-3 sm:px-6 flex items-center justify-between gap-3 border-b border-white/10 bg-black/40 backdrop-blur-sm`}>
        <button type="button" onClick={() => (mode ? setMode(null) : onExit())} data-hit="casino-back" className="px-3 sm:px-4 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 font-display font-bold whitespace-nowrap transition-colors">← {mode ? 'Mesas' : 'Volver'}</button>
        <h1 className="font-display text-[clamp(13px,3.6vw,26px)] font-black tracking-[.06em] sm:tracking-[.2em] uppercase text-center text-transparent bg-clip-text min-w-0 truncate" style={{ backgroundImage: 'linear-gradient(90deg,#fde68a,#fff 50%,#fbbf24)', filter: 'drop-shadow(0 0 10px rgba(251,191,36,.45))' }}><span className="max-sm:hidden">{CASINO_ICON} </span>{CASINO_NAME}</h1>
        <Balance n={shown} onClick={renderShop ? () => setShop(true) : undefined} disabled={hold !== null} />
      </header>
      {Compact ? (
        <main className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden w-full max-w-[480px] mx-auto" data-testid="casino-compact">
          <Compact client={client} coins={coins} hold={setHold} />
        </main>
      ) : <FitStage className="w-full max-w-[1100px] mx-auto px-3 py-3 flex flex-col items-center gap-3">
        <div className="contents">
          <AnimatePresence mode="wait">
            {!mode ? (
              <motion.div key="menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -10 }} className="w-full max-w-[820px] flex flex-col gap-4 pt-2" data-tut="casino-modes">
                <div className="grid grid-cols-1 min-[560px]:grid-cols-3 gap-3 sm:gap-4 w-full">
                  {MODES.map((x, i) => (
                    <motion.button key={x.id} type="button" onClick={() => setMode(x.id)} data-hit={`casino-${x.id}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.09, type: 'spring', stiffness: 220, damping: 20 }} whileHover={{ y: -4, scale: 1.02 }} whileTap={{ scale: 0.97 }}
                      className="group relative isolate overflow-hidden text-left rounded-2xl w-full aspect-[16/8] min-[560px]:aspect-[3/4] border-2 border-white/25" style={{ background: x.accent, boxShadow: `0 14px 34px -14px ${x.accent}` }}>
                      {/* Imagen monocroma (tonos 62–100 %): multiply sobre el color de la card → el color de la card un poco más oscuro, sin negro; desplazada abajo-izquierda */}
                      <img src={x.img} alt="" aria-hidden draggable={false} className="absolute pointer-events-none select-none object-contain transition-transform duration-500 group-hover:scale-110 left-[-8%] top-[22%] h-[118%] min-[560px]:left-[-20%] min-[560px]:top-[16%] min-[560px]:h-auto min-[560px]:w-[112%] min-[560px]:max-w-none" style={{ mixBlendMode: 'multiply', filter: 'grayscale(1)', opacity: 0.85 }} />
                      <span aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.65) 100%)' }} />
                      <span className="absolute inset-x-0 bottom-0 p-3 sm:p-4 flex flex-col gap-1">
                        <span className="chip self-start font-display tracking-wider" style={{ background: 'rgba(0,0,0,.45)', color: '#fff', border: '1px solid rgba(255,255,255,.4)' }}>{x.tag}</span>
                        <span className="block font-display text-2xl font-black tracking-wider text-white" style={{ textShadow: '0 2px 6px #000a' }}>{x.title}</span>
                        <span className="block text-xs sm:text-sm text-white/90 leading-snug" style={{ textShadow: '0 1px 4px #000a' }}>{x.sub}</span>
                      </span>
                    </motion.button>))}
                </div>
                <p className="text-xs text-neutral-400 text-center mt-1">Apuesta mínima {BET.MIN} 🪙, sin máximo. La casa siempre tiene algo de ventaja: juega con cabeza.</p>
              </motion.div>
            ) : (
              <motion.div key={mode} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="w-full flex flex-col items-center">
                <View client={client} coins={coins} hold={setHold} />
              </motion.div>)}
          </AnimatePresence>
        </div>
      </FitStage>}
      {renderShop?.(shop, () => setShop(false))}
    </div>)
}
