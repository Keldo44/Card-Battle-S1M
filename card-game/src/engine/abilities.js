import { ABILITY_INFO, ABILITY_TEXT } from '../data/abilityInfo.js'
import { ZAIDIN_NAMES } from '../data/groups.js'

// EXTENSIÓN (habilidades): una entrada por id (ids, nombres y textos en data/abilityInfo.js).
//  · passive:true → pasiva; su efecto está en engine/combat.js (bonos de ATK, takeHit) o en engine/index.js
// REGLA: una habilidad es un efecto que se activa ANTES de tu acción (1 vez por carta). NO gasta el turno: después eliges Atacar/Defender/Objeto/Cambiar.
//  · handler({ self, target, me, foe, coin }) → resultado con cualquiera de estos campos:
//      statusSelf / statusTarget {id,turns,...}   heal {flat|pctLost}   selfDamage n   draw n   steal:true   copyType:true
//      freeAction:true (2 acciones este turno)   itemsOnly:true (esas acciones solo pueden ser objetos)
//      endsTurn:true (la activación sí termina el turno: «pierdes este turno»)   banner:'texto'  log:'texto'
//      Para potenciar el siguiente ataque usa statusSelf atk_next {bonusAtk} o atk_fixed {value}
//  · aiOk(self, target, {me, foe}) → ¿le conviene a la IA usarla ahora?
// "Mano" = cartas vivas del banquillo (+ objetos en las habilidades que lo indican).
const hand = (p) => p.team.filter((c) => !c.fainted && c.uid !== p.activeUid)
const noStatus = (id) => (_s, t) => !t.statuses.some((x) => x.id === id)
const hurt = (f) => (s) => s.hp <= s.maxHp * f
const heal50 = { handler: () => ({ heal: { pctLost: 50 }, log: 'Recupera el 50% del HP perdido' }), aiOk: hurt(0.6) }
const atkUp = (n, t = 2) => ({ handler: () => ({ statusSelf: { id: 'atk_up', bonusAtk: n, turns: t }, log: `+${n} ATK durante ${t} turnos` }) })
const atkNext = (n) => ({ handler: () => ({ statusSelf: { id: 'atk_next', bonusAtk: n, turns: 99 }, log: `Su próximo ataque inflige +${n} ATK` }) })
const PASSIVE = { passive: true }

