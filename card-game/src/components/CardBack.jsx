/** Reverso de carta (generado con CSS, no necesita imagen). variant="item" → tono dorado para distinguir los objetos. */
export default function CardBack({ glow = true, variant = 'creature' }) {
  const rim = variant === 'item' ? 'linear-gradient(135deg,#fde68a,#f59e0b 55%,#b45309)' : 'linear-gradient(135deg,#7ff5ff,#a855f7 55%,#ef4444)'
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: '410/573', borderRadius: '8% / 5.8%', boxShadow: glow ? '0 10px 16px -4px rgba(0,0,0,.65)' : 'none' }}>
      <div className="absolute inset-0 p-[3%]" style={{ background: rim, borderRadius: '8% / 5.8%' }}>
        <div className="w-full h-full grid place-items-center" style={{ background: 'radial-gradient(circle at 50% 40%, #1d1f3a, #0b0c18 72%)', borderRadius: '6.5% / 4.6%' }}>
          {variant === 'item'
            ? <span className="text-[min(9vh,2.4rem)] opacity-80" style={{ fontSize: 'calc(var(--bw, 40px) * .8)' }}>🎒</span>
            : <svg viewBox="0 0 100 100" className="w-3/5" aria-hidden>
                <path d="M50 20 L80 72 L20 72 Z" fill="none" stroke="#7ff5ff" strokeOpacity=".45" strokeWidth="2.5" />
                <circle cx="50" cy="20" r="11" fill="#a855f7" /><circle cx="80" cy="72" r="11" fill="#22c55e" /><circle cx="20" cy="72" r="11" fill="#ef4444" />
              </svg>}
        </div>
      </div>
    </div>
  )
}
