// npm run optimize:cards → reduce los PNG de src/card_imgs al tamaño que realmente se pinta (máx. 560 px de ancho = 2× la carta más grande).
// Las imágenes muy grandes (p. ej. 2000×2800) son la causa nº 1 de tirones: cada carta ocupa decenas de MB de GPU y se re-escala en cada fotograma.
// Se hace copia de seguridad de los originales en card_imgs_original/ (fuera de src). Es idempotente: no vuelve a tocar las que ya son pequeñas.
import { readdirSync, mkdirSync, copyFileSync, existsSync, renameSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const MAX_W = Number(process.env.MAX_W) || 560
const dir = fileURLToPath(new URL('../src/card_imgs/', import.meta.url)), bak = fileURLToPath(new URL('../card_imgs_original/', import.meta.url))
mkdirSync(bak, { recursive: true })
let done = 0, saved = 0
for (const f of readdirSync(dir).filter((n) => n.endsWith('.png'))) {
  const src = dir + f, meta = await sharp(src).metadata()
  if (meta.width <= MAX_W) continue
  if (!existsSync(bak + f)) copyFileSync(src, bak + f)
  const before = statSync(src).size
  await sharp(bak + f).resize({ width: MAX_W }).png({ compressionLevel: 9, adaptiveFiltering: true, palette: false }).toFile(src + '.tmp')
  renameSync(src + '.tmp', src)
  saved += before - statSync(src).size; done++
}
console.log(done ? `✓ ${done} imágenes reducidas a ${MAX_W}px de ancho (−${(saved / 1048576).toFixed(1)} MB). Originales en card_imgs_original/` : '✓ Nada que optimizar: todas las imágenes ya son ≤ ' + MAX_W + 'px')
