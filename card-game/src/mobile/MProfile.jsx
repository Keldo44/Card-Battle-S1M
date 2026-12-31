import DailyPack from '../components/DailyPack.jsx'
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sheet, MBtn } from './ui/Sheet.jsx'
import PackReveal from '../components/PackReveal.jsx'
import ShopGrid from '../components/ShopGrid.jsx'
import { useServer } from '../net/useServer.js'
import { useShop } from '../net/useShop.js'
import { Z } from '../ui/layers.js'

// Barra de cuenta + tienda de la versión MÓVIL (gemela de components/ProfileBar.jsx de PC, sin importarla).
export const Coin = ({ n, className = '' }) => <span className={`inline-flex items-center gap-1 font-display font-bold tabular-nums ${className}`}><span aria-hidden>🪙</span>{n}</span>

/**
 * TIENDA móvil: hoja a pantalla casi completa con la rejilla de productos (2 columnas, precio siempre visible, hueco para imagen con emoji provisional).
 * Comprar abre la apertura (PackReveal: carta a carta + «Saltar» + resumen) por encima; la tienda sigue abierta debajo.
 */
import TutorialGate from '../tutorial/Tutorial.jsx'
export function MShop({ open, onClose }) {
  const shop = useShop()
  useEffect(() => { if (!open) shop.resetSkip() }, [open]) // eslint-disable-line — al salir de la tienda se olvida si se saltó la apertura
  return (
    <>
      {open && <TutorialGate id="shop" />}
      <Sheet open={open} onClose={onClose} full title="🛒 Tienda" z={Z.confirm - 5}
        footer={<div className="flex items-center justify-between gap-3"><span className="text-[13px] text-neutral-300 leading-snug">Todas las cartas, misma probabilidad.</span><Coin n={shop.coins} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-300/15 border border-amber-300/40 text-amber-200 text-lg" /></div>}>
        <ShopGrid compact products={shop.products} coins={shop.coins} busy={shop.busy} onBuy={shop.buy} qty={shop.qty} setQty={shop.setQty} maxQty={shop.maxQty} />
        <AnimatePresence>{shop.msg && <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status" className="sticky bottom-1 mt-3 mx-auto w-fit max-w-full px-3 py-2 rounded-xl bg-black border border-amber-300/60 text-amber-200 text-[13px] font-semibold text-center">{shop.msg}</motion.p>}</AnimatePresence>
      </Sheet>
      {shop.revealProps && <PackReveal key={`reveal-${shop.reveal.id}`} {...shop.revealProps} variant="2d" />}
    </>)
}

/** Barra de cuenta del menú principal: nombre y récord, monedas, comprar sobre y ⋯ (ver mi código / cerrar sesión). */
export default function MProfile() {
  const { client, profile } = useServer()
  const [dialog, setDialog] = useState(null)
  if (!profile) return null
  return (
    <div className="relative w-full" data-testid="m-profile">
      <DailyPack variant="2d" className="w-full mb-2" />
      <div data-tut="profile" className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-black/55 pl-2 pr-2 py-2">
        <span className="w-10 h-10 shrink-0 rounded-full grid place-items-center bg-neon/20 border border-neon/50 font-display font-bold text-lg" aria-hidden>{profile.name.charAt(0)}</span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="font-display font-bold text-[15px] truncate">{profile.name}</p>
          <p className="text-[11px] text-neutral-400 tabular-nums truncate">{profile.stats.wins} V · {profile.stats.losses} D · {profile.owned}/{profile.total} cartas</p>
        </div>
        <Coin n={profile.coins} className="shrink-0 px-2.5 py-1.5 rounded-lg bg-amber-300/15 border border-amber-300/40 text-amber-200 text-[15px]" />
        <button type="button" onClick={() => setDialog('shop')} data-hit="open-shop" aria-label="Tienda" className="m-press shrink-0 min-h-[44px] px-3 rounded-xl font-display font-bold text-[13px] bg-amber-300 text-black">🛒 Tienda</button>
        <button type="button" onClick={() => setDialog('menu')} aria-label="Cuenta" className="m-press shrink-0 w-11 h-11 rounded-xl bg-white/10 text-lg">⋯</button>
      </div>
      <MShop open={dialog === 'shop'} onClose={() => setDialog(null)} />
      <Sheet open={dialog === 'menu'} onClose={() => setDialog(null)} title={profile.name} z={Z.confirm}>
        <div className="flex flex-col gap-2.5 pb-2">
          <MBtn kind="danger" onClick={() => setDialog('logout')}>⏻ Cerrar sesión</MBtn>
        </div>
      </Sheet>
      <Sheet open={dialog === 'logout'} onClose={() => setDialog(null)} title="¿Cerrar sesión?" z={Z.confirm}>
        <p className="text-sm text-neutral-300 mb-4 leading-snug">Para volver a entrar necesitarás tu usuario (<b className="text-neutral-100">{profile.name}</b>) y tu contraseña. No hay forma de recuperarla si la olvidas.</p>
        <div className="grid grid-cols-2 gap-2.5 mt-5"><MBtn kind="ghost" onClick={() => setDialog(null)}>Cancelar</MBtn><MBtn kind="danger" onClick={() => { setDialog(null); client.logout() }}>Cerrar sesión</MBtn></div>
      </Sheet>
    </div>)
}
