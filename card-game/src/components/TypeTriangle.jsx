import { TYPES, STRONG } from '../data/types.js'

// Posiciones de los tres tipos en el triángulo y las flechas «vence a» (A → V → F → A)
const POS = { A: [100, 26], V: [176, 128], F: [24, 128] }
const EDGES = [['A', 'V'], ['V', 'F'], ['F', 'A']]
const R = 17

/**
 * Diagrama de ventajas de tipo en TRIÁNGULO. Cada flecha apunta al tipo al que VENCE (+2 de daño);
 * recorrida en sentido contrario, el tipo es resistido (−2). EXTENSIÓN: añade el tipo en data/types.js y su posición aquí.
 */
export default function TypeTriangle({ size = 150 }) {
  const arrow = ([a, b]) => {
    const [x1, y1] = POS[a], [x2, y2] = POS[b]
    const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d
    return { x1: x1 + ux * (R + 3), y1: y1 + uy * (R + 3), x2: x2 - ux * (R + 6), y2: y2 - uy * (R + 6), mx: (x1 + x2) / 2, my: (y1 + y2) / 2, ux, uy }
  }
  return (
    <svg viewBox="0 0 200 172" width={size} height={size * 0.86} role="img" aria-label="Ventajas de tipo: Autista vence a Víbora, Víbora vence a FFF, FFF vence a Autista">
      <defs><marker id="tri-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#e5e7eb" /></marker></defs>
      {EDGES.map((e) => { const a = arrow(e); return (
        <g key={e.join()}>
          <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="#e5e7eb" strokeOpacity=".8" strokeWidth="2.2" markerEnd="url(#tri-head)" />
          <text x={a.mx - a.uy * 14} y={a.my + a.ux * 14 + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#7ff5ff" className="font-display">+{STRONG}</text>
        </g>) })}
      {Object.entries(POS).map(([t, [x, y]]) => (
        <g key={t}>
          <circle cx={x} cy={y} r={R} fill={TYPES[t].color} stroke="#0b0c18" strokeWidth="3" />
          <text x={x} y={y + 6} textAnchor="middle" fontSize="17" fontWeight="700" fill="#0b0c18" className="font-display">{t}</text>
          <text x={x} y={t === 'A' ? y - R - 6 : y + R + 15} textAnchor="middle" fontSize="11" fill="#d4d4d8">{TYPES[t].name}</text>
        </g>))}
    </svg>
  )
}
