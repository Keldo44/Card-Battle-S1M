import { useEffect, useRef, useState } from 'react'
import { getActor } from '../engine/index.js'
import { TURN, hasOptions, timeoutAction } from '../engine/turn.js'
import { sfx } from '../audio/index.js'

// «Acción» = algo deliberado: tocar/clic (también abrir el menú, inspeccionar o mirar paneles), tecla o rueda.
// Mover el ratón NO cuenta. Inspeccionar reinicia el reloj, pero no gasta ni compromete ninguna jugada.
const INPUT = ['pointerdown', 'pointerup', 'keydown', 'wheel', 'touchstart']
const TICK_MS = 200

/**
 * Reloj de turno de MI cliente (PC y móvil). Devuelve { secs, notice, afk }.
 * @param paused    tutorial abierto, etc.
 * @param linkRef   ref a true cuando hay un corte de conexión (online): el reloj se congela
 * @param online    contra la IA, además, se congela con la pestaña oculta
 */
export function useTurnTimer(game, { enabled = TURN.ENABLED, paused = false, linkRef, online = false } = {}) {
  const { state, synced, busy, toss, autoPlay, sendClock } = game
  const mine = enabled && synced && !state.winner && !busy && !toss && !paused && getActor(state) === 'p1'
  const turnSeq = state?.turnSeq ?? 0
  const stuck = mine && !hasOptions(state, 'p1')
  const [secs, setSecs] = useState(null)
  const [afk, setAfk] = useState(false) // mi último turno pasó por tiempo y no he vuelto a tocar nada
  const fresh = useRef(null); fresh.current = { state, autoPlay, sendClock }

  useEffect(() => {
    const on = () => setAfk(false)
    for (const e of INPUT) window.addEventListener(e, on, { passive: true, capture: true })
    return () => { for (const e of INPUT) window.removeEventListener(e, on, { capture: true }) }
  }, [])

  // Sin jugadas: pasa solo (PASS lo revalida el motor)
  useEffect(() => {
    if (!stuck) return
    const t = setInterval(() => { if (!linkRef?.current && fresh.current.autoPlay({ type: 'PASS', turnSeq, auto: true })) clearInterval(t) }, TURN.AUTOPASS_MS)
    return () => clearInterval(t)
  }, [stuck, turnSeq, linkRef])

  // Inactividad: se trabaja con una hora límite (no contando ticks), así una pestaña ralentizada no se desfasa
  useEffect(() => {
    if (!mine || stuck) return
    const total = TURN.IDLE_MS + TURN.COUNTDOWN_MS
    let deadline = Date.now() + total, last = Date.now(), shown = null
    const show = (v) => { if (v === shown) return; shown = v; setSecs(v); fresh.current.sendClock(turnSeq, v); if (v !== null) sfx(v === Math.ceil(TURN.COUNTDOWN_MS / 1000) ? 'warning' : 'countdown') }
    const reset = () => { deadline = Date.now() + total; show(null) }
    for (const e of INPUT) window.addEventListener(e, reset, { passive: true, capture: true })
    const t = setInterval(() => {
      const now = Date.now(), dt = now - last; last = now
      if (linkRef?.current) { deadline += dt; return }
      if (!online && document.visibilityState === 'hidden') { reset(); return }
      const left = deadline - now
      if (left > TURN.COUNTDOWN_MS) return show(null)
      if (left > 0) return show(Math.ceil(left / 1000))
      if (fresh.current.autoPlay(timeoutAction(fresh.current.state, 'p1'))) { setAfk(true); clearInterval(t); show(null) }
    }, TICK_MS)
    return () => { clearInterval(t); for (const e of INPUT) window.removeEventListener(e, reset, { capture: true }); show(null) }
  }, [mine, stuck, turnSeq, state?.pendingSwap, online, linkRef])

  return { secs, afk, notice: stuck ? 'Sin jugadas posibles: pasas el turno' : null }
}
