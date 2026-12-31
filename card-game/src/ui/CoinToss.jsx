import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { COIN } from './coin.js'
import { Z } from './layers.js'
import { sfx } from '../audio/index.js'

/**
 * Cara o cruz para decidir quién abre la batalla (PC y móvil). `first` = 'p1' (tú: CARA) | 'p2' (rival: CRUZ).
 * Gira, cae mostrando la cara que toca, enseña el resultado y llama a `onDone`. Un toque (tras caer) lo acorta.
 */
export default function CoinToss({ first, rivalName = 'el rival', onDone }) {
  const calm = useReducedMotion(), heads = first !== 'p2'
  const [landed, setLanded] = useState(!!calm), done = useRef(false)
  const finish = () => { if (done.current) return; done.current = true; onDone?.() }
  useEffect(() => {
    sfx('coin_flip')
    const land = setTimeout(() => { setLanded(true); sfx('coin_land') }, calm ? 0 : COIN.SPIN_MS)
    const end = setTimeout(finish, calm ? COIN.CALM_MS : COIN.SPIN_MS + COIN.HOLD_MS)
    return () => { clearTimeout(land); clearTimeout(end) }
  }, []) // eslint-disable-line
  const turns = 5 * 360 + (heads ? 0 : 180)
  const face = { position: 'absolute', inset: 0, borderRadius: '50%', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }
  return createPortal(
    <div role="dialog" aria-label="Cara o cruz" data-testid="coin-toss" className="fixed inset-0 grid place-items-center bg-black/80 select-none" style={{ zIndex: Z.toss }} onClick={() => landed && finish()}>
      <div className="text-center px-5">
        <p className="font-display tracking-[.28em] text-sm text-neutral-300 mb-8">¿QUIÉN EMPIEZA?</p>
        <motion.div style={{ perspective: 900 }} className="mx-auto w-[min(44vw,168px)] aspect-square"
          initial={{ y: 0, scale: 1 }} animate={calm ? { y: 0, scale: 1 } : { y: [0, -150, 0], scale: [1, 1.35, 1] }} transition={{ duration: COIN.SPIN_MS / 1000, ease: 'easeInOut' }}>
          <motion.div className="relative w-full h-full" style={{ transformStyle: 'preserve-3d' }}
            initial={{ rotateY: 0 }} animate={{ rotateY: calm ? (heads ? 0 : 180) : turns }} transition={{ duration: calm ? 0 : COIN.SPIN_MS / 1000, ease: [0.2, 0.7, 0.25, 1] }}>
            <div data-testid="coin-heads" style={{ ...face, background: 'radial-gradient(circle at 35% 30%, #fde68a, #f59e0b 60%, #b45309)', border: '5px solid #fcd34d', boxShadow: '0 0 40px #f59e0b88' }} className="grid place-items-center">
              <span className="font-display font-black text-[clamp(26px,7vw,40px)] text-amber-950 tracking-widest">CARA</span></div>
            <div data-testid="coin-tails" style={{ ...face, transform: 'rotateY(180deg)', background: 'radial-gradient(circle at 35% 30%, #e5e7eb, #9ca3af 60%, #4b5563)', border: '5px solid #e5e7eb', boxShadow: '0 0 40px #9ca3af88' }} className="grid place-items-center">
              <span className="font-display font-black text-[clamp(26px,7vw,40px)] text-slate-900 tracking-widest">CRUZ</span></div>
          </motion.div>
        </motion.div>
        <div className="mt-8 flex justify-center gap-5 text-[13px] text-neutral-300">
          <span><b className="text-amber-300 font-display">CARA</b> · tú</span><span><b className="text-neutral-200 font-display">CRUZ</b> · {rivalName}</span>
        </div>
        <p aria-live="polite" data-testid="coin-result" className="mt-4 min-h-[2.4em] font-display font-bold text-[clamp(22px,5.5vw,34px)] text-white">
          {landed ? (heads ? '¡Cara! Empiezas tú' : `¡Cruz! Empieza ${rivalName}`) : ' '}</p>
      </div>
    </div>, document.body)
}
