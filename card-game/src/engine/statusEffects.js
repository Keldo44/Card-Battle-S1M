// EXTENSIÓN (estados). Campos de un estado en una carta: { id, turns, fresh?, bonusAtk?, mult?, reduce?, source?, hp?, ... }
//  · canAct:false bloquea atacar/habilidad · canSwap:false bloquea cambiar de carta · canItem:false bloquea usar objetos
//  · onTick: se ejecuta al final de cada turno del dueño · onExpire: al agotarse los turnos
//  · fresh: estado puesto este turno sobre uno mismo; empieza a contar desde el turno siguiente
//  · STACKABLE: al añadir otro igual se SUMAN los bonusAtk (p. ej. varios chupitos antes de golpear)
const STACKABLE = new Set(['atk_next'])
export const addStatus = (c, st) => {
  const prev = c.statuses.find((x) => x.id === st.id)
  const merged = prev && STACKABLE.has(st.id) ? { ...st, bonusAtk: (prev.bonusAtk || 0) + (st.bonusAtk || 0) } : st
  return { ...c, statuses: [...c.statuses.filter((x) => x.id !== st.id), { ...merged }] }
}

// icon/kind/desc/tag son SOLO para la interfaz (StatusBadges.jsx): kind 'buff' | 'debuff' | 'neutral'; desc(s) = explicación al pasar el ratón;
// tag(s) = valor corto sobre el icono (si no hay, se muestra el nº de turnos). EXTENSIÓN: al añadir un estado, rellena también estos campos.
export const STATUS_REGISTRY = {
  stun:         { label: 'Aturdido', canAct: false, icon: '😵', kind: 'debuff', desc: () => 'No puede atacar ni usar su habilidad. Sí puede usar objetos y ser cambiada.' },
  frozen:       { label: 'Sin acciones', canAct: false, canSwap: false, canItem: false, icon: '🧊', kind: 'debuff', desc: () => 'No puede hacer nada: ni atacar, ni cambiar de carta, ni usar objetos.' },
  locked:       { label: 'No puede cambiar', canSwap: false, icon: '⛓️', kind: 'debuff', desc: () => 'No puede ser cambiada mientras siga en el campo la carta que la bloquea.' },
  invulnerable: { label: 'Invulnerable', icon: '✨', kind: 'buff', desc: () => 'No recibe daño.' },
  regen:        { label: 'Regenera +3', onTick: (c) => ({ ...c, hp: Math.min(c.maxHp, c.hp + 3) }), icon: '💚', kind: 'buff', desc: () => 'Recupera 3 HP al final de cada uno de sus turnos.', tag: () => '+3' },
  atk_up:       { label: (s) => `+${s.bonusAtk} ATK`, icon: '💪', kind: 'buff', desc: (s) => `Su ataque sube +${s.bonusAtk} mientras dure.`, tag: (s) => `+${s.bonusAtk}` },
  atk_next:     { label: (s) => `Próx. ataque +${s.bonusAtk}`, icon: '🔺', kind: 'buff', desc: (s) => `Su próximo ataque inflige +${s.bonusAtk} de daño. Se acumula con otros bonus iguales.`, tag: (s) => `+${s.bonusAtk}` },
  atk_double:   { label: 'Ataque ×2', icon: '⚡', kind: 'buff', desc: () => 'Su ataque inflige el doble de daño.', tag: () => '×2' },
  dmg_down:     { label: (s) => `−${s.reduce} daño recibido`, icon: '🧱', kind: 'buff', desc: (s) => `Recibe ${s.reduce} de daño menos en cada golpe mientras dure.`, tag: (s) => `−${s.reduce}` },
  defend:       { label: '🛡 Defendiendo (½ daño)', icon: '🛡️', kind: 'buff', desc: () => 'Defendiendo: recibe la mitad del daño (redondeado a la baja) hasta que acabe el turno del rival.', tag: () => '½' }, // acción Defender: dura hasta que acaba el turno rival (engine/index.js endAction)
  atk_fixed:    { label: (s) => `Próx. ataque = ${s.value}`, icon: '🎯', kind: 'neutral', desc: (s) => `Su próximo ataque inflige exactamente ${s.value} de daño, sin ventaja ni desventaja de tipo.`, tag: (s) => `${s.value}` }, // el próximo ataque inflige daño FIJO (sin tipo)
  guard_next:   { label: (s) => `Próx. golpe −${s.reduce}`, icon: '🕶️', kind: 'buff', desc: (s) => `El próximo golpe que reciba hará ${s.reduce} menos de daño. Se gasta al recibirlo.`, tag: (s) => `−${s.reduce}` }, // se consume al recibir un golpe (engine/combat.js)
  protector:    { label: (s) => `🛡 Protector ${s.hp} HP`, icon: '🛡️', kind: 'buff', desc: (s) => `Un protector absorbe el daño (le quedan ${s.hp} HP). Mientras viva: +${s.bonusAtk ?? 0} de ataque y 1 acción extra por turno.`, tag: (s) => `${s.hp}` }, // absorbe daño; +ATK; +1 acción/turno (engine/index.js)
  vsco:         { label: 'Foto VSCO', icon: '📷', kind: 'buff', desc: () => 'Foto hecha: si el próximo ataque la derrota, vuelve atrás en el tiempo y recupera la vida que tenía.', tag: () => '' },
  second_chance: { label: 'Segunda oportunidad', icon: '✨', kind: 'buff', special: true, desc: () => 'La primera vez que fuese a caer, NO cuenta como baja: renace con toda su vida y +2 de ataque, y vuelve a la mano (o a la baraja si la mano está llena).', tag: () => '1' },
  lifesteal:    { label: (s) => `Roba vida +${s.value}`, icon: '🩸', kind: 'buff', desc: (s) => `Cada golpe que da le cura ${s.value} HP.`, tag: (s) => `+${s.value}` },
  thorns:       { label: (s) => `Espinas ${s.value}`, icon: '🌵', kind: 'buff', desc: (s) => `Quien la golpea recibe ${s.value} de daño de vuelta (sin matar: deja al menos 1 HP).`, tag: (s) => `${s.value}` },
  rage:         { label: 'Rabia', icon: '😡', kind: 'buff', desc: () => 'Con la mitad de vida o menos, su ataque sube +3.', tag: () => '+3' },
  buff_paleta:  { label: (s) => `+${s.bonusAtk} ATK`, onExpire: (c) => ({ ...c, hp: Math.max(1, c.hp - 2) }), icon: '🎨', kind: 'buff', desc: (s) => `+${s.bonusAtk} de ataque mientras dure. Al acabar, pierde 2 HP.`, tag: (s) => `+${s.bonusAtk}` },
  buff_nuevo_juego: { label: (s) => `+${s.bonusAtk} ATK`, onExpire: (c) => addStatus(c, { id: 'stun', turns: 1 }), icon: '🎮', kind: 'buff', desc: (s) => `+${s.bonusAtk} de ataque mientras dure. Al acabar, se aburre y queda aturdida 1 turno.`, tag: (s) => `+${s.bonusAtk}` },
  multitask:    { label: 'Multitasking', onExpire: (c) => addStatus(c, { id: 'stun', turns: 1 }), icon: '🌀', kind: 'debuff', desc: () => 'Atención dividida: este turno puede usar un objeto y actuar. Después se satura y queda aturdida 1 turno.' },
}
export const statusLabel = (s) => { const l = STATUS_REGISTRY[s.id]?.label ?? s.id; return typeof l === 'function' ? l(s) : l }

