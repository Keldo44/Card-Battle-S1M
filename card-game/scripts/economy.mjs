// Imprime la tabla de recompensas (sale de server/config.js, no de números copiados) y la relaciona con el coste de los sobres y el progreso hacia el catálogo.
// Uso: npm run economy   ·   node scripts/economy.mjs [N cartas distintas de referencia, por defecto 80]
import * as C from '../server/config.js'
import { ALL_CARDS } from '../src/data/cardRows.js'

const REF = Number(process.argv[2]) || 80, REAL = ALL_CARDS.length
const H = (n) => { let h = 0; for (let k = 1; k <= n; k++) h += 1 / k; return h }
const draws = (n) => Math.round(n * H(n)), coins = (n) => draws(n) * C.CARD_PRICE
const sum = (a) => a.reduce((x, y) => x + y, 0)
const pad = (s, n) => String(s).padEnd(n)

console.log(`\nPRECIOS: carta aleatoria ${C.CARD_PRICE} 🪙 · sobre de ${C.PACK_SIZE} = ${C.PACK_PRICE} 🪙 (sin descuento; sin rarezas: 1/N por carta)`)
console.log(`COLECCIÓN: referencia ${REF} cartas distintas → media ${draws(REF)} cartas = ${coins(REF)} 🪙 ≈ ${Math.ceil(coins(REF) / C.PACK_PRICE)} sobres (N·H(N), problema del coleccionista)`)
console.log(`           catálogo real hoy: ${REAL} ids (incluye ilustraciones alternativas) → ${draws(REAL)} cartas = ${coins(REAL)} 🪙\n`)

const camp = Array.from({ length: C.CAMPAIGN.LEVELS }, (_, l) => C.campaignReward(l))
const rogue = Array.from({ length: C.ROGUE_FLOORS }, (_, f) => C.rogueReward(f + 1))
const rows = [
  ['Online · victoria', `${C.PVP.WIN_BASE} + ${C.PVP.PER_MIN}/min (tope ${C.PVP.MAX_MIN} min)`, `${C.pvpWinReward(60)}–${C.pvpWinReward(3600)}`, 'cada partida'],
  ['Online · derrota', '⅓ de la victoria (a la baja)', `${C.loserReward(C.pvpWinReward(60))}–${C.loserReward(C.pvpWinReward(3600))}`, 'cada partida'],
  ...C.AI_REWARD.map((c, t) => [`IA suelta · dificultad ${t} (${['Torpe', 'Básica', 'Normal', 'Lista', 'Maestra'][t]})`, 'fijo, solo si ganas', c, 'cada victoria']),
  ['Campaña (10 niveles)', `${C.CAMPAIGN.BASE} + ${C.CAMPAIGN.PER_LEVEL}·nivel; último ${C.CAMPAIGN.LAST}`, `${camp[0]}…${camp.at(-1)} (Σ ${sum(camp)})`, 'una vez por nivel'],
  ['Rogue (15 pisos)', '5 + 3·piso; jefes (5, 10, 15) ×2', `${rogue[0]}…${rogue.at(-1)} (Σ ${sum(rogue)})`, 'una vez por piso y run'],
]
console.log(pad('Modo', 34) + pad('Fórmula', 40) + pad('Monedas', 22) + 'Cobro')
for (const r of rows) console.log(pad(r[0], 34) + pad(r[1], 40) + pad(r[2], 22) + r[3])

console.log('\nEQUIVALENCIAS')
console.log(`  1 sobre (${C.PACK_PRICE}) ≈ ${Math.ceil(C.PACK_PRICE / C.AI_REWARD[2])} victorias vs IA Normal · ${Math.ceil(C.PACK_PRICE / C.AI_REWARD[4])} vs Maestra · ${Math.ceil(C.PACK_PRICE / C.pvpWinReward(300))} victorias online de 5 min`)
console.log(`  Campaña completa = ${(sum(camp) / C.PACK_PRICE).toFixed(1)} sobres (${Math.round(sum(camp) / C.CARD_PRICE)} cartas) · Rogue completo = ${(sum(rogue) / C.PACK_PRICE).toFixed(1)} sobres`)
const once = sum(camp) + 3 * sum(rogue), rest = Math.max(0, coins(REF) - once), perGame = C.pvpWinReward(300) * 0.6 + C.loserReward(C.pvpWinReward(300)) * 0.4
console.log(`  Tras campaña + 3 runs completas (${once} 🪙) faltan ≈ ${rest} 🪙 ≈ ${Math.ceil(rest / perGame)} partidas online de 5 min (con 60 % de victorias, ≈ ${Math.round(perGame)} 🪙 cada una) para la colección de ${REF}.`)
console.log(`  Progreso: cada sobre añade ${C.PACK_SIZE} cartas, pero la probabilidad de que una carta sea NUEVA baja del 100 % al ~1/N según completas (por eso la cola de la colección es lo más caro).\n`)