export const ABILITY_REGISTRY = {
  vibora_reina:    atkUp(2),
  presion_de_boa:  PASSIVE,                                     // engine/index.js (resolveStrike): bloquea el cambio del rival (estado 'locked')
  mar_desatada:    { handler: () => ({ statusSelf: { id: 'invulnerable', turns: 2 }, log: 'No recibe daño durante 2 turnos' }) },
  piercing:        { handler: () => ({ statusTarget: { id: 'frozen', turns: 1 }, log: 'El rival no puede hacer nada el próximo turno' }), aiOk: noStatus('frozen') },
  bomba_de_humo:   { handler: () => ({ statusSelf: { id: 'invulnerable', turns: 1 }, freeAction: true, itemsOnly: true, log: 'Se esconde un turno y puede usar 2 objetos seguidos' }),
                     aiOk: (_s, _t, { me }) => me.items.length > 0 },
  enfermera_de_guardia: { handler: () => ({ heal: { flat: 6 }, log: 'Recupera +6 HP' }), aiOk: (s) => s.hp <= s.maxHp - 4 },
  soy_arquitecta:  { handler: () => ({ statusSelf: { id: 'dmg_down', reduce: 5, turns: 2 }, log: 'Recibe −5 de daño durante 2 turnos' }) },
  poder_de_paleta: { handler: () => ({ statusSelf: { id: 'buff_paleta', bonusAtk: 2, turns: 2 }, log: '+2 ATK 2 turnos (luego pierde 2 HP)' }) },
  mojito_time:     { handler: () => ({ statusSelf: { id: 'regen', turns: 3 }, log: 'Recupera +3 HP al acabar su acción durante 3 turnos' }), aiOk: hurt(0.8) },
  furia_rumana:    atkNext(4),
  solo_se_ve_en_pilares: PASSIVE,                               // combat: +5 ATK el 12 de octubre
  a_veure_pero:    PASSIVE,                                     // engine/index.js: 50% de devolver un ataque (una vez)
  zaidin_power:    { handler: ({ me }) => { const n = hand(me).filter((c) => ZAIDIN_NAMES.includes(c.name)).length, b = Math.min(8, 2 * n)
                      return { statusSelf: b ? { id: 'atk_next', bonusAtk: b, turns: 99 } : null, log: `${n} carta(s) de Zaidín en mano: próximo ataque +${b} ATK` } } },
  paz_mental:      heal50,
  aprendiz_de_vibora: PASSIVE,                                  // combat: +4 ATK con una María en mano
  me_has_dejado_con_palabras: { handler: () => ({ heal: { flat: 7 }, log: 'El último ataque no la impresiona: +7 HP' }), aiOk: (s) => s.hp <= s.maxHp - 4 },
  como_te_la_devuelva: { handler: ({ self }) => ({ statusSelf: { id: 'atk_fixed', value: (self.lastDamage || 0) + 2, turns: 99 }, log: `Tu próximo ataque devuelve el último golpe (+2): ${(self.lastDamage || 0) + 2}` }) },
  que_me_caso:     PASSIVE,                                     // combat.takeHit: aguanta un golpe mortal con 1 HP
  no_me_ralles:    atkNext(3),
  nuevo_juego:     { handler: () => ({ statusSelf: { id: 'buff_nuevo_juego', bonusAtk: 2, turns: 2 }, log: '+2 ATK 2 turnos (luego se aburre)' }) },
  profeta_rural:   PASSIVE,                                     // index: inmune a habilidades rivales (los objetos sí le afectan)
  viene_el_profe:  { handler: () => ({ statusSelf: { id: 'dmg_down', reduce: 3, turns: 2 }, log: 'Recibe −3 de daño durante 2 turnos' }) },
  te_vas_a_enterar: atkUp(4),
  quien_es_david:  PASSIVE,                                     // combat: +2 ATK con un David en mano
  quien_es_xavier: PASSIVE,                                     // engine/team.js: +4 HP si Xavier está en tu equipo
  un_apano_y_listo: heal50,
  modo_tryhard:    { handler: ({ coin }) => { let n = 0; while (n < 3 && coin()) n++   // máx. 12 ATK (3 caras)
                      return { statusSelf: n ? { id: 'atk_next', bonusAtk: 4 * n, turns: 99 } : null, banner: `🪙 ${n} cara${n === 1 ? '' : 's'}`, log: `${n} cara(s): próximo ataque +${4 * n} ATK` } } },
  ya_se_me_ha_olvidado: { handler: ({ self }) => ({ heal: { flat: self.lastDamage || 0 }, log: `Recupera ${self.lastDamage || 0} HP` }), aiOk: (s) => (s.lastDamage || 0) >= 3 && s.hp < s.maxHp },
  modo_seductor:   { endsTurn: true, handler: () => ({ statusSelf: { id: 'atk_double', mult: 2, turns: 99 }, log: 'Ataque doble hasta vencer al rival' }) },
  forbidden_hug:   { handler: () => ({ statusTarget: { id: 'stun', turns: 2 }, log: '¡El rival queda aturdido 2 turnos (puede usar objetos o ser cambiado)!' }), aiOk: noStatus('stun') },
  que_hora_es:     { handler: () => ({ statusTarget: { id: 'frozen', turns: 1 }, log: 'El rival no puede hacer nada el próximo turno' }), aiOk: noStatus('frozen') },
  me_gusta_ahorrar: { handler: () => ({ draw: 2, log: 'Roba 2 cartas' }), aiOk: (_s, _t, { me }) => me.deck.length > 0 },
  multitasking:    { handler: () => ({ freeAction: true, statusSelf: { id: 'multitask', turns: 1 }, log: 'Objeto + acción este turno; luego se satura' }),
                     aiOk: (_s, _t, { me }) => me.items.length > 0 },
  me_voy_al_gym:   PASSIVE,                                     // index.canSwapPlayer: cambio sin restricciones
  esta_va_pal_vsco: { handler: ({ self }) => ({ statusSelf: { id: 'vsco', hpSnapshot: self.hp, turns: 99 }, log: 'Foto hecha' }) },
  esta_seguro_que_sube: { handler: ({ coin }) => { const heads = [coin(), coin(), coin()].filter(Boolean).length
                      return heads === 3
                        ? { statusSelf: { id: 'atk_fixed', value: 10, turns: 99 }, banner: '🪙🪙🪙 ¡Tres caras!', log: '3 caras: tu próximo ataque inflige 10 ATK' }
                        : { selfDamage: 5, banner: `🪙 ${heads}/3 caras`, log: `${heads}/3 caras: pierde 5 HP` } },
                     aiOk: (s) => s.hp > 8 },
  hoy_no_puedo:    PASSIVE,                                     // engine/index.js (canForceOff): anula efectos que fuercen salir del campo
  brasa:           PASSIVE,                                     // combat: +2 ATK con el interruptor "Llevo mechero"
  evil_router:     { handler: () => ({ freeAction: true, log: '2 acciones este turno' }) },
  furia_chihuahua: PASSIVE,                                     // combat: +2 ATK si el rival tiene más vida base
  botella_sobrando: { handler: ({ coin }) => coin()
                      ? { draw: 5, banner: '🪙 Cara', log: 'Cara: roba 5 cartas' }
                      : { selfDamage: 3, banner: '🪙 Cruz', log: 'Cruz: pierde 3 HP' } },
  english_tradition: { handler: () => ({ copyType: true, log: 'Copia el tipo del rival' }), aiOk: (s, t) => s.type !== t.type },
  matecito:        { endsTurn: true, handler: ({ coin }) => coin()
                      ? { heal: { flat: 6 }, banner: '🪙 Cara', log: 'Cara: +6 HP' }
                      : { statusSelf: { id: 'atk_next', bonusAtk: 3, turns: 99 }, banner: '🪙 Cruz', log: 'Cruz: próximo ataque +3 ATK' } },
  me_la_quedo:     { handler: () => ({ steal: true, log: 'Roba una carta de la mano rival' }), aiOk: (_s, _t, { foe }) => hand(foe).length + foe.items.length > 0 },
}

export const getAbilityName = (card) => ABILITY_INFO[card.ability] ?? null
export const getAbilityText = (card) => ABILITY_TEXT[card.ability] ?? null
export const isPassive = (card) => !!ABILITY_REGISTRY[card.ability]?.passive
/** Habilidad de ACCIÓN de la carta (undefined si es pasiva o no tiene). */
export const getUseAbility = (card) => {
  const d = ABILITY_REGISTRY[card.ability]
  return d && !d.passive ? { ...d, name: getAbilityName(card) } : undefined
}
/** ¿Puede un efecto del rival/objeto forzar a esta carta a salir del campo? (Hoy no puedo lo anula, salvo efectos "unpreventable".) */
export const canForceOff = (card, unpreventable = false) => unpreventable || card.ability !== 'hoy_no_puedo'
