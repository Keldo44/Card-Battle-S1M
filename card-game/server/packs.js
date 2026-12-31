// Sorteo de cartas (tienda): se hace en el SERVIDOR (el cliente nunca decide qué cartas toca).
// SIN RAREZAS: cada carta del `pool` del producto tiene exactamente la misma probabilidad (1/N) en cada tirada, independiente de las anteriores.
import { ALL_CARDS } from '../src/data/cardRows.js'
import { SHOP_BY_ID } from '../src/data/shop.js'

export const POOLS = {
  all: ALL_CARDS,
  creature: ALL_CARDS.filter((c) => c.kind === 'creature'),
  item: ALL_CARDS.filter((c) => c.kind === 'item'),
}

/** → array de `product.count` ids, cada uno uniforme sobre el pool del producto (`id`: 'card' | 'pack' | 'pack_chars' | 'pack_items'). */
export function drawProduct(id = 'pack', rng = Math.random) {
  const p = SHOP_BY_ID[id]; if (!p) throw new Error(`producto desconocido: ${id}`)
  const pool = POOLS[p.pool]
  return Array.from({ length: p.count }, () => pool[Math.floor(rng() * pool.length) % pool.length].id)
}
/** Atajo: un sobre normal (compatibilidad). */
export const drawPack = (rng = Math.random) => drawProduct('pack', rng)
