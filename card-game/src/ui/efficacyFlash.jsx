// ─────────────────────────────────────────────────────────────────────────────
// FOGONAZO DE EFICACIA: contorno temporal en las cartas implicadas (PC y móvil).
//   · flashCards(uids, typeMod) lo enciende; se apaga SOLO a los FLASH_MS (temporizador propio: no depende de que acabe la animación).
//   · <EfficacyOutline uid> va dentro de la carta (la sigue al moverse), con pointer-events:none.
//   · Neutro (typeMod 0) no enciende nada.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { EFFICACY, efficacyOf } from '../data/efficacy.js'

export const FLASH_MS = 1200
let current = null, timer = null, key = 0
const subs = new Set()
const set = (v) => { current = v; subs.forEach((f) => f()) }
const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }

export function clearFlash() { clearTimeout(timer); set(null) }
export function flashCards(uids, typeMod) {
  if (!typeMod) return
  clearTimeout(timer)
  set({ key: ++key, uids: uids.filter(Boolean), kind: efficacyOf(typeMod) })
  timer = setTimeout(() => set(null), FLASH_MS)
}

/** Enciende las dos cartas de cada golpe con ventaja o desventaja. El golpe que ya estaba al montar no se repite. */
export function useHitFlash(state) {
  const hit = state?.lastHit, seen = useRef(hit?.key)
  useEffect(() => {
    if (!hit || seen.current === hit.key) return
    seen.current = hit.key
    const { p1, p2 } = state.players
    const onP1 = p1.team.some((c) => c.uid === hit.uid) || p1.discard.some((c) => c.uid === hit.uid)
    flashCards([hit.uid, (onP1 ? p2 : p1).activeUid], hit.typeMod) // golpeada + la de enfrente
  }, [hit?.key]) // eslint-disable-line
  useEffect(() => clearFlash, [])
}

export default function EfficacyOutline({ uid }) {
  const f = useSyncExternalStore(subscribe, () => current), still = useReducedMotion()
  if (!f || !f.uids.includes(uid)) return null
  const { color, glow } = EFFICACY[f.kind]
  return <motion.div key={f.key} aria-hidden data-testid="efficacy-flash" data-kind={f.kind} className="absolute pointer-events-none z-20"
    style={{ inset: -5, borderRadius: 12, border: `3px solid ${color}`, boxShadow: `0 0 22px 4px ${glow}, inset 0 0 18px ${glow}` }}
    initial={{ opacity: still ? 1 : 0 }} animate={{ opacity: still ? 1 : [0, 1, 0.4, 1, 0] }} transition={{ duration: FLASH_MS / 1000, times: [0, 0.1, 0.35, 0.6, 1] }} />
}
