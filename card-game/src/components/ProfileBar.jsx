import DailyPack from './DailyPack.jsx'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import PackReveal from './PackReveal.jsx'
import ShopGrid from './ShopGrid.jsx'
import { useServer } from '../net/useServer.js'
import { useShop } from '../net/useShop.js'
import { Z } from '../ui/layers.js'

export const Coin = ({ n, className = '' }) => <span className={`inline-flex items-center gap-1 font-display font-bold tabular-nums ${className}`}><span aria-hidden>🪙</span>{n}</span>

const portal = (node) => createPortal(node, document.body)

function Modal({ title, children, onClose }) {
  useEffect(() => { const on = (e) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [onClose])
  return portal(
    <motion.div className="fixed inset-0 grid place-items-center bg-black/75" style={{ zIndex: Z.confirm }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={onClose}>
      <motion.div role="dialog" aria-label={title} initial={{ scale: 0.94, y: 10 }} animate={{ scale: 1, y: 0 }} onPointerDown={(e) => e.stopPropagation()} className="w-[min(520px,92vw)] rounded-2xl border border-white/15 bg-[#0d0e1c] p-7 text-center">{children}</motion.div>
    </motion.div>)
}

/**
 * TIENDA (pantalla propia, a pantalla completa): rejilla de productos con su precio y hueco para imágenes futuras (ver ShopGrid). Comprar abre la apertura
 * (PackReveal: carta a carta + «Saltar» + resumen) por encima; la tienda sigue abierta debajo para poder seguir comprando.
 */
import TutorialGate from '../tutorial/Tutorial.jsx'
/** La Tienda como pieza independiente, para abrirla desde otras pantallas sin salir de ellas. */
export const PcShop = ({ open, onClose }) => <AnimatePresence>{open && <ShopModal key="shop" onClose={onClose} />}</AnimatePresence>

function ShopModal({ onClose }) {
  const shop = useShop()
  useEffect(() => {
    const on = (e) => { if (e.key === 'Escape' && !shop.reveal) onClose() }
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on)
  }, [onClose, shop.reveal])
  return portal(
    <motion.div className="fixed inset-0 flex flex-col" style={{ zIndex: Z.panel, background: '#07080f' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label="Tienda">
      <TutorialGate id="shop" />
      <header className="shrink-0 h-16 px-6 flex items-center gap-4 border-b border-white/10 bg-black/40">
        <h2 className="font-display text-2xl font-bold tracking-[.18em] flex-1">🛒 TIENDA</h2>
        <Coin n={shop.coins} className="px-4 py-1.5 rounded-xl bg-amber-300/15 border border-amber-300/40 text-amber-200 text-xl" />
        <button type="button" onClick={onClose} data-hit="shop-close" autoFocus className="px-5 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-display font-bold">Cerrar ✕</button>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto px-8 py-7">
        <div className="mx-auto max-w-[1100px]">
          <p className="text-neutral-300 text-[15px] mb-5">Todas las cartas tienen la <b className="text-white">misma probabilidad</b> de salir. Elige qué comprar:</p>
          <ShopGrid products={shop.products} coins={shop.coins} busy={shop.busy} onBuy={shop.buy} qty={shop.qty} setQty={shop.setQty} maxQty={shop.maxQty} />
        </div>
      </div>
      <AnimatePresence>{shop.msg && <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status" className="absolute bottom-6 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-xl bg-black border border-amber-300/60 text-amber-200 text-[15px] font-semibold">{shop.msg}</motion.p>}</AnimatePresence>
      {shop.revealProps && <PackReveal key={`reveal-${shop.reveal.id}`} {...shop.revealProps} variant="3d" />}
    </motion.div>)
}

/**
 * Barra de cuenta de la pantalla principal (esquina superior derecha): nombre, récord, monedas, 🛒 Tienda, y salir.
 * (El gasto de monedas ya NO es directo desde aquí: el botón abre la pantalla de Tienda.)
 */
export default function ProfileBar() {
  const { client, profile } = useServer()
  const [dialog, setDialog] = useState(null)  // 'shop' | 'logout'
  if (!profile) return null
  return (
    <>
      <DailyPack variant="3d" className="absolute top-24 right-5 z-hud" />
      <div className="absolute top-4 right-5 flex items-center gap-3 rounded-2xl border border-white/15 bg-black/55 pl-2 pr-3 py-2 z-hud" data-hit="profile-bar" data-tut="profile">
        <span className="w-10 h-10 rounded-full grid place-items-center bg-neon/20 border border-neon/50 font-display font-bold text-lg" aria-hidden>{profile.name.charAt(0)}</span>
        <div className="min-w-0 leading-tight">
          <p className="font-display font-bold text-[17px] max-w-[180px] truncate" title={profile.name}>{profile.name}</p>
          <p className="text-[11px] text-neutral-400 tabular-nums">{profile.stats.wins} victorias · {profile.stats.losses} derrotas · {profile.owned}/{profile.total} cartas</p>
        </div>
        <Coin n={profile.coins} className="px-3 py-1.5 rounded-lg bg-amber-300/15 border border-amber-300/40 text-amber-200 text-lg" />
        <button type="button" onClick={() => setDialog('shop')} data-hit="open-shop" className="px-4 py-2 rounded-lg font-display font-bold text-sm whitespace-nowrap bg-amber-300 text-black hover:bg-amber-200 transition-colors">🛒 Tienda</button>
        <button type="button" onClick={() => setDialog('logout')} data-hit="logout" title="Cerrar sesión" aria-label="Cerrar sesión" className="w-9 h-9 rounded-lg bg-white/10 hover:bg-red-600/70">⏻</button>
      </div>
      <AnimatePresence>
        {dialog === 'shop' && <ShopModal key="shop" onClose={() => setDialog(null)} />}
        {dialog === 'logout' && (
          <Modal key="logout" title="Cerrar sesión" onClose={() => setDialog(null)}>
            <h3 className="font-display text-2xl font-bold">¿Cerrar sesión?</h3>
            <p className="text-sm text-neutral-300 mt-1.5 mb-4 leading-snug">Para volver a entrar necesitarás tu usuario (<b className="text-neutral-100">{profile.name}</b>) y tu contraseña. No hay forma de recuperarla si la olvidas.</p>
            <div className="flex gap-3 mt-6">
              <button type="button" autoFocus onClick={() => setDialog(null)} className="flex-1 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">Cancelar</button>
              <button type="button" onClick={() => { setDialog(null); client.logout() }} className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 font-display font-bold">Cerrar sesión</button>
            </div>
          </Modal>)}
      </AnimatePresence>
    </>)
}
