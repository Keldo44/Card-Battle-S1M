import { getTypeMod } from '../data/types.js'
import { hasStatus } from './statusEffects.js'

const startsWith = (cards, prefix) => cards.some((c) => c.name.startsWith(prefix))
const isOct12 = () => { const d = new Date(); return d.getMonth() === 9 && d.getDate() === 12 }

/** ATK extra por estados y por habilidades PASIVAS. ctx = { hand: cartas del banquillo, lighter: bool, typeBonus?: +n a la ventaja de tipo (mejora «Estratega») } */
export function attackBonus(attacker, foeActive, ctx) {
  let b = attacker.statuses.reduce((s, x) => s + (x.bonusAtk || 0), 0)
  switch (attacker.ability) {
    case 'solo_se_ve_en_pilares': if (isOct12()) b += 5; break          // 12 de octubre (fecha real)
    case 'aprendiz_de_vibora': if (startsWith(ctx.hand, 'María')) b += 4; break
    case 'quien_es_david': if (startsWith(ctx.hand, 'David')) b += 2; break
    case 'brasa': if (ctx.lighter) b += 2; break
    case 'furia_chihuahua': if (foeActive.maxHp > attacker.maxHp) b += 2; break
  }
  if (attacker.statuses.some((s) => s.id === 'rage') && attacker.hp * 2 <= attacker.maxHp) b += 3 // poder «Rabia»
  return b
}

// Daño = (ATK + bonus) × (×2 si hay "ataque doble") ± 2 por tipo − reducción del defensor; si defiende, la mitad redondeada a la baja. Invulnerable → 0.
// strike: {} ataque normal · {bonus:n} golpe con ATK extra · {fixed:n} daño fijo (sin tipo; objetos y habilidades de «próximo ataque fijo»)
export function computeDamage(attacker, defender, ctx, strike = {}) {
  let typeMod = getTypeMod(attacker.type, defender.type), dmg
  if (typeMod > 0) typeMod += ctx.typeBonus || 0   // Estratega: muy eficaz pega un poco más
  if (strike.fixed != null) { dmg = strike.fixed; typeMod = 0 }
  else {
    const double = attacker.statuses.reduce((p, s) => p * (s.mult || 1), 1)
    dmg = Math.max(0, Math.round((attacker.attack + attackBonus(attacker, defender, ctx) + (strike.bonus || 0)) * double) + typeMod)
  }
  const reduce = defender.statuses.reduce((s, x) => s + (x.reduce || 0), 0)   // dmg_down + guard_next
  let damage = Math.max(0, dmg - reduce)
  if (hasStatus(defender, 'defend')) damage = Math.floor(damage / 2)         // Defender: mitad, redondeada a la baja
  if (hasStatus(defender, 'invulnerable')) damage = 0
  return { damage, typeMod }
}

/**
 * Aplica daño a una carta teniendo en cuenta, en este orden: el PROTECTOR (absorbe), la foto VSCO y ¡Que me caso!.
 * Consume 'guard_next' (gafas de sol / botella de agua) y 'vsco'.
 */
export function takeHit(card, dmg) {
  let c = { ...card, lastDamage: dmg }
  let rest = dmg, note
  const pr = card.statuses.find((s) => s.id === 'protector')
  if (pr && dmg > 0) {
    const soak = Math.min(pr.hp, dmg), left = pr.hp - soak
    rest = dmg - soak
    c = { ...c, statuses: left > 0 ? c.statuses.map((s) => (s === pr ? { ...s, hp: left } : s)) : c.statuses.filter((s) => s !== pr) }
    note = left > 0 ? `su protector absorbe ${soak}` : `su protector cae tras absorber ${soak}`
  }
  const spent = (list) => list.filter((s) => s.id !== 'vsco' && s.id !== 'guard_next')
  if (card.hp - rest <= 0) {
    const vsco = card.statuses.find((s) => s.id === 'vsco')
    if (vsco) return { card: { ...c, hp: vsco.hpSnapshot, statuses: spent(c.statuses) }, note: 'vuelve atrás en el tiempo' }
    if (card.ability === 'que_me_caso' && !card.passiveUsed) return { card: { ...c, hp: 1, passiveUsed: true, statuses: spent(c.statuses) }, note: 'aguanta con 1 HP' }
    // ✨ SEGUNDA OPORTUNIDAD: no es una baja. La carta renace con toda su vida y +2 de ataque (una sola vez); el motor (engine/index.js) la saca del campo
    // y la devuelve a la mano o a la baraja. Solo se conservan los poderes permanentes (turns ≥ 99), no los estados pasajeros.
    if (card.statuses.some((s) => s.id === 'second_chance')) {
      const keep = c.statuses.filter((s) => s.turns >= 99 && !['second_chance', 'defend', 'locked', 'guard_next', 'vsco'].includes(s.id))
      const boons = [...(c.boons ?? []), { id: 'reborn', icon: '✨', title: 'Renacida', desc: 'Usó su Segunda oportunidad: volvió de la caída con toda su vida y +2 de ataque.', tag: '+2', kind: 'buff', foot: 'Segunda oportunidad' }]
      return { card: { ...c, hp: c.maxHp, attack: c.attack + 2, statuses: keep, boons, revived: true }, note: 'renace con su Segunda oportunidad', revive: true }
    }
  }
  return { card: { ...c, hp: Math.max(0, card.hp - rest), statuses: spent(c.statuses) }, note }
}

/** Ataque REAL de una carta ahora mismo (para la interfaz): base + bonus de estados (+3 Rabia con ≤ ½ vida) × multiplicador. No incluye pasivas que dependen del rival o de la mano. */
export function liveAttack(card) {
  const sts = card.statuses ?? []
  const bonus = sts.reduce((s, x) => s + (x.bonusAtk || 0), 0) + (sts.some((s) => s.id === 'rage') && card.hp * 2 <= card.maxHp ? 3 : 0)
  const mult = sts.reduce((p, s) => p * (s.mult || 1), 1)
  return { base: card.attack, bonus, mult, total: Math.max(0, Math.round((card.attack + bonus) * mult)) }
}
