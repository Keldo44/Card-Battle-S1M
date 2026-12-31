/**
 * @typedef {'A'|'V'|'F'} CardType        (ver data/types.js)
 * @typedef {{id:string, turns:number}} StatusEffect (ver engine/statusEffects.js)
 *
 * @typedef {Object} Card   (instancia en partida; plantilla en data/cards.js)
 * @property {string} uid  @property {string} id  @property {string} file  @property {string} name @property {string} image
 * @property {CardType} type @property {number} attack @property {number} hp @property {number} maxHp @property {number} rank
 * @property {string} ability  id de habilidad (data/abilityInfo.js; efecto en engine/abilities.js)
 * @property {StatusEffect[]} statuses @property {Object[]} equipment
 * @property {boolean} abilityUsed @property {boolean} fainted
 *
 * @typedef {Object} Player
 * @property {string} id @property {string} name @property {Card[]} team
 * @property {string} activeUid  carta en el campo
 * @property {number} faintedCount  cartas propias caídas (3 = derrota)
 */
export {}
