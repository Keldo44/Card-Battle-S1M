// PLAYLIST DE PARTIDA. Para añadir una canción: suelta un mp3/ogg/wav en src/audio/files/music/ (nada más).
// TRACK_META es opcional: title · vol (0–1) · tension (id de una capa «poca vida» con el MISMO tempo y duración).
export const TRACK_META = {
  music_battle: { title: 'Combate', vol: 0.8, tension: 'music_tension' },
  high_score_run: { title: 'High-Score Run', vol: 0.85 },
}
export const PLAYLIST_CONFIG = { MIN_PLAY_S: 90 } // una pista corta se repite (vueltas enteras) hasta cubrir al menos esto

const FILES = import.meta.glob('./files/music/*.{mp3,ogg,wav}', { eager: true, query: '?url', import: 'default' })
const RANK = { wav: 1, ogg: 2, mp3: 3 }
export function buildTracks(files, meta = TRACK_META) {
  const best = {}
  for (const [path, url] of Object.entries(files)) {
    const [, id, ext] = path.match(/([^/]+)\.(mp3|ogg|wav)$/) || []
    if (id && !(best[id]?.rank > RANK[ext])) best[id] = { rank: RANK[ext], url }
  }
  return Object.keys(best).sort().map((id) => ({ id, url: best[id].url, title: id.replace(/[_-]+/g, ' '), vol: 0.8, ...meta[id] }))
}
export const TRACKS = buildTracks(FILES)

/** Bolsa barajada: suenan todas antes de repetir y nunca la misma dos veces seguidas (tampoco al recargar). */
export function createShuffle(ids, { last = null, random = Math.random } = {}) {
  let bag = []
  return () => {
    if (!ids.length) return null
    if (!bag.length) {
      bag = [...ids]
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
      if (bag.length > 1 && bag[0] === last) bag.push(bag.shift())
    }
    return (last = bag.shift())
  }
}
