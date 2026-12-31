// Botón «Atrás» de Android / gesto de iOS: cierra la hoja abierta en vez de sacarte de la web en mitad de una partida.
const closers = []
let armed = false
function arm() {
  if (armed) return; armed = true
  history.pushState({ m: 1 }, '')
  window.addEventListener('popstate', () => { history.pushState({ m: 1 }, ''); closers[closers.length - 1]?.() })
}
export function pushCloser(fn) { arm(); closers.push(fn); return () => { const i = closers.lastIndexOf(fn); if (i >= 0) closers.splice(i, 1) } }
