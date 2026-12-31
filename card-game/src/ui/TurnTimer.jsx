import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { Z } from './layers.js'
import { TURN } from '../engine/turn.js'

/** Cuenta atrás roja del turno (mía o del rival) y aviso de auto-paso. Portal en <body>, nunca captura clics. */
export default function TurnTimer({ clock, rival, turnSeq }) {
  const [, expire] = useState(0)
  useEffect(() => { if (!rival) return; const t = setTimeout(() => expire((n) => n + 1), 1600); return () => clearTimeout(t) }, [rival])
  const theirs = rival && rival.turnSeq === turnSeq && Date.now() - rival.at < 1500 ? rival.secs : null
  const secs = clock.secs ?? theirs
  if (secs === null && !clock.notice) return null
  const max = TURN.COUNTDOWN_MS / 1000
  return createPortal(
    <div className="fixed inset-x-0 flex justify-center pointer-events-none px-3" style={{ zIndex: Z.turnClock, top: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}>
      {secs === null
        ? <p role="status" data-testid="autopass-notice" className="rounded-full bg-black/85 border border-white/20 text-white text-sm font-semibold px-4 py-2">{clock.notice}</p>
        : (
          <div role="timer" data-testid="turn-countdown" className="w-44 overflow-hidden rounded-xl bg-red-700/95 border-2 border-red-300 text-white text-center shadow-[0_0_24px_#ef4444aa]">
            <p className="pt-1.5 text-[12px] font-semibold">{clock.secs !== null ? 'Tu turno se acaba' : 'El turno rival se acaba'}</p>
            <p className="font-display font-black text-4xl tabular-nums leading-none pb-1.5">{secs}</p>
            <div className="h-1.5 bg-black/40"><div className="h-full bg-white transition-[width] duration-1000 ease-linear motion-reduce:transition-none" style={{ width: `${(Math.max(0, secs - 1) / max) * 100}%` }} /></div>
          </div>)}
    </div>, document.body)
}
