// «Precocinado» de imágenes: descarga y decodifica las cartas al arrancar para que el primer hover, robo, apertura de sobre o animación no tenga que
// bajar/decodificar un PNG grande en mitad de un fotograma. Toda la memoria la gobierna la caché LRU de ui/imageCache.js (límite por dispositivo).
import { imageCache, PRIORITY } from './imageCache.js'

/** Precarga una lista de URLs (compatibilidad con el uso anterior). → Promise<{ loaded, failed }>. */
export const preloadImages = (urls, opts) => imageCache.preload(urls, opts)

/** Marca una imagen como «en uso» (la salva de la expulsión LRU). Barata: se puede llamar en cada render. */
export const touchImage = (url) => { if (url) imageCache.touch(url) }

/**
 * Precarga del catálogo al iniciar (PC y móvil): primero lo que la cuenta POSEE (prioridad normal: es lo que verá en mazos y combates) y después el resto
 * como relleno cuando el navegador esté ocioso (con «ahorro de datos» no se baja el relleno). `owned` = álbum { id: copias } o null (sin cuenta aún → todo normal).
 */
export function preloadCatalog(cards, owned = null) {
  const mine = [], rest = []
  for (const c of cards) { if (!c?.image) continue; (!owned || owned[c.id] ? mine : rest).push(c.image) }
  return Promise.all([imageCache.preload(mine, { priority: PRIORITY.NORMAL }), imageCache.preload(rest, { priority: PRIORITY.IDLE })])
}
