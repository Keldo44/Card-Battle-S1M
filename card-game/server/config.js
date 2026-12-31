// ─────────────────────────────────────────────────────────────────────────────
// ECONOMÍA Y REGLAS DEL SERVIDOR. Todo lo «ajustable» está aquí: precios, recompensas, tamaño de sobre, regalo de bienvenida.
// ─────────────────────────────────────────────────────────────────────────────
// ── PRECIOS (catálogo de la tienda en src/data/shop.js): 20 monedas por carta aleatoria · 100 por sobre de 5. SIN rarezas: todas las cartas del producto, misma probabilidad. ──
export { CARD_PRICE, PACK_PRICE, PACK_SIZE, SHOP, SHOP_BY_ID } from '../src/data/shop.js'

// ── RECOMPENSAS (todas las cifras en monedas; la tabla razonada está en el README → «Economía» y se imprime con `npm run economy`) ──
// Referencia: catálogo de ~80 cartas distintas, 20 monedas por carta, 100 por sobre. Completar una colección de N cartas al azar cuesta de media N·H(N) tiradas
// (problema del coleccionista): ≈ 397 cartas ≈ 7 900 monedas para N = 80. Objetivo: ~15 h de juego normal (≈ 8–10 monedas por minuto) + los premios únicos.

// Online (entre personas): el ganador cobra una base + un extra por minuto jugado (tope PVP.MAX_MIN); el perdedor, un tercio (a la baja). Menos de PVP_MIN_SECS = sin monedas.
export const PVP = { WIN_BASE: 40, PER_MIN: 2, MAX_MIN: 10 }
export const LOSER_SHARE = 1 / 3
export const PVP_MIN_SECS = 30         // una partida de menos de 30 s no da monedas (evita granjear con dos cuentas)
export const PVP_REPORT_WAIT_MS = 8000 // tiempo máximo esperando el informe del segundo jugador
// Inactividad en una partida online: si un jugador pasa MS sin tocar la pantalla (ni estar visible esperando su turno) pierde; durante los últimos WARN_MS los dos ven una cuenta atrás en rojo.
// Una desconexión (pantalla apagada, navegador minimizado, recarga) NO cancela la partida: solo deja de contar como «actividad» y el jugador puede volver a entrar.
export const PVP_IDLE = { MS: 60_000, WARN_MS: 10_000, TICK_MS: 1000 }
export const PVP_DONE_KEEP_MS = 5 * 60_000 // una partida ya resuelta se recuerda este tiempo por si el jugador que estaba fuera vuelve a entrar y debe ver el resultado
export const minutesPlayed = (secs) => Math.min(PVP.MAX_MIN, Math.max(1, Math.floor(secs / 60)))
export const pvpWinReward = (secs) => PVP.WIN_BASE + PVP.PER_MIN * minutesPlayed(secs)   // 42 (1 min) … 60 (≥ 10 min)
export const loserReward = (winnerCoins) => Math.floor(winnerCoins * LOSER_SHARE)         // 14 … 20

// Combate suelto contra la IA: cantidad FIJA según la dificultad elegida (índice = grado de IA de engine/ai.js: Torpe · Básica · Normal · Lista · Maestra). Solo al ganar.
export { AI_REWARD } from '../src/data/shop.js' // (la tabla vive en src/data/shop.js para que el menú pueda mostrarla)
import { AI_REWARD } from '../src/data/shop.js'
export const AI_TIER_COUNT = AI_REWARD.length
export const PVE_MIN_SECS = 8          // por debajo de esto el servidor no cree que haya habido combate

// Campaña (10 niveles): sube con el nivel y el último es un premio gordo. REPEAT=false → solo la PRIMERA vez que superas cada nivel (si no, se granjea el nivel 1 sin parar).
export const CAMPAIGN = { LEVELS: 10, BASE: 15, PER_LEVEL: 10, LAST: 200, REPEAT: false }
export const campaignReward = (level) => (level === CAMPAIGN.LEVELS - 1 ? CAMPAIGN.LAST : CAMPAIGN.BASE + CAMPAIGN.PER_LEVEL * level) // 15, 25, … 95, 200 → 695 en total

// Rogue (15 pisos): crece con el piso; los jefes (5, 10, 15) pagan el doble. Cada piso de cada run se cobra una sola vez (una run completa = 540).
export const ROGUE_FLOORS = 15
export const rogueReward = (floor) => (5 + 3 * floor) * (floor % 5 === 0 ? 2 : 1)

// Regalo de bienvenida: sin cartas no se puede jugar (hacen falta ≥ 8 personajes distintos), así que cada cuenta nueva empieza con esto.
export const STARTER = { CHARS: 10, ITEMS: 4, COINS: 0 }

// Cuentas (nombre y token: reglas compartidas con el cliente en src/data/account.js)
export { NAME_MIN, NAME_MAX, TOKEN_EMOJIS, TOKEN_LEN } from '../src/data/account.js'
// Límites de abuso (por IP)
export const LIMITS = { loginFails: 12, loginWindowMs: 5 * 60_000, registers: 20, registerWindowMs: 60 * 60_000 }

// Casino de Ian, tutoriales y legendarias: las cifras y reglas viven en src/data/{casino,tutorialIds,legendary}.js (las comparten cliente y servidor).
export { BET, BJ, FIGHT } from '../src/data/casino.js'
export { TUTORIAL_IDS } from '../src/data/tutorialIds.js'
export { LEGENDARY, LEGENDARIES, LEGENDARY_BY_BASE, LEGENDARY_BY_ID } from '../src/data/legendary.js'
// Base de datos: SQLite. Ruta por defecto data/game.sqlite (variable de entorno DATA_FILE para cambiarla). El antiguo data/db.json se importa solo una vez.
export const DB_FILE_DEFAULT = 'data/game.sqlite'
export const DEFAULT_PORT = 8080   // variable de entorno PORT para cambiarlo

// Administradores (pueden crear y arrancar torneos «de admin»): slugs separados por comas en la variable de entorno ADMIN_SLUGS (ej. ADMIN_SLUGS=ana,carlos-m).
export const ADMINS = String(process.env.ADMIN_SLUGS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
// Compra masiva en la tienda: máximo de productos por compra (apertura «bulk»).
export const BULK_MAX = 10
export { TOURNAMENT } from '../src/data/tournament.js'
// Sobre diario: uno por DÍA CALENDARIO en esta zona (reloj del SERVIDOR; el del cliente no interviene). DAILY_TZ=UTC para cortar en UTC.
export const DAILY = { TZ: process.env.DAILY_TZ || 'Europe/Madrid', PRODUCT: 'pack' }
export const SEASON_FORCE = process.env.SEASON_FORCE || null // fuerza una season de src/data/seasons.js (pruebas)
