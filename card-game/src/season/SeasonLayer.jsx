// Capa estética de la season activa. Solo se monta en el MENÚ (no toca combate ni casino) y no captura toques.
import { useEffect } from 'react'
import { seasonById } from '../data/seasons.js'
import './season.css'

export default function SeasonLayer({ id }) {
  const s = seasonById(id)
  useEffect(() => {
    if (!s) return
    const root = document.documentElement
    root.dataset.season = s.id; root.style.setProperty('--season-accent', s.theme.accent)
    return () => { delete root.dataset.season; root.style.removeProperty('--season-accent') }
  }, [s])
  if (!s) return null
  return (
    <div className="season-layer" aria-hidden data-testid="season-layer">
      {Array.from({ length: 12 }, (_, i) => <span key={i} style={{ left: `${(i * 8.3 + 3) % 100}%`, animationDelay: `-${i * 1.7}s`, animationDuration: `${14 + (i % 5) * 3}s` }}>{s.theme.decorations[i % s.theme.decorations.length]}</span>)}
    </div>)
}
