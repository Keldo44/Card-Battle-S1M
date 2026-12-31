// Punto de entrada del audio: `sfx('hit')`, `audio.startBattle()`… (todo inerte sin Web Audio).
import { audio } from './audio.js'
export { audio } from './audio.js'
export { SOUNDS, SOUND_IDS, ITEM_SOUND, AUDIO, itemSound, abilitySound } from './sounds.js'
export { useAudioSettings, useAudioSync, useSaveAudio, useNowPlaying } from './useAudioSettings.js'
export { TRACKS, TRACK_META, PLAYLIST_CONFIG } from './playlist.js'
export { useBattleAudio } from './useBattleAudio.js'
/** Reproduce un efecto (no hace nada si el sonido no existe, está en silencio o no hay Web Audio). */
export const sfx = (id, opts) => audio.play(id, opts)
