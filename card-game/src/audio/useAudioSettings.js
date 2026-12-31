import { useEffect, useRef, useSyncExternalStore } from 'react'
import { audio } from './audio.js'
import { useServer } from '../net/useServer.js'

/** Ajustes de audio actuales { music, sfx, muted } (reactivos). */
export const useAudioSettings = () => useSyncExternalStore(audio.subscribe, audio.getSnapshot)

/** Para el HUD: { id, title } de la canción que suena, o null. */
export const useNowPlaying = () => useSyncExternalStore(audio.subscribe, audio.getNowPlaying)

/** Mete en el motor los ajustes guardados en la cuenta (profile.state.audio). Se monta UNA vez en cada app (PC y móvil). */
export function useAudioSync() {
  const { profile } = useServer(), a = profile?.state?.audio
  useEffect(() => { if (a) audio.configure(a) }, [a?.music, a?.sfx, a?.muted]) // sin ajustes en la cuenta valen los locales // eslint-disable-line
}

/** → (patch) => aplica al instante y guarda en la cuenta (con pausa de 500 ms: arrastrar un deslizador no manda un mensaje por píxel). */
export function useSaveAudio() {
  const { client } = useServer(), t = useRef(null)
  useEffect(() => () => clearTimeout(t.current), [])
  return (patch) => {
    audio.configure(patch); clearTimeout(t.current)
    t.current = setTimeout(() => client.saveState('audio', { ...audio.settings }).catch(() => {}), 500)
  }
}
