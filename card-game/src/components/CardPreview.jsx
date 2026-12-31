import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import Card from './Card.jsx'
import { TYPES } from '../data/types.js'
import { LiveStats, BuffList } from './CombatStats.jsx'
import { badgeList } from './StatusBadges.jsx'
import { getAbilityName, getAbilityText, isPassive } from '../engine/abilities.js'
import { Z } from '../ui/layers.js'

/**
 * Zoom + descripción al pasar el ratón (o enfocar con teclado) por una carta VISIBLE.
 * Uso: const { bind, hide } = usePreview();  <div {...bind(card)}>…</div>   (NO lo uses en cartas secretas del rival)
 * RENDIMIENTO: el estado del hover vive en una tienda externa; solo el panel se suscribe. Antes un useState en el proveedor
 * re-renderizaba TODAS las cartas en cada hover. `bind`/`hide` son estables (el valor del contexto no cambia nunca).
 */
const noop = () => {}
const Ctx = createContext({ bind: () => ({ onMouseEnter: noop, onMouseLeave: noop, onFocus: noop, onBlur: noop }), hide: noop })
export const usePreview = () => useContext(Ctx)

function createStore(auto) {
  let hover = null, timer = null; const subs = new Set()
  const set = (v) => { hover = v; subs.forEach((f) => f()) }
  return {
    subscribe: (f) => { subs.add(f); return () => subs.delete(f) }, get: () => hover,
    show(uid, el) { clearTimeout(timer); timer = setTimeout(() => { const r = el.getBoundingClientRect(); set({ uid, side: auto && r.left + r.width / 2 > window.innerWidth / 2 ? 'left' : 'right' }) }, 120) },
    hide() { clearTimeout(timer); if (hover) set(null) },
  }
}

/** side: 'right' (por defecto: el zoom SIEMPRE sale a la derecha) · 'auto' (al lado contrario de la carta; para pantallas con cartas a la derecha, como el constructor de mazo). */
export function PreviewProvider({ resolve, disabled, side = 'right', size = 'md', children }) {
  const store = useRef(null); if (!store.current) store.current = createStore(side === 'auto')
  const st = store.current
  const off = useRef(disabled); off.current = disabled
  useEffect(() => { if (disabled) st.hide() }, [disabled, st])
  const api = useMemo(() => ({
    hide: () => st.hide(),
    bind: (card) => ({
      onMouseEnter: (e) => !off.current && st.show(card.uid, e.currentTarget), onMouseLeave: () => st.hide(),
      onFocus: (e) => !off.current && st.show(card.uid, e.currentTarget), onBlur: () => st.hide(),
    }),
  }), [st])
  return (
    <Ctx.Provider value={api}>
      {children}
      <PreviewPanel store={st} resolve={resolve} size={size} />
    </Ctx.Provider>
  )
}

function PreviewPanel({ store, resolve, size }) {
  const hover = useSyncExternalStore(store.subscribe, store.get)
  const last = useRef(null) // última carta mostrada: se queda pintada mientras se desvanece
  const card = hover && resolve(hover.uid)
  if (card) last.current = { card, side: hover.side }
  return last.current ? <Panel card={last.current.card} side={last.current.side} shown={!!card} size={size} /> : null
}

/** Sin AnimatePresence: el panel siempre muestra la carta ACTUAL y solo cambia su opacidad/posición con una transición CSS.
 *  (Antes, al pasar rápido de una carta a otra, la animación de salida a medias dejaba el panel con colores/estado de la carta anterior.) */
/** Anchos del zoom: 'md' (menús) y 'max' (combate): la carta ocupa TODO el alto libre de la pantalla (menos el recuadro de texto) sin pasarse del 40 % del ancho. */
const widthFor = (size, n) => { const r = 250 + Math.min(n, 6) * 54 // alto reservado: caja de texto + una fila por bufo (así la lista nunca recorta la carta)
  return size === 'max' ? `max(160px, min(calc((100vh - ${r}px) * 0.7155), 40vw))` : `min(300px, 26vw, 42vh)` }
function Panel({ card, side, shown, size }) {
  const isItem = card.kind === 'item'
  const t = TYPES[card.type], nb = isItem ? 0 : badgeList(card).length
  return (
    <aside className="fixed top-1/2 pointer-events-none" aria-hidden={!shown}
      style={{ width: widthFor(size, nb), [side]: 16, zIndex: Z.preview, opacity: shown ? 1 : 0, transform: `translateY(-50%) translateX(${shown ? 0 : side === 'left' ? -14 : 14}px) scale(${shown ? 1 : 0.96})`, transition: 'opacity .14s ease-out, transform .14s ease-out', willChange: 'opacity, transform' }}>
      <Card card={card} />
      <div className="mt-3 rounded-xl bg-black/90 border border-white/15 p-3 text-sm space-y-1.5">
        <div className="flex items-center gap-2 flex-wrap">
          <b className="text-base">{card.name}</b>
          {t && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold text-black" style={{ background: t.color }}>{t.name}</span>}
          {isItem && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-black">OBJETO</span>}
        </div>
        {isItem ? <p className="text-neutral-200">{card.text}</p> : (
          <>
            <LiveStats card={card} />
            {getAbilityName(card) && (
              <p className="text-neutral-200"><b className="text-yellow-300">{isPassive(card) ? 'PASIVA' : card.abilityUsed ? 'USADA' : 'HABILIDAD'}</b> · <b>{getAbilityName(card)}</b><br />
                <span className="text-neutral-300">{getAbilityText(card)}</span></p>)}
            <BuffList card={card} cols={nb > 3 ? 2 : 1} />
          </>)}
      </div>
    </aside>
  )
}
