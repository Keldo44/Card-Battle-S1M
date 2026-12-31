// npm run check:cards → compara los PNG de src/card_imgs con el catálogo (src/data/cards.js).
import { readFileSync, readdirSync } from 'node:fs'
const src = readFileSync(new URL('../src/data/cards.js', import.meta.url), 'utf8')
const catalog = new Set([...src.matchAll(/\[\s*'([^']+\.png)'/g)].map((m) => m[1]))
const dir = new URL('../src/card_imgs/', import.meta.url)
const files = new Set(readdirSync(dir).filter((f) => f.endsWith('.png')))
const noEntry = [...files].filter((f) => !catalog.has(f)), noImg = [...catalog].filter((f) => !files.has(f))
console.log(`Imágenes: ${files.size} · Entradas del catálogo: ${catalog.size}`)
console.log(noEntry.length ? `✗ PNG sin entrada en el catálogo (se ignoran): ${noEntry.join(', ')}` : '✓ Todos los PNG están en el catálogo')
console.log(noImg.length ? `· Entradas sin PNG (no se usan): ${noImg.join(', ')}` : '✓ Todas las entradas tienen PNG')
