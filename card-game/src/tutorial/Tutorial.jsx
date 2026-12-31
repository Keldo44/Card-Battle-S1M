import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { CAST, TUTORIALS } from './tutorials.js'
import { CATALOG } from '../data/deck.js'
import { useServer } from '../net/useServer.js'
import { Z } from '../ui/layers.js'

// ─────────────────────────────────────────────────────────────────────────────
// MOTOR DE TUTORIALES (PC y móvil: un único componente). Los TEXTOS están en tutoriales.txt (ahí se explica el formato); aquí solo se dibujan.
//   · <TutorialGate id="casino" />  → se monta en la página: si esta cuenta aún no ha visto `id`, lanza el tutorial y al acabar/saltar lo marca como visto.
//   · TODO ocurre en una capa superficial (portal en <body>): la página de debajo NO se mueve, NO se deforma y NO se toca (solo se desenfoca/oscurece visualmente).
//       - Nunca hace scroll ni cambia estilos de la página: solo LEE la posición del elemento señalado.
//       - El punto señalado se marca con un borde que brilla (pulsa) justo encima del elemento; no deja pasar clics.
//       - Una capa a pantalla completa (blur + oscurecido, para centrar el foco en el texto) evita que un clic accidental actúe sobre la página: cada clic solo avanza el diálogo.
//       - EL ELEMENTO SEÑALADO SE VE NÍTIDO: el velo se compone de 4 paneles alrededor del marcador (arriba, abajo, izquierda, derecha), así que justo dentro del marcador no hay blur ni oscurecido.
//         (Son 4 rectángulos y no un clip-path/máscara: funciona igual en todos los navegadores y no depende de la forma del elemento.)
//   · Retratos: src/tutorial_imgs/<clave>.* → imagen de la carta del personaje → emoji.
//   · Solo se pinta UN personaje a la vez, siempre pegado al bocadillo: en una conversación, el primero en hablar va a la IZQUIERDA del bocadillo y el segundo a la DERECHA
//     (lo decide el flex-start / flex-end del contenedor padre de la fila). Con un solo personaje: a la izquierda.
//   · En móvil es igual (personaje JUNTO al bocadillo, nunca detrás), pero la carta es grande: 40vw. Un solo personaje → a la izquierda por defecto (flex-start); en conversación, el 1º a la izquierda y el 2º a la derecha (flex-end).
// ─────────────────────────────────────────────────────────────────────────────
export const TUTORIAL_UI = { TYPE_MS: 18, PAD: 6, POLL_MS: 120, GLOW: '#fbbf24' } // ms por letra · margen del marcador · sondeo de posición · color del brillo

/** true en vista móvil (mismo corte que el resto de la UI responsive: < sm). Reactivo a cambios de tamaño/orientación. */
const hasMM = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
function useIsMobileLayout() {
  const [m, setM] = useState(() => (hasMM() ? window.matchMedia('(max-width: 639px)').matches : false))
  useEffect(() => {
    if (!hasMM()) return
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setM(mq.matches)
    mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on)
    return () => (mq.removeEventListener ? mq.removeEventListener('change', on) : mq.removeListener(on))
  }, [])
  return m
}

const IMGS = import.meta.glob('../tutorial_imgs/*.{png,webp,jpg,jpeg,svg,gif}', { eager: true, query: '?url', import: 'default' })
const IMG_BY_NAME = Object.fromEntries(Object.entries(IMGS).map(([p, u]) => [p.split('/').pop().replace(/\.[^.]+$/, ''), u]))
export const portraitOf = (who) => { const c = CAST[who]; if (!c) return null; return IMG_BY_NAME[c.portrait] || (c.card && CATALOG.get(c.card)?.image) || null }

/** Rectángulo del elemento señalado, sondeado (la página puede animarse o tardar en pintarse). Solo LEE: no hace scroll ni toca el elemento.
 *  Devuelve null si no existe o está fuera de la pantalla (entonces simplemente no se dibuja marcador). */
