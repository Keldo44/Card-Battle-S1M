import { memo } from 'react'
import { TYPES } from '../../data/types.js'
import CardBack from '../../components/CardBack.jsx'

const RADIUS = '8% / 5.8%'
/** Carta para listas largas (mazo, colección): como Card.jsx pero con carga PEREZOSA (`loading=lazy`): en el móvil no se decodifican las ~90 imágenes de golpe. */
function MCard({ card, glow = false, faceDown = false }) {
  if (faceDown) return <CardBack glow={glow} variant={card?.kind === 'item' ? 'item' : 'creature'} />
  const color = card.kind === 'item' ? '#fbbf24' : TYPES[card.type]?.color ?? '#9ca3af'
  return (
    <div className="relative w-full" style={{ borderRadius: RADIUS, boxShadow: glow ? `0 6px 12px -4px rgba(0,0,0,.65), 0 0 10px ${color}66` : 'none', aspectRatio: '410/573', background: '#12132a' }}>
      {card.image
        ? <img src={card.image} alt={card.name} draggable={false} loading="lazy" decoding="async" className="block w-full h-full select-none" style={{ borderRadius: RADIUS }} />
        : <div className="grid place-items-center w-full h-full text-xs p-1 text-center">{card.name}</div>}
    </div>)
}
export default memo(MCard)
