// ─────────────────────────────────────────────────────────────────────────────
// TUTORIALES. Los TEXTOS NO ESTÁN AQUÍ: viven en  src/tutorial/tutoriales.txt  (formato y lista de páginas/puntos explicados arriba del todo en ese archivo).
// Este módulo solo lo lee y lo convierte en datos para el motor (Tutorial.jsx). El lector está en parse.js.
// Retratos: src/tutorial_imgs/<clave>.png → si no existe, la imagen de la carta del personaje → si no, su emoji.
// ─────────────────────────────────────────────────────────────────────────────
import raw from './tutoriales.txt?raw'
import { parseTutorials } from './parse.js'

const parsed = parseTutorials(raw)
export const CAST = parsed.CAST
export const TUTORIALS = parsed.TUTORIALS
export const TUTORIAL_ERRORS = parsed.errors
if (TUTORIAL_ERRORS.length) console.error('[tutoriales]\n' + TUTORIAL_ERRORS.join('\n'))