function useTargetRect(selector) {
  const [rect, setRect] = useState(null)
  useLayoutEffect(() => {
    setRect(null); if (!selector) return
    let stop = false
    const read = () => {
      if (stop) return
      const el = document.querySelector(selector)
      let next = null
      if (el) {
        const r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight
        const visible = (r.width || r.height) && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh
        if (visible) { const br = getComputedStyle(el).borderRadius || '0'; next = { x: r.x, y: r.y, w: r.width, h: r.height, br: br.includes('%') ? '50%' : `${(parseFloat(br) || 0) + TUTORIAL_UI.PAD}px` } }
      }
      setRect((o) => (o === next || (o && next && o.x === next.x && o.y === next.y && o.w === next.w && o.h === next.h && o.br === next.br) ? o : next))
    }
    read(); const iv = setInterval(read, TUTORIAL_UI.POLL_MS)
    return () => { stop = true; clearInterval(iv) }
  }, [selector])
  return rect
}

/** Marcador luminoso: un borde que pulsa sobre el elemento. No captura clics y no ocupa sitio en la página. */
function Marker({ rect }) {
  const calm = useReducedMotion(), P = TUTORIAL_UI.PAD, g = TUTORIAL_UI.GLOW
  return (
    <motion.div data-testid="tutorial-marker" aria-hidden className="fixed pointer-events-none"
      style={{ left: rect.x - P, top: rect.y - P, width: rect.w + P * 2, height: rect.h + P * 2, borderRadius: rect.br, border: `2px solid ${g}`, zIndex: Z.tutorial }}
      initial={{ opacity: 0 }}
      animate={calm ? { opacity: 1, boxShadow: `0 0 14px 3px ${g}aa` } : { opacity: 1, boxShadow: [`0 0 8px 1px ${g}88, inset 0 0 8px 0 ${g}55`, `0 0 26px 7px ${g}dd, inset 0 0 16px 2px ${g}88`, `0 0 8px 1px ${g}88, inset 0 0 8px 0 ${g}55`] }}
      transition={calm ? { duration: 0.2 } : { opacity: { duration: 0.2 }, boxShadow: { duration: 1.4, repeat: Infinity, ease: 'easeInOut' } }} />)
}

