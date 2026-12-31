import { useEffect, useRef, useState } from 'react'
import { sfx } from '../audio/index.js'

export const PRESENCE = { THROTTLE_MS: 1500, WAITING_BEAT_MS: 10_000, TICK_MS: 250 }
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel']

/**
 * Presencia en una partida online (PC y móvil). Devuelve { linkDown, peerAway, idle:{mine,secs}|null }.
 *  · «Actividad» = tocar/mover/teclear (cualquier evento de entrada, como mucho 1 aviso cada THROTTLE_MS) y, mientras ESPERAS al rival con la pantalla visible, un latido cada WAITING_BEAT_MS
 *    (no se te castiga por que el rival piense). El servidor (PVP_IDLE) pierde al que pase 60 s sin actividad; los últimos 10 s los dos ven la cuenta atrás.
 *  · linkDown: mi conexión se cortó (se reintenta sola) · peerAway: la del rival.
 * `role` = 'host' | 'guest' (para saber si la cuenta atrás es mía). `waiting` = no depende de mí actuar ahora.
 */
export function usePresence(net, { enabled, role, waiting }) {
  const [linkDown, setLinkDown] = useState(false), [peerAway, setPeerAway] = useState(false), [idle, setIdle] = useState(null)
  const last = useRef(0), idleRef = useRef(null), waitRef = useRef(waiting)
  waitRef.current = waiting
  const beat = (force) => { const now = Date.now(); if (force || now - last.current >= PRESENCE.THROTTLE_MS) { last.current = now; net?.active?.() } }

  useEffect(() => {
    if (!enabled || !net) return
    net.setHandlers?.({
      onLink: (up) => setLinkDown(!up), onAway: (a) => setPeerAway(!!a),
      onIdle: (m) => { if (!m.who) { idleRef.current = null; setIdle(null); return } const mine = m.who === role, was = idleRef.current; idleRef.current = { mine, until: Date.now() + Number(m.left || 0) }; if (!was) sfx('warning'); setIdle({ mine, secs: Math.ceil(Number(m.left || 0) / 1000) }) },
    })
    const on = () => beat(!!idleRef.current) // con la cuenta atrás en marcha, el primer toque avisa al instante
    for (const e of EVENTS) window.addEventListener(e, on, { passive: true })
    beat(true)
    const hb = setInterval(() => { if (waitRef.current && document.visibilityState === 'visible') beat(true) }, PRESENCE.WAITING_BEAT_MS)
    return () => { for (const e of EVENTS) window.removeEventListener(e, on); clearInterval(hb) }
  }, [enabled, net, role]) // eslint-disable-line

  // cuenta atrás local (el servidor la refresca cada segundo; esto solo la hace fluida)
  useEffect(() => {
    if (!idle) return
    const t = setInterval(() => {
      const r = idleRef.current; if (!r) return
      const secs = Math.max(0, Math.ceil((r.until - Date.now()) / 1000))
      setIdle((o) => { if (o && o.secs !== secs) sfx('countdown'); return o && o.secs === secs ? o : { mine: r.mine, secs } })
    }, PRESENCE.TICK_MS)
    return () => clearInterval(t)
  }, [!!idle]) // eslint-disable-line
  return { linkDown, peerAway, idle }
}
