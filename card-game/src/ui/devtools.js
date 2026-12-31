// Herramientas SOLO de desarrollo (main.jsx las instala si import.meta.env.DEV).
//  F2 → audita los clics: para cada elemento [data-hit] comprueba qué hay realmente bajo sus puntos de muestreo.
//       Lo que esté tapado por otra cosa se marca en rojo 3 s y se lista en la consola (console.table).
//  F3 → contador de FPS y de fotogramas lentos (>25 ms).
const sample = (r, edge) => (edge
  ? [[r.left + r.width * 0.18, r.top + r.height * 0.12], [r.left + r.width * 0.18, r.top + r.height * 0.3]] // abanico: parte visible (las demás tapan a propósito la derecha)
  : [[r.left + r.width / 2, r.top + r.height / 2], [r.left + r.width * 0.2, r.top + r.height * 0.2], [r.right - r.width * 0.2, r.bottom - r.height * 0.2]])

export function auditHits() {
  const bad = []
  document.querySelectorAll('[data-hit]').forEach((el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    const pts = sample(r, el.dataset.hit === 'hand-card').filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight)
    if (!pts.length) return
    const blocked = pts.map(([x, y]) => document.elementFromPoint(x, y)).find((t) => t && t !== el && !el.contains(t))
    if (blocked) { bad.push({ elemento: el.dataset.hit + ' · ' + (el.getAttribute('aria-label') || el.textContent.slice(0, 20)), tapadoPor: blocked.tagName + '.' + String(blocked.className).slice(0, 60) }); el.style.outline = '3px solid red'; setTimeout(() => (el.style.outline = ''), 3000) }
  })
  bad.length ? (console.warn(`[audit] ${bad.length} elemento(s) con el clic tapado`), console.table(bad)) : console.log('[audit] ✓ ningún elemento interactivo está tapado')
  return bad
}

export function installDevTools() {
  let fps = null
  const toggleFps = () => {
    if (fps) { cancelAnimationFrame(fps.raf); fps.el.remove(); fps = null; return }
    const el = Object.assign(document.createElement('div'), { style: 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:4px 8px;border-radius:6px;background:#000c;color:#7ff5ff;font:600 12px monospace;pointer-events:none' })
    document.body.appendChild(el); fps = { el, raf: 0 }
    let last = performance.now(), frames = 0, slow = 0, t0 = last
    const loop = (now) => { frames++; if (now - last > 25) slow++; last = now
      if (now - t0 >= 1000) { el.textContent = `${frames} FPS · ${slow} lentos`; frames = 0; slow = 0; t0 = now }
      fps.raf = requestAnimationFrame(loop) }
    fps.raf = requestAnimationFrame(loop)
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'F2') { e.preventDefault(); auditHits() } else if (e.key === 'F3') { e.preventDefault(); toggleFps() } })
}