/** Retrato de un personaje (imagen de su carta o emoji). Solo se monta mientras es quien habla: entra/sale animado por el padre. */
function Portrait({ who, side, solo, mobile }) {
  const c = CAST[who] || { name: '', emoji: '🙂' }, img = portraitOf(who)
  return (
    <motion.div initial={{ opacity: 0, x: side === 'right' ? 16 : -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="shrink-0"><div data-testid={solo ? 'tutorial-portrait' : `tutorial-portrait-${side}`} data-active="true" aria-label={c.name}
      className={`shrink-0 ${mobile ? 'w-[40vw]' : 'w-[clamp(84px,18vw,170px)]'} aspect-[410/573] rounded-2xl overflow-hidden border-2 bg-slate-900 grid place-items-center`}
      style={{ borderColor: 'rgba(252,211,77,.85)', boxShadow: '0 0 30px #fbbf2466' }}>
      {img ? <img src={img} alt={c.name} draggable={false} className="w-full h-full object-cover" /> : <span className={mobile ? 'text-[16vw]' : 'text-[clamp(44px,9vw,84px)]'} aria-hidden>{c.emoji}</span>}
    </div></motion.div>)
}

/**
 * Velo del tutorial. Sin punto señalado: una sola capa a pantalla completa. Con punto señalado: 4 paneles alrededor del marcador, de modo que el
 * hueco (el elemento señalado + su margen PAD) NO tiene blur ni oscurecido y se ve tal cual. Los clics los absorbe la capa raíz del tutorial.
 */
const VEIL = { position: 'absolute', background: 'rgba(5,6,12,.45)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)', transition: 'top .2s ease-out, left .2s ease-out, right .2s ease-out, bottom .2s ease-out, width .2s ease-out, height .2s ease-out' }
function Veil({ rect }) {
  if (!rect) return <div data-testid="tutorial-veil" aria-hidden className="absolute inset-0" style={VEIL} />
  const P = TUTORIAL_UI.PAD, vw = window.innerWidth, vh = window.innerHeight
  const x0 = Math.max(0, rect.x - P), y0 = Math.max(0, rect.y - P), x1 = Math.min(vw, rect.x + rect.w + P), y1 = Math.min(vh, rect.y + rect.h + P)
  const panels = [
    ['top', { left: 0, right: 0, top: 0, height: y0 }],
    ['bottom', { left: 0, right: 0, top: y1, bottom: 0 }],
    ['left', { left: 0, top: y0, width: x0, height: y1 - y0 }],
    ['right', { left: x1, right: 0, top: y0, height: y1 - y0 }],
  ]
  return <div aria-hidden>{panels.map(([k, pos]) => <div key={k} data-testid="tutorial-veil" data-veil={k} style={{ ...VEIL, ...pos }} />)}</div>
}

/** Los dos interlocutores de una página con CONVERSACIÓN (≥ 2 personajes distintos hablando): el primero en hablar a la izquierda y el segundo a la derecha. null si habla uno solo. */
/**
 * Conversación: según aparecen por primera vez, cada personaje va alternando de lado (1º izquierda, 2º derecha, 3º izquierda…)
 * y ESE lado se le respeta durante todo el tutorial (si un personaje de los que ya hablaron vuelve a hablar, repite su mismo lado).
 * Con 2 personajes es, como siempre, uno a cada lado; con 3 o más, varios pueden compartir lado (nunca a la vez: solo habla uno).
 */
export function conversationOf(steps) {
  const order = []; for (const st of steps) if (st?.who && !order.includes(st.who)) order.push(st.who)
  if (order.length < 2) return null
  const sideOf = {}; order.forEach((who, k) => { sideOf[who] = k % 2 === 0 ? 'left' : 'right' })
  return { sideOf, all: order }
}

export function Tutorial({ id, onDone }) {
  const steps = TUTORIALS[id]?.steps || []
  const [i, setI] = useState(0), [shown, setShown] = useState(0)
  const step = steps[i], text = step?.text || ''
  const rect = useTargetRect(step?.spot)
  const done = shown >= text.length
  const finish = useCallback(() => onDone?.(), [onDone])
  const next = useCallback(() => { i + 1 < steps.length ? setI(i + 1) : finish() }, [i, steps.length, finish])

  useEffect(() => { setShown(0) }, [i, text])
  useEffect(() => { if (shown >= text.length) return; const t = setTimeout(() => setShown((n) => n + 1), TUTORIAL_UI.TYPE_MS); return () => clearTimeout(t) }, [shown, text])

  // Clic en cualquier parte: termina de escribir; si ya está escrito, avanza.
  const tap = useCallback(() => { if (!done) return setShown(text.length); next() }, [done, text, next])
  useEffect(() => { const on = (e) => { if (e.key === 'Escape') finish(); else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap() } }; window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true) }, [tap, finish])

  const who = CAST[step?.who] || Object.values(CAST)[0] || { name: '', emoji: '🙂' }
  const talk = conversationOf(steps) // conversación entre dos personajes: uno a cada lado de la pantalla
  const mobile = useIsMobileLayout()
  if (!step) return null
  const bottom = !rect || rect.y + rect.h / 2 < window.innerHeight * 0.55 // el cuadro de diálogo va abajo salvo que lo señalado esté abajo

  const side = talk ? talk.sideOf[step.who] : 'left' // conversación: según quién hable · un solo personaje: a la izquierda por defecto
  const justify = side === 'right' ? 'justify-end' : 'justify-start'  // flex-start / flex-end del contenedor padre de la fila
  const bubble = (
    <div className={`relative flex-1 w-full min-w-0 rounded-2xl border border-white/20 bg-slate-950/95 ${mobile ? 'px-3 py-2.5' : 'px-4 py-3'} shadow-2xl ${talk && !mobile ? 'max-w-[760px]' : ''}`}>
      <p className={`font-display font-bold text-amber-300 text-sm tracking-wide ${side === 'right' && !mobile ? 'text-right' : ''}`}>{who.name}</p>
      <p className={`${mobile ? 'text-[14px]' : 'text-[clamp(14px,2.1vw,19px)]'} leading-snug text-white min-h-[3.2em]`} aria-live="polite"><span data-testid="tutorial-text">{text.slice(0, shown)}</span><span className="opacity-0" aria-hidden>{text.slice(shown)}</span></p>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-neutral-400">
        <span aria-hidden>{done ? 'Toca para continuar ▶' : '\u00a0'}</span>
        <span className="tabular-nums">{i + 1}/{steps.length} · <button type="button" onClick={(e) => { e.stopPropagation(); finish() }} className="underline underline-offset-2 hover:text-white" data-testid="tutorial-skip">Saltar tutorial</button></span>
      </div>
    </div>)

  return createPortal(
    // Capa a pantalla completa: absorbe los clics (nunca toca ni desplaza la página de debajo). El desenfoque/oscurecido lo pone <Veil/>, que deja SIN filtro el elemento señalado.
    <div role="dialog" aria-label={`Tutorial: ${who.name}`} data-testid="tutorial" className="fixed inset-0" style={{ zIndex: Z.tutorial, touchAction: 'manipulation' }} onClick={tap}>
      <Veil rect={rect} />
      {rect && <Marker key={step.spot} rect={rect} />}

      <motion.div key={i} initial={{ opacity: 0, y: bottom ? 30 : -30 }} animate={{ opacity: 1, y: 0 }} className="fixed left-0 right-0 flex justify-center px-3" style={{ zIndex: Z.tutorial + 1, [bottom ? 'bottom' : 'top']: 'max(12px, env(safe-area-inset-' + (bottom ? 'bottom' : 'top') + '))' }}>
        {/*
          Fila PADRE: su justify-content (flex-start | flex-end) coloca al personaje y su bocadillo a la izquierda o a la derecha de la pantalla; el personaje SIEMPRE va junto al bocadillo.
          · habla el de la izquierda (o el único) → [retrato][bocadillo], justify-start · habla el de la derecha → [bocadillo][retrato], justify-end.
          · Móvil: igual, con el retrato a 40vw. PC con un solo personaje: centrado.
        */}
        <div className={`w-full ${talk ? 'max-w-[1400px]' : 'max-w-[860px]'} flex items-end ${mobile ? 'gap-2' : 'gap-3'} ${talk || mobile ? justify : 'justify-center'}`} data-testid={talk ? 'tutorial-conversation' : undefined} data-side={side} onClick={(e) => { e.stopPropagation(); tap() }}>
          {side !== 'right' && (talk ? <Portrait key={step.who} who={step.who} side="left" mobile={mobile} /> : <Portrait who={step.who} solo mobile={mobile} />)}
          {bubble}
          {side === 'right' && <Portrait key={step.who} who={step.who} side="right" mobile={mobile} />}
        </div>
      </motion.div>
    </div>, document.body)
}

/** Lanza el tutorial `id` la primera vez que se monta (por cuenta). Solo actúa si el servidor informa de `profile.tutorials` (sin él —pruebas, sin conexión— no molesta). */
export default function TutorialGate({ id, when = true, delay = 450, onActiveChange }) {
  const { client, profile } = useServer()
  const seen = profile?.tutorials, known = Array.isArray(seen)
  const [open, setOpen] = useState(false), closed = useRef(false)
  const pending = when && known && !seen.includes(id) && !closed.current && !!TUTORIALS[id]?.steps.length
  // `onActiveChange(true)` desde que el tutorial está por salir (incluida la espera previa) hasta que se cierra: otros avisos de pantalla esperan a que acabe
  useEffect(() => { onActiveChange?.(pending); return () => onActiveChange?.(false) }, [pending]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!pending) return; const t = setTimeout(() => setOpen(true), delay); return () => clearTimeout(t) }, [pending, delay])
  const done = useCallback(() => { closed.current = true; setOpen(false); client.tutorialSeen(id) }, [client, id])
  return <AnimatePresence>{open && pending && <Tutorial key={id} id={id} onDone={done} />}</AnimatePresence>
}
