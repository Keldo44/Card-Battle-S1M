// ─────────────────────────────────────────────────────────────────────────────
// CARA O CRUZ (quién abre la batalla). Módulo puro: constantes y el sorteo; la animación está en ui/CoinToss.jsx.
//   · Tú siempre eres CARA y tu rival CRUZ (cada cliente se ve a sí mismo como «p1»). El resultado lo sortea UNA sola vez quien crea la partida
//     (la IA: tu cliente · online: el anfitrión) y viaja dentro del estado inicial (`state.first`), así que ambos ven la misma moneda.
//   · Las pruebas automáticas (MODE=test) lo desactivan para no esperar la animación; `session.coin` o la opción `coin` del hook lo fuerzan.
// ─────────────────────────────────────────────────────────────────────────────
export const COIN = {
  ENABLED: !(typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test'),
  SPIN_MS: 1900,   // lo que dura el giro
  HOLD_MS: 1500,   // lo que se queda el resultado en pantalla antes de empezar
  CALM_MS: 1300,   // con «reducir movimiento»: sin giro, solo el resultado
}
/** Sorteo: 'p1' (empiezas tú) | 'p2' (empieza el rival). `rng` inyectable para las pruebas. */
export const flipFirst = (rng = Math.random) => (rng() < 0.5 ? 'p1' : 'p2')
