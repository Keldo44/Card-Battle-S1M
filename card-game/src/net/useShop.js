import { useCallback, useEffect, useRef, useState } from 'react'
import { useServer } from './useServer.js'
import { SHOP } from '../data/shop.js'

/**
 * Lógica de COMPRA de la tienda (la comparten la pantalla de PC y la móvil; cada una pone su propia interfaz).
 * → { products, coins, busy (id en compra), msg, reveal ({id, cards, product, again} mientras se abre), buy(producto), again(), closeReveal(), revealProps, resetSkip() }
 * «OTRO IGUAL»: se recuerda si la apertura anterior se SALTÓ (`skipPref`): si se saltó, la siguiente también va directa al resumen (las legendarias SIEMPRE se reproducen); si no, vuelve a ser
 * carta por carta. La preferencia vive solo mientras la tienda está abierta (`resetSkip` al salir). Cada compra lleva un `id` único, que es la `key` de PackReveal: sin él React reutilizaba
 * la instancia anterior (ya en su resumen) y la nueva apertura se saltaba entera, legendarias incluidas.
 * Los precios salen del perfil (`profile.shop`, los manda el servidor); si aún no hay perfil se usa el catálogo por defecto.
 */
export function useShop() {
  const { client, profile } = useServer()
  const [busy, setBusy] = useState(null), [msg, setMsg] = useState(null), [reveal, setReveal] = useState(null)
  const seq = useRef(0), [skipPref, setSkipPref] = useState(false)
  const [qty, setQtyRaw] = useState(1)                       // compra masiva: nº de productos por compra (apertura «bulk»)
  const maxQty = profile?.bulkMax || 10
  const setQty = (n) => setQtyRaw(Math.max(1, Math.min(maxQty, Math.floor(n) || 1)))
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2800); return () => clearTimeout(t) }, [msg])
  const products = profile?.shop?.length ? profile.shop : SHOP
  const coins = profile?.coins ?? 0

  const buy = useCallback(async (p, n = qty, isAgain = false) => {
    if (busy) return
    const cost = p.price * n
    if (coins < cost) return setMsg(`Te faltan ${cost - coins} monedas para ${n > 1 ? `${n} × ` : ''}«${p.name}».`)
    setBusy(p.id)
    try { const r = await client.shopBuy(p.id, n); setReveal({ id: ++seq.current, again: isAgain === true, cards: r.cards, product: { ...p, price: cost, unit: p.price }, qty: n }) } // `product.price` = lo que cuesta repetir ESTA compra
    catch (e) { setMsg(e.message === 'no_coins' ? 'No tienes monedas suficientes.' : 'No se pudo completar la compra. ¿Conexión?') }
    finally { setBusy(null) }
  }, [busy, coins, client, qty])
  const again = useCallback(async () => { const p = reveal?.product, n = reveal?.qty || 1; setReveal(null); if (!p) return; await new Promise((r) => setTimeout(r, 150)); buy({ ...p, price: p.unit ?? p.price }, n, true) }, [reveal, buy])
  const resetSkip = useCallback(() => setSkipPref(false), [])
  // Props listas para <PackReveal {...shop.revealProps} variant icon/> (null si no hay apertura en curso).
  const revealProps = reveal && { cards: reveal.cards, coins, price: reveal.product.price, busy: !!busy, onAnother: again, onClose: () => setReveal(null),
    choosePack: reveal.cards.length > 6 ? 0 : 3, icon: reveal.product.icon, autoSkip: reveal.again && skipPref, onSkipChange: setSkipPref }
  return { products, coins, busy, msg, reveal, revealProps, buy, again, qty, setQty, maxQty, skipPref, resetSkip, closeReveal: () => setReveal(null) }
}
