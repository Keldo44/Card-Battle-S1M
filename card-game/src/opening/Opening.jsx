// OPENING (PC y móvil). La app se monta debajo (inerte) y carga mientras suena la animación; no se sale hasta tener código, fuentes y sesión.
// Si hay una partida online que reanudar, se cierra al instante para no comerle tiempo al jugador.
import { useEffect, useState } from 'react'
import { sharedClient } from '../net/server.js'
import { audio } from '../audio/audio.js'
import './opening.css'

export const OPENING = { TITLE: 'Card Battle', MIN_MS: 2800, FADE_MS: 450 }

export default function Opening({ load, client = sharedClient() }) {
  const [Root, setRoot] = useState(null)
  const [failed, setFailed] = useState(false)
  const [fonts, setFonts] = useState(false)
  const [session, setSession] = useState(false)
  const [elapsed, setElapsed] = useState(false)
  const [skip, setSkip] = useState(false)
  const [phase, setPhase] = useState('in') // 'in' → 'out' → 'done'
  const ready = !!Root && fonts && session

  useEffect(() => { load.then((m) => setRoot(() => m.default), () => setFailed(true)) }, [load])
  useEffect(() => { // fuentes: si fallan o tardan más de 3 s, se sigue con la de reserva
    const t = setTimeout(() => setFonts(true), 3000)
    Promise.resolve(document.fonts?.ready).finally(() => setFonts(true))
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    const check = () => {
      const s = client.getSnapshot()
      if (s.resumeMatch) setPhase('done')
      if (s.auth !== 'unknown' || s.status === 'offline') setSession(true) // sin red: la app enseña su pantalla de reconexión
    }
    const off = client.subscribe(check); check(); return off
  }, [client])
  useEffect(() => { const t = setTimeout(() => setElapsed(true), OPENING.MIN_MS); return () => clearTimeout(t) }, [])
  useEffect(() => { if (phase === 'in' && ready && (elapsed || skip)) setPhase('out') }, [phase, ready, elapsed, skip])
  useEffect(() => { if (phase !== 'out') return; const t = setTimeout(() => setPhase('done'), OPENING.FADE_MS); return () => clearTimeout(t) }, [phase])

  const advance = () => { audio.unlock(); setSkip(true) } // el gesto desbloquea el audio para la primera partida
  useEffect(() => {
    if (phase === 'done' || failed) return
    const key = (e) => { e.preventDefault(); e.stopPropagation(); if (!e.repeat) advance() }
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true)
  }, [phase, failed])

  return (<>
    {Root && <div inert={phase === 'done' ? undefined : ''}><Root /></div>}
    {phase !== 'done' && (
      <div className={`opening ${skip ? 'is-skipped' : ''} ${phase === 'out' ? 'is-out' : ''}`} style={{ '--fade': `${OPENING.FADE_MS}ms` }} onClick={advance}>
        <div className="opening-cards" aria-hidden><i /><i /><i /></div>
        <h1>{OPENING.TITLE}</h1>
        {failed
          ? <button type="button" onClick={() => location.reload()}>No se pudo cargar. Reintentar</button>
          : <p role="status">{ready ? 'Toca o pulsa una tecla para saltar' : 'Cargando…'}</p>}
      </div>)}
  </>)
}
