import { memo, useEffect } from 'react'
import { touchImage } from '../ui/preload.js'
import { TYPES } from '../data/types.js'
import CardBack from './CardBack.jsx'

const RADIUS = '8% / 5.8%' // esquinas de la carta (mismo radio que el reverso)

/**
 * La carta ES la imagen. Brillo y sombra con box-shadow ESTÁTICO (antes drop-shadow: un filtro que el navegador repinta
 * en cada fotograma de cada animación). faceDown → reverso (cartas secretas). memo: solo se repinta si cambia la carta.
 */
function Card({ card, glow = true, faceDown = false }) {
  const img = faceDown ? null : card?.image
  useEffect(() => { touchImage(img) }, [img]) // LRU: una carta que se está viendo es «reciente» y no se expulsa de la caché
  if (faceDown) return <CardBack glow={glow} variant={card?.kind === 'item' ? 'item' : 'creature'} />
  const color = card.kind === 'item' ? '#fbbf24' : TYPES[card.type]?.color ?? '#9ca3af'
  const boxShadow = glow ? `0 10px 16px -4px rgba(0,0,0,.65), 0 0 12px ${color}66` : 'none'
  return (
    <div className="relative w-full" style={{ borderRadius: RADIUS, boxShadow }}>
      {card.image
        ? <img src={card.image} alt={card.name} draggable={false} decoding="async" className="block w-full h-auto select-none" />
        : <div className="grid place-items-center w-full bg-ink border border-white/20 text-sm" style={{ aspectRatio: '410/573', borderRadius: RADIUS }}>{card.name}</div>}
    </div>
  )
}
export default memo(Card)

/** Carta con dos caras para giros 3D (frente = imagen, dorso = reverso). El contenedor padre debe girar con rotateY. */
export function FlipFace({ card }) {
  const hide = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }
  return (
    <div className="relative" style={{ transformStyle: 'preserve-3d' }}>
      <div style={hide}><Card card={card} /></div>
      <div className="absolute inset-0" style={{ ...hide, transform: 'rotateY(180deg)' }}><Card card={card} faceDown /></div>
    </div>
  )
}
