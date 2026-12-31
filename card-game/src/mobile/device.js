// ─────────────────────────────────────────────────────────────────────────────
// VERSIÓN MÓVIL (0.15m). Se decide UNA vez al arrancar (main.jsx): móvil → src/mobile/*, el resto → App.jsx de siempre (sin tocar).
// Las dos interfaces comparten solo el MOTOR y los DATOS (engine/, data/, rogue/, net/); no comparten ningún componente de pantalla.
// Forzar: ?m=1 (interfaz móvil, útil para probar en el ordenador) · ?pc=1 (interfaz de PC en un móvil). La elección se recuerda en la pestaña.
// ─────────────────────────────────────────────────────────────────────────────
export const MOBILE_VERSION = '0.15m'
const KEY = 'cardbattle.view'

export function isMobileDevice() {
  try {
    const q = new URLSearchParams(location.search)
    if (q.has('pc')) sessionStorage.setItem(KEY, 'pc')
    else if (q.has('m')) sessionStorage.setItem(KEY, 'm')
    const forced = sessionStorage.getItem(KEY)
    if (forced) return forced === 'm'
    const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover) and (any-pointer: fine)').matches
    return touchOnly && Math.min(screen.width, screen.height) <= 820 // móviles y tablets pequeñas; el resto usa la interfaz de PC
  } catch { return false }
}
