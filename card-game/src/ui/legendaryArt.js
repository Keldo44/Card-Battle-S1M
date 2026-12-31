// Sprites de las cartas legendarias (src/legendary_imgs/<id>.png|webp|svg|gif). El catálogo (id, carta base, nombre) está en data/legendary.js.
import { LEGENDARY_BY_ID } from '../data/legendary.js'
const FILES = import.meta.glob('../legendary_imgs/*.{png,webp,svg,gif}', { eager: true, query: '?url', import: 'default' })
const BY_ID = Object.fromEntries(Object.entries(FILES).map(([p, u]) => [p.split('/').pop().replace(/\.[^.]+$/, ''), u]))
export const legendaryImage = (id) => BY_ID[id] || null
/** Carta lista para <Card/> (la imagen única + nombre de la legendaria), o null si el id no existe. */
export const legendaryFace = (id, base) => { const l = LEGENDARY_BY_ID.get(id); if (!l) return null; return { ...base, id: base?.id ?? l.base, name: l.name, image: legendaryImage(id) || base?.image || null, legendary: true } }
