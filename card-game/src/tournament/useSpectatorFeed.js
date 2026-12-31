import { useEffect } from 'react'
/** Publica el estado de una partida de TORNEO para el espectador (PC y móvil). El invitado no publica: ya lo hace el anfitrión. */
export function useSpectatorFeed(client, session, state) {
  const tid = session.mode === 'guest' ? null : session.tournament?.tid
  useEffect(() => {
    if (!tid || !state) return
    const { log, ...rest } = state
    client.send({ t: 'tour_snap', tid, state: rest })
  }, [client, tid, state])
}