const all = (card, key) => card.statuses.every((s) => STATUS_REGISTRY[s.id]?.[key] !== false)
export const canAct = (card) => all(card, 'canAct')
export const canSwap = (card) => all(card, 'canSwap')
export const canItem = (card) => all(card, 'canItem')
export const hasStatus = (card, id) => card.statuses.some((s) => s.id === id)

export const tickStatuses = (card) => {
  let c = card
  const next = [], expired = []
  for (const s of card.statuses) {
    if (s.fresh) { next.push({ ...s, fresh: false }); continue }
    const h = STATUS_REGISTRY[s.id]?.onTick
    if (h) c = h(c)
    if (s.turns - 1 > 0) next.push({ ...s, turns: s.turns - 1 }); else expired.push(s)
  }
  c = { ...c, statuses: next }
  expired.forEach((s) => { const h = STATUS_REGISTRY[s.id]?.onExpire; if (h) c = h(c) })
  return c
}

/** Datos de interfaz de un estado: { icon, kind, title, desc, tag, turns } (StatusBadges.jsx). */
const SRC = { forge: 'Poder de la Forja', shrine: 'Mejora del Santuario' }
export const statusInfo = (s) => {
  const r = STATUS_REGISTRY[s.id] ?? {}
  return { icon: r.icon ?? '❔', kind: r.kind ?? 'neutral', title: statusLabel(s), desc: r.desc?.(s) ?? '', tag: r.tag ? r.tag(s) : null, turns: s.turns < 50 ? s.turns : null, foot: SRC[s.src], special: !!r.special }
}
