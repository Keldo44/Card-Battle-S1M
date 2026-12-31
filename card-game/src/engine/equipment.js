// EXTENSIÓN (equipamiento): objetos que se ACOPLAN a una criatura y suman modificadores permanentes.
// Úsalo desde el handler de un objeto (engine/items.js) devolviendo la criatura equipada, o añade un campo `equip` al resultado.
// Para efectos complejos añade `abilities` al item y léelas en combat.js (attackBonus / takeHit).
export const equip = (creature, item) => ({
  ...creature,
  attack: creature.attack + (item.modifiers.attack ?? 0),
  maxHp: creature.maxHp + (item.modifiers.maxHp ?? 0),
  hp: creature.hp + (item.modifiers.maxHp ?? 0),
  equipment: [...creature.equipment, item],
})
