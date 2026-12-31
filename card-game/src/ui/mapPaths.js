// ─────────────────────────────────────────────────────────────────────────────
// LÍNEAS DEL MAPA, generadas a partir de los nodos REALES (no hay coordenadas escritas a mano).
// El mapa mide el centro y el radio de cada botón de nivel en píxeles (offsetLeft/offsetTop: no les afectan las animaciones de escala) y esta
// función une cada nivel i con el i+1 con una curva que nace y muere en el BORDE de los círculos. Como el SVG usa esas mismas medidas en píxeles
// (y se recalcula al cambiar el tamaño de la ventana o el zoom del navegador), las líneas no se rompen ni se desalinean.
// ─────────────────────────────────────────────────────────────────────────────

const f = (n) => Math.round(n * 10) / 10

/**
 * nodes = [{ x, y, r }] (centro y radio en px, en el orden de los niveles) → [{ from, to, d, len }]: una curva por cada par consecutivo (from → to = índices de nivel).
 * Las curvas son cúbicas con tangente horizontal en ambos extremos (camino en zig-zag que avanza a la derecha); si dos nodos casi no se separan en x, usa tangente vertical.
 * Nodos solapados o con medidas inválidas (NaN, 0) no generan línea: nunca devuelve «NaN» en un atributo `d`.
 */
export function buildPaths(nodes, gap = 4) {
  const out = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1]
    if (![a?.x, a?.y, a?.r, b?.x, b?.y, b?.r].every(Number.isFinite)) continue
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy)
    if (dist <= a.r + b.r + gap * 2) continue // se tocan: no hay hueco que unir
    const horizontal = Math.abs(dx) >= Math.abs(dy) * 0.6
    // punto de salida/llegada: sobre el borde del círculo, en dirección a la curva (aprox. la recta entre centros, bien para curvas suaves)
    const ux = dx / dist, uy = dy / dist
    const sx = a.x + ux * (a.r + gap), sy = a.y + uy * (a.r + gap), ex = b.x - ux * (b.r + gap), ey = b.y - uy * (b.r + gap)
    const k = Math.min(Math.abs(ex - sx), dist) * 0.5
    const d = horizontal
      ? `M ${f(sx)} ${f(sy)} C ${f(sx + k)} ${f(sy)}, ${f(ex - k)} ${f(ey)}, ${f(ex)} ${f(ey)}`
      : `M ${f(sx)} ${f(sy)} C ${f(sx)} ${f(sy + Math.sign(dy) * dist * 0.35)}, ${f(ex)} ${f(ey - Math.sign(dy) * dist * 0.35)}, ${f(ex)} ${f(ey)}`
    out.push({ from: i, to: i + 1, d, len: dist })
  }
  return out
}

/** Posiciones (en %) de N niveles sobre el mapa: avanzan a la derecha en zig-zag suave. Solo sitúa los nodos; las líneas salen de buildPaths con las medidas reales. */
export function nodePositions(n) {
  return Array.from({ length: n }, (_, i) => ({ x: 6 + (i * 88) / Math.max(1, n - 1), y: 50 + 26 * Math.sin(i * 1.25 + 0.4) * (i % 2 ? 1 : -1) }))
}
