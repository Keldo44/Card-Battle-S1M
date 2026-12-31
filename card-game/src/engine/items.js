import { hasStatus } from './statusEffects.js'

// EXTENSIÓN (objetos): una entrada por id de efecto (el catálogo de cartas está en data/cards.js → ITEM_ROWS).
//  handler({ self, target, me, foe, coin, flags }) → mismos campos que las habilidades (engine/abilities.js) más:
//      strike {fixed:n}        golpe de daño fijo al rival (ignora tipo; respeta invulnerable y reducciones)
//      setTypeTarget 'A'|'V'|'F'   cambia el tipo de la carta rival
//      forceSwap:true, unpreventable:true   el rival devuelve su carta activa a la mano y debe sacar otra
//      playerPatch {…}         campos del jugador (p. ej. noItems, shots)    flagSet {…}   interruptores (p. ej. clover)
//  aiOk(self, target, {me, foe, flags}) → ¿le conviene a la IA usarlo ahora? (por defecto sí)
// Usar un objeto gasta una acción del turno. Bomba de humo / Multitasking / Evil router dan acciones extra.
// EXTENSIÓN (equipamiento): para objetos que se ACOPLAN a una criatura, usa engine/equipment.js (equip) desde un handler.
export const PROTECTOR_HP = 6 // (antiguo protector de 6 HP: ya no se usa; se conserva el estado 'protector' solo por compatibilidad con partidas viejas)
export const GUARD_EXTRA = 3     // daño extra por golpe que recibe el protector de «No puede sin su novio»
const heal = (n) => ({ handler: () => ({ heal: { flat: n }, log: `Restaura +${n} HP` }), aiOk: (s) => s.hp <= s.maxHp - Math.min(n, 3) })
const hit = (n) => ({ handler: () => ({ strike: { fixed: n }, log: `Inflige ${n} ATK` }) })
const drawN = (n) => ({ handler: () => ({ draw: n, log: `Roba ${n} cartas` }), aiOk: (_s, _t, { me }) => me.deck.length > 0 })
const typeTo = (t) => ({ handler: () => ({ setTypeTarget: t, log: `La carta rival pasa a tipo ${t}` }), aiOk: (_s, target) => target.type !== t })
const isIvan = (c) => c.name.startsWith('Iván')

export const ITEM_REGISTRY = {
  alborto:           { handler: () => ({ banner: '👽 Alborto', log: 'Alborto te mira… y no pasa nada' }), aiOk: () => false },
  vaquilla:          drawN(3),
  se_ha_ido_la_luz:  hit(5),
  gafas_de_sol:      { handler: () => ({ statusSelf: { id: 'guard_next', reduce: 5, turns: 99 }, log: 'El próximo golpe recibido hace −5' }), aiOk: (s) => !hasStatus(s, 'guard_next') },
  chiste_malo:       { handler: () => ({ statusTarget: { id: 'frozen', turns: 2 }, log: 'El rival no puede hacer nada 2 turnos' }), aiOk: (_s, t) => !hasStatus(t, 'frozen') },
  chicos_que_chapamos: { handler: () => ({ forceSwap: true, unpreventable: true, log: 'El rival debe devolver su carta a la mano' }),
                         aiOk: (_s, _t, { foe }) => foe.team.some((c) => !c.fainted && c.uid !== foe.activeUid) },
  // «No puede sin su novio»: saca a un 2.º personaje de la mano como PROTECTOR (ver engine/index.js → guardUid / resolveStrike). Requiere ≥ 1 personaje en la mano.
  sin_su_novio:      { handler: () => ({ guard: true, banner: '🛡 ¡Sale el protector!', log: `Un personaje de la mano sale a protegerla: recibe todos los golpes (+${GUARD_EXTRA} de daño por golpe) y tendrás 2 acciones por turno` }),
                       needsHand: true, aiOk: (_s, _t, { me }) => !me.guardUid && me.team.some((c) => !c.fainted && c.uid !== me.activeUid) },
  chapa_de_botella:  hit(3),
  cubata:            heal(5),
  mojito_de_ivan:    { handler: ({ self, target }) => ({ heal: { flat: 8 }, log: 'Restaura +8 HP',
                        statusSelf: isIvan(self) ? { id: 'stun', turns: 1 } : null, statusTarget: isIvan(target) ? { id: 'stun', turns: 1 } : null }) },
  cerveza_botella:   heal(4),
  cerveza_cana:      heal(6),
  botella_de_agua:   { handler: () => ({ heal: { flat: 2 }, statusSelf: { id: 'guard_next', reduce: 2, turns: 99 }, log: '+2 HP y −2 al próximo golpe recibido' }) },
  panoleta:          { handler: ({ flags }) => ({ heal: { flat: flags.scarf ? 7 : 5 }, log: flags.scarf ? '+5 HP y +2 extra por la pañoleta de este año' : '+5 HP (sin pañoleta de este año)' }) },
  bocadillo:         { handler: () => ({ heal: { flat: 10 }, playerPatch: { noItems: 2 }, log: '+10 HP, pero no podrás usar objetos el próximo turno' }), aiOk: (s) => s.hp <= s.maxHp - 6 },
  puntero_laser:     hit(4),
  pito:              heal(5),
  zapato_de_cristal: hit(5),
  chupito:           { handler: ({ me }) => { const n = (me.shots || 0) + 1, k = n % 3 === 0 ? 3 : 1
                        return { statusSelf: { id: 'atk_next', bonusAtk: 2 * k, turns: 99 }, playerPatch: { shots: n },
                                 log: k > 1 ? `¡Chupito nº${n}! Efecto triple: próximo golpe +${2 * k} ATK` : `Chupito nº${n}: próximo golpe +2 ATK` } } },
  picadura_cobra:    typeTo('V'),
  requisitos_apocalipsis: typeTo('A'),
  paquete_tabaco:    typeTo('F'),
  carton_bingo:      drawN(5),
  maestria_tiro:     drawN(3),
  burro_gripado:     { handler: () => ({ draw: 2, strike: { fixed: 4 }, log: 'Roba 2 cartas e inflige 4 ATK' }) },
  gin_tonic:         heal(8),
  trebol:            { handler: () => ({ flagSet: { clover: true }, log: 'La próxima moneda saldrá como tú quieras' }), aiOk: (_s, _t, { flags }) => !flags.clover },
  tirando_prohibidos: { handler: () => ({ heal: { flat: 3 }, strike: { fixed: 5 }, log: 'Inflige 5 ATK y restaura +3 HP' }) },
}
export const getItemEffect = (id) => ITEM_REGISTRY[id]
