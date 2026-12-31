// Sobre diario (PC y móvil). La disponibilidad y la cuenta atrás vienen del SERVIDOR: no se usa la fecha del dispositivo.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useServer } from '../net/useServer.js'
import PackReveal from './PackReveal.jsx'

export default function DailyPack({ variant, className = '' }) {
  const { client, profile } = useServer()
  const [cards, setCards] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null)
  const daily = profile?.daily
  useEffect(() => { // al cambiar el día (o al volver a la pestaña) se pide el perfil de nuevo
    if (!daily) return
    const timer = setTimeout(() => client.refreshProfile(), daily.msToReset + 1500)
    const seen = () => { if (!document.hidden) client.refreshProfile() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', seen) }
  }, [client, daily?.day, daily?.msToReset])
  if (!daily) return null
  const claim = async () => {
    setBusy(true); setMsg(null)
    try { setCards((await client.claimDaily()).cards) }
    catch (e) { if (e.message === 'already_claimed') client.refreshProfile(); else setMsg('Sin conexión. Inténtalo de nuevo.') }
    finally { setBusy(false) }
  }
  return (
    <div className={className}>
      <button type="button" data-testid="daily-pack" disabled={!daily.available || busy} onClick={claim} className={`w-full min-h-[44px] px-4 rounded-xl font-display font-bold text-sm ${daily.available ? 'bg-emerald-300 text-black' : 'bg-white/10 text-neutral-400'}`}>
        {daily.available ? '🎁 Sobre diario gratis' : '🎁 Vuelve mañana'}
      </button>
      {msg && <p role="alert" className="text-xs text-red-300 text-center mt-1">{msg}</p>}
      {cards && createPortal(<PackReveal cards={cards} coins={0} onClose={() => setCards(null)} title="Sobre diario" variant={variant} icon="🎁" />, document.body)}
    </div>)
}
