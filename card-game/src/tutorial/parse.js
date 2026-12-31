// ─────────────────────────────────────────────────────────────────────────────
// Lector de tutoriales.txt (módulo PURO: sin Vite ni React; lo usan tutorials.js y las pruebas).
// Entrada: el texto del archivo. Salida: { CAST, TUTORIALS, errors }.
// Un error en una línea NO tira nada: se anota en `errors` (con nº de línea) y esa línea se ignora.
// ─────────────────────────────────────────────────────────────────────────────
const KEY = /^[\w-]+$/
const STEP = /^([\w-]+)\s*:\s*(.+?)(?:\s+->\s+([\w-]+))?\s*$/
export const spotOf = (point) => `[data-tut="${point}"]`

export function parseTutorials(text) {
  const CAST = {}, TUTORIALS = {}, errors = []
  let section = null
  const bad = (n, msg) => errors.push(`tutoriales.txt, línea ${n}: ${msg}`)
  String(text).split(/\r?\n/).forEach((raw, idx) => {
    const n = idx + 1, line = raw.trim()
    if (!line || line.startsWith('#')) return
    const head = line.match(/^\[([^\]]+)\]$/)
    if (head) { section = head[1].trim().toLowerCase(); if (section !== 'personajes') TUTORIALS[section] ||= { steps: [] }; return }
    if (!section) return bad(n, 'línea fuera de una [página]')
    if (section === 'personajes') {
      const [key, name, card, emoji] = line.split('|').map((s) => s.trim())
      if (!KEY.test(key || '') || !name) return bad(n, 'personaje mal escrito (clave | nombre | carta | emoji)')
      CAST[key] = { name, emoji: emoji || '🙂', portrait: key, card: card || null }
      return
    }
    const m = line.match(STEP)
    if (!m) return bad(n, 'diálogo mal escrito (persona: texto -> punto)')
    const [, who, text2, point] = m
    if (!CAST[who]) return bad(n, `personaje «${who}» no definido en [personajes]`)
    TUTORIALS[section].steps.push(point ? { who, text: text2, point, spot: spotOf(point) } : { who, text: text2 })
  })
  return { CAST, TUTORIALS, errors }
}
