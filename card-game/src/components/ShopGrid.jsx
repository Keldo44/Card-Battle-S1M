import { motion } from 'framer-motion'

/**
 * REJILLA DE PRODUCTOS de la tienda (compartida por PC y móvil; el contenedor —modal o hoja— lo pone cada versión).
 * Cada producto: hueco de IMAGEN reservado (cuadrado) → hoy un emoji grande de relleno; cuando exista la ilustración basta con rellenar `product.image` (URL)
 * y se pinta en su lugar. Debajo: nombre, descripción y PRECIO siempre visibles (botón entero = comprar; si no llegan las monedas se atenúa y dice cuánto falta).
 */
export const QTY_OPTIONS = [1, 5, 10]
export default function ShopGrid({ products, coins, busy, onBuy, compact = false, qty = 1, setQty, maxQty = 10 }) {
  return (
    <>
    {setQty && (
      <div role="radiogroup" aria-label="Cantidad por compra" className="flex items-center gap-2 mb-4" data-testid="shop-qty">
        <span className="text-[13px] text-neutral-300 mr-1">Abrir de golpe:</span>
        {QTY_OPTIONS.filter((n) => n <= maxQty).map((n) => (
          <button key={n} type="button" role="radio" aria-checked={qty === n} onClick={() => setQty(n)} data-hit="shop-qty" data-qty={n}
            className={`min-h-[40px] min-w-[52px] px-3 rounded-lg font-display font-bold border-2 transition-colors ${qty === n ? 'bg-amber-300 text-black border-amber-200' : 'bg-white/[.05] border-white/15 text-neutral-200 hover:bg-white/10'}`}>×{n}</button>))}
      </div>)}
    <ul className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 150 : 210}px, 1fr))` }} data-testid="shop-grid">
      {products.map((p, i) => {
        const price = p.price * qty, can = coins >= price, loading = busy === p.id
        return (
          <motion.li key={p.id} initial={{ opacity: 0, y: 22, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.05 + i * 0.05, type: 'spring', stiffness: 280, damping: 22 }}>
            <motion.button type="button" onClick={() => onBuy(p, qty)} disabled={!!busy} data-hit="shop-item" data-product={p.id} aria-disabled={!can || undefined}
              aria-label={`${qty > 1 ? `${qty} × ` : ''}${p.name}: ${price} monedas`} whileHover={busy ? undefined : { y: -5, scale: 1.02 }} whileTap={busy ? undefined : { scale: 0.97 }}
              className={`group w-full h-full flex flex-col text-left rounded-2xl border-2 p-3 transition-colors ${can ? 'border-amber-300/45 bg-white/[.05] hover:border-amber-300 hover:bg-white/[.09]' : 'border-white/10 bg-white/[.03]'}`}>
              {/* hueco de imagen (cuadrado): emoji provisional */}
              <span className="relative block w-full rounded-xl overflow-hidden" style={{ aspectRatio: '1 / 1', background: 'radial-gradient(circle at 50% 38%, rgba(251,191,36,.22), rgba(255,255,255,.03) 70%)' }} data-testid="shop-image-slot">
                {p.image
                  ? <img src={p.image} alt="" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
                  : <span className="absolute inset-0 grid place-items-center leading-none select-none" style={{ fontSize: compact ? 54 : 78, filter: can ? 'none' : 'grayscale(.7) opacity(.7)' }} aria-hidden>{p.icon}</span>}
                {p.count * qty > 1 && <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/70 border border-white/20 text-[11px] font-display font-bold">×{p.count * qty}</span>}
              </span>
              <span className="mt-3 font-display font-bold leading-tight text-[17px] break-words">{p.name}</span>
              <span className="mt-1 text-[13px] leading-snug text-neutral-300 flex-1">{p.desc}</span>
              <span className={`mt-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 font-display font-bold tabular-nums ${can ? 'bg-amber-300 text-black' : 'bg-[#2a2e4d] text-neutral-300 border border-white/15'}`}>
                <span className="text-lg" data-testid="shop-price">🪙 {price}</span>
                <span className="text-[13px]">{loading ? 'Abriendo…' : can ? (qty > 1 ? `Comprar ×${qty}` : 'Comprar') : `Faltan ${price - coins}`}</span>
              </span>
            </motion.button>
          </motion.li>)
      })}
    </ul>
    </>)
}
