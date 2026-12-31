import { buildPlayerCards, applyTeamPassives } from './team.js'
import { computeDamage, takeHit } from './combat.js'
import { getUseAbility, canForceOff } from './abilities.js'
import { getItemEffect, GUARD_EXTRA } from './items.js'
import { canAct, canSwap, canItem, tickStatuses, addStatus, hasStatus } from './statusEffects.js'

export const KOS_TO_WIN = 3
export const MAX_TEAM = 10
export const MAX_ITEMS = 8
export const HAND_LIMIT = 5 // con más personajes vivos que esto en el banquillo, una carta que renace (Segunda oportunidad) vuelve a la BARAJA en vez de a la mano
export const opponentOf = (id) => (id === 'p1' ? 'p2' : 'p1')
export const getActive = (p) => p.team.find((c) => c.uid === p.activeUid)
/** Quién debe actuar: el que tiene que reemplazar una carta caída, o el del turno. */
export const getActor = (s) => s.pendingSwap ?? s.turn
/** "Mano" = cartas vivas del banquillo. */
/** Banquillo: personajes vivos que no están en el campo. El PROTECTOR de «No puede sin su novio» (p.guardUid) está en el campo, no en la mano. */
export const handOf = (p) => p.team.filter((c) => !c.fainted && c.uid !== p.activeUid && c.uid !== p.guardUid)
/** Protector vivo de un jugador (o undefined). */
export const getGuard = (p) => (p.guardUid ? p.team.find((c) => c.uid === p.guardUid && !c.fainted) : undefined)
/** ¿Puede jugar este objeto ahora? (Solo «No puede sin su novio» tiene requisitos: ≥ 1 personaje en la mano y ningún protector ya en el campo.) */
export const itemPlayable = (p, item) => getItemEffect(item.effect)?.needsHand ? handOf(p).length > 0 && !getGuard(p) : true
/** Por qué NO puede cambiar de carta ahora: 'locked' (Presión de boa / sin acciones) · 'hp' (necesita MÁS de la mitad de vida) · null. */
export const swapBlock = (p) => {
  const a = getActive(p)
  if (a.ability === 'me_voy_al_gym') return null // pasiva: cambia sin restricciones
  if (!canSwap(a)) return 'locked'
  if (p.perks?.includes('cambio_libre')) return null // mejora «Cambio libre»: sin requisito de vida
  return a.hp * 2 > a.maxHp ? null : 'hp'
}
export const canSwapPlayer = (p) => swapBlock(p) === null
/** Acciones al empezar su turno: el protector de «No puede sin su novio» da +1 mientras siga en el campo. */
export const actionsFor = (p) => (getGuard(p) || hasStatus(getActive(p), 'protector') ? 2 : 1)
/** Objetos «gratis» por turno: la mejora «Manos rápidas» permite usar 2 objetos seguidos (el primero no gasta la acción). */
export const quickFor = (p) => (p.perks?.includes('manos_rapidas') ? 1 : 0)
/** ¿Puede usar objetos? (Bocadillo de lomo / estado «sin acciones» lo impiden.) */
export const canUseItems = (p) => (p.noItems || 0) === 0 && canItem(getActive(p))

const newPlayer = (id, name, counts) => {
  const { team, deck, items, perks = [] } = buildPlayerCards(counts)
  return { id, name, team, deck, items, perks, discard: [], activeUid: team[0].uid, faintedCount: 0, shots: 0, noItems: 0 }
}
/** decks = { p1?, p2? }: mazos del constructor ({ idCarta: unidades }); el que falte → mazo aleatorio. */
/** `opts.first` = 'p1' | 'p2': quién abre la batalla (resultado del cara o cruz; por defecto 'p1', como siempre). Se guarda en `state.first` para que la interfaz lo cuente. */
export const initialState = (decks = {}, { first = 'p1' } = {}) => {
  const players = { p1: newPlayer('p1', 'Tú', decks?.p1), p2: newPlayer('p2', 'Rival', decks?.p2) }
  const start = first === 'p2' ? 'p2' : 'p1'
  return {
    players, flags: { p1: { lighter: false, scarf: false, clover: players.p1.perks.includes('trebol') }, p2: { lighter: false, scarf: false, clover: players.p2.perks.includes('trebol') } },
    turn: start, first: start, pendingSwap: null, passAfterSwap: false, actionsLeft: actionsFor(players[start]), quick: quickFor(players[start]), itemsOnly: false,
    winner: null, lastHit: null, banner: null, revive: null, log: ['¡Comienza el duelo!'], turnSeq: 0,
  }
}

const mapCard = (p, uid, fn) => ({ ...p, team: p.team.map((c) => (c.uid === uid ? fn(c) : c)) })
// Aleatoriedad pre-tirada por la UI (action.rand) para que el reducer siga siendo puro. Agotada → 1 (cruz).
const rngFrom = (arr = []) => { let i = 0; return () => (i < arr.length ? arr[i++] : 1) }
// Moneda: el Trébol de la suerte fuerza CARA en la primera moneda que se lance (en todas las habilidades actuales cara es lo mejor).
const makeCoin = (flags, rng) => { let clover = !!flags.clover, used = false
  return { coin: () => { if (clover) { clover = false; used = true; return true } return rng() < 0.5 }, cloverUsed: () => used } }
const patchFlags = (state, id, patch) => ({ ...state.flags, [id]: { ...state.flags[id], ...patch } })
const healCard = (c, h) => ({ ...c, hp: Math.min(c.maxHp, c.hp + (h.flat ?? 0) + Math.floor(((c.maxHp - c.hp) * (h.pctLost ?? 0)) / 100)) })
const lines = (state, ...l) => [...l.filter(Boolean), ...state.log].slice(0, 30)

/** Roba hasta n cartas del mazo: los personajes van al equipo (máx. 10) y los objetos a la mano de objetos (máx. 8). */
function drawCards(p, n) {
  let team = p.team, items = p.items, left = n
  const deck = []
  for (const c of p.deck) {
    const isItem = c.kind === 'item'
    if (left > 0 && (isItem ? items.length < MAX_ITEMS : team.length < MAX_TEAM)) { left--; if (isItem) items = [...items, c]; else team = [...team, c] }
    else deck.push(c)
  }
  return { ...p, team: applyTeamPassives(team), items, deck }
}
/** Si no le queda ningún personaje vivo en el banquillo, juega otro del mazo inmediatamente (null si no hay → pierde). */
function withReplacement(p) {
  if (handOf(p).length) return p
  if (getGuard(p)) return { ...p, guardUid: null } // sin nadie más en el banquillo, el protector deja de proteger y queda disponible para salir
  const i = p.deck.findIndex((c) => c.kind === 'creature')
  if (i < 0) return null
  return { ...p, team: applyTeamPassives([...p.team, p.deck[i]]), deck: p.deck.filter((_, j) => j !== i) }
}
/** «Chicos, que chapamos»: el rival devuelve su carta activa a la mano. Hoy no puedo lo anula, salvo efectos unpreventable. */
function forceFoeSwap(foe, unpreventable) {
  const a = getActive(foe)
  if (!canForceOff(a, unpreventable)) return { foe, ok: false, log: `${a.name} anula el efecto (Hoy no puedo)` }
  if (handOf(foe).length) return { foe, ok: true }
  const rep = withReplacement(foe)
  return rep ? { foe: rep, ok: true } : { foe, ok: false, log: 'El rival no tiene a quién sacar' }
}

/** Termina una acción: si quedan acciones extra el turno sigue; si no, ticks de estados y pasa el turno. */
function endAction(state, actorId, newMe, newFoe, extra = {}, tick = true) {
  const foeId = opponentOf(actorId)
  const { turn: forcedTurn, keepTurn, ...rest } = extra // (`turn: undefined` no debe pisar el turno actual)
  const forced = !!(extra.winner || extra.pendingSwap)
  const base = { ...state, players: { [actorId]: newMe, [foeId]: newFoe }, lastHit: null, banner: null, revive: null, ...rest }
  if (!forced && keepTurn) return { ...base, quick: (state.quick ?? 0) - 1 } // «Manos rápidas»: el objeto no gasta la acción, el turno sigue
  if (!forced && state.actionsLeft > 1) return { ...base, actionsLeft: state.actionsLeft - 1 }
  const ticked = tick ? mapCard(newMe, newMe.activeUid, tickStatuses) : newMe
  const m = { ...ticked, noItems: Math.max(0, (ticked.noItems || 0) - 1) }
  const players = { [actorId]: m, [foeId]: newFoe }
  const turn = forcedTurn ?? foeId
  // «Defender» dura hasta que acaba el turno del rival: al empezar tu turno se retira
  players[turn] = mapCard(players[turn], players[turn].activeUid, (c) => (hasStatus(c, 'defend') ? { ...c, statuses: c.statuses.filter((s) => s.id !== 'defend') } : c))
  return { ...base, players, turn, turnSeq: (state.turnSeq ?? 0) + 1, actionsLeft: actionsFor(players[turn]), quick: quickFor(players[turn]), itemsOnly: false,
    pendingSwap: extra.pendingSwap ?? null, passAfterSwap: extra.passAfterSwap ?? false }
}

/**
 * Aplica el resultado de una habilidad u objeto (`res`) a las dos cartas activas y al jugador.
 * immune: el rival es inmune (Profeta rural) → se ignoran los efectos de habilidad sobre el rival. Los objetos pasan immune=false.
 */
function applyEffects(res, { active, foeActive, me, foe, rng, immune }) {
  let self = active, target = foeActive
  if (res.heal) self = healCard(self, res.heal)
  if (res.selfDamage) self = { ...self, hp: Math.max(1, self.hp - res.selfDamage) }
  if (res.statusSelf) self = addStatus(self, { ...res.statusSelf, fresh: true })
  if (res.copyType && !immune) self = { ...self, type: target.type, origType: self.origType ?? self.type }
  if (res.statusTarget && !immune) target = addStatus(target, res.statusTarget)
  if (res.setTypeTarget && !immune && target.type !== res.setTypeTarget) target = { ...target, type: res.setTypeTarget, origType: target.origType ?? target.type }
  let newMe = { ...mapCard(me, active.uid, () => self), ...(res.playerPatch || {}) }
  let newFoe = mapCard(foe, target.uid, () => target)
  let extraLog = null
  if (res.draw) { const before = newMe.team.length + newMe.items.length; newMe = drawCards(newMe, res.draw); extraLog = `Roba ${newMe.team.length + newMe.items.length - before} carta(s)` }
  if (res.steal && !immune) { // roba al azar entre el banquillo y los objetos del rival, sin ver cuál
    const pool = [...handOf(newFoe), ...newFoe.items]
    const stolen = pool.length ? pool[Math.floor(rng() * pool.length) % pool.length] : null
    if (stolen && stolen.kind === 'item' && newMe.items.length < MAX_ITEMS) {
      newFoe = { ...newFoe, items: newFoe.items.filter((c) => c.uid !== stolen.uid) }; newMe = { ...newMe, items: [...newMe.items, stolen] }; extraLog = 'Roba una carta de la mano rival'
    } else if (stolen && stolen.kind === 'creature' && newMe.team.length < MAX_TEAM) {
      newFoe = { ...newFoe, team: newFoe.team.filter((c) => c.uid !== stolen.uid) }; newMe = { ...newMe, team: applyTeamPassives([...newMe.team, stolen]) }; extraLog = 'Roba una carta de la mano rival'
    } else extraLog = 'No hay carta que robar'
  }
  return { newMe, newFoe, extraLog }
}

/**
 * Aplica a un jugador el resultado de un golpe sobre su carta: baja normal, ✨ Segunda oportunidad o nada.
 * Segunda oportunidad NO es una baja (faintedCount no sube): la carta sigue en el campo, marcada `reviving`, hasta que su dueño elige quién la sustituye
 * (SWAP pendiente); entonces vuelve a la mano (`reviveTo:'hand'`) o a la baraja (`'deck'`, si la mano ya está llena). Si no hay nadie más que sacar, se queda en el campo.
 */
function settleHit(p, card, hurt, revive, key) {
  const fainted = hurt.hp <= 0
  let np = { ...mapCard(p, card.uid, () => ({ ...hurt, fainted })), faintedCount: p.faintedCount + (fainted ? 1 : 0) }
  if (revive) {
    const rep = withReplacement(np) // (null → no hay otro personaje: se queda en el campo con toda su vida)
    if (!rep) return { np, fainted: false, won: false, pending: false, revive: { uid: card.uid, key, stays: true } }
    const to = handOf(rep).length >= HAND_LIMIT ? 'deck' : 'hand'
    return { np: mapCard(rep, card.uid, (c) => ({ ...c, reviving: true, reviveTo: to })), fainted: false, won: false, pending: true, revive: { uid: card.uid, key, stays: false, to } }
  }
  const rep = fainted ? withReplacement(np) : np
  const won = np.faintedCount >= KOS_TO_WIN || (fainted && !rep)
  return { np: rep ?? np, fainted, won, pending: fainted && !won, revive: null }
}
const reviveBanner = (name, key) => ({ key, text: `✨ ¡Segunda oportunidad! ${name} renace` })

/**
 * Golpe contra un jugador que tiene PROTECTOR («No puede sin su novio»): el protector recibe TODOS los golpes (ataques, habilidades de golpe y objetos)
 * con +GUARD_EXTRA de daño por golpe, calculado contra SU tipo. Si cae, cuenta como baja para quien golpea (va a descartes) y el defendido sigue jugando.
 */
function guardedStrike(state, actorId, me, foe, guardian, strike, ctx, rng, key, { tag, pre = [], item, banner, keep }) {
  const foeId = opponentOf(actorId), attacker = getActive(me), defended = getActive(foe)
  const { damage: base, typeMod } = computeDamage(attacker, guardian, ctx, strike)
  const damage = hasStatus(guardian, 'invulnerable') ? 0 : base + GUARD_EXTRA
  const { card: hurt, note } = takeHit(guardian, damage)
  const fainted = hurt.hp <= 0
  const clean = (c) => (item ? c : { ...c, statuses: c.statuses.filter((s) => s.id !== 'atk_next' && s.id !== 'atk_fixed' && !(fainted && s.id === 'atk_double')) })
  let newFoe = fainted
    ? { ...foe, team: foe.team.filter((c) => c.uid !== guardian.uid), discard: [...foe.discard, { ...hurt, fainted: true }], faintedCount: foe.faintedCount + 1, guardUid: null }
    : mapCard(foe, guardian.uid, () => hurt)
  const won = fainted && newFoe.faintedCount >= KOS_TO_WIN
  const head = item ? `${tag} golpea al protector ${guardian.name}` : tag ? `${attacker.name} usa ${tag}: golpea al protector ${guardian.name}` : `${attacker.name} golpea al protector ${guardian.name}`
  return endAction(state, actorId, mapCard(me, attacker.uid, clean), newFoe, {
    keepTurn: keep, winner: won ? actorId : null, lastHit: { uid: guardian.uid, damage, typeMod, key }, banner: banner ? { key, text: banner } : null,
    log: lines(state, ...pre, `${head} (−${damage}, +${GUARD_EXTRA} por proteger a ${defended.name})`, note && `${guardian.name} ${note}`, fainted && `${guardian.name} cae: cuenta como baja y ${defended.name} sigue en el campo`) })
}

/**
 * Golpe (ataque normal, habilidad de golpe u objeto de daño): daño, reflejo de Delia, KO, reemplazo, victoria.
 * opts: { tag (nombre de habilidad/objeto), pre (líneas de log previas), item (true → no consume bonos del atacante ni aplica Presión de boa), banner }
 */
function resolveStrike(state, actorId, me, foe, strike, rng, key, { tag, pre = [], item = false, banner, keep = false } = {}) {
  const foeId = opponentOf(actorId)
  const attacker = getActive(me), defender = getActive(foe)
  const ctx = { hand: handOf(me), lighter: !!state.flags[actorId].lighter, typeBonus: me.perks?.includes('estratega') ? 1 : 0 }
  const guardian = getGuard(foe)
  if (guardian) return guardedStrike(state, actorId, me, foe, guardian, strike, ctx, rng, key, { tag, pre, item, banner, keep })
  const { damage, typeMod } = computeDamage(attacker, defender, ctx, strike)
  const clean = (c, fainted) => (item ? c : { ...c, statuses: c.statuses.filter((s) => s.id !== 'atk_next' && s.id !== 'atk_fixed' && !(fainted && s.id === 'atk_double')) })
  const head = item ? `${tag} golpea a ${defender.name}` : tag ? `${attacker.name} usa ${tag}` : `${attacker.name} golpea a ${defender.name}`
  const bn = banner ? { key, text: banner } : null

  let d = defender
  if (defender.ability === 'a_veure_pero' && !defender.passiveUsed && damage > 0) {
    d = { ...d, passiveUsed: true }
    if (rng() < 0.5) { // Delia devuelve el ataque
      const { card: back, revive } = takeHit(attacker, damage)
      const r = settleHit(me, attacker, clean(back, false), revive, key)
      return endAction(state, actorId, r.np, mapCard(foe, defender.uid, () => d), {
        winner: r.won ? foeId : null, pendingSwap: r.pending ? actorId : null, passAfterSwap: true, turn: r.pending ? actorId : undefined, revive: r.revive,
        lastHit: { uid: attacker.uid, damage, typeMod, key }, banner: r.revive ? reviveBanner(attacker.name, key) : { key, text: '🪙 ¡Delia devuelve el ataque!' },
        log: lines(state, ...pre, head, `${defender.name} devuelve el ataque (−${damage})`, r.revive && `${attacker.name} renace con su Segunda oportunidad`, r.fainted && `${attacker.name} cae`) })
    }
  }
  const { card: hurt, note, revive } = takeHit(d, damage)
  let h = hurt
  if (!item && attacker.ability === 'presion_de_boa' && h.hp > 0 && defender.ability !== 'profeta_rural')
    h = addStatus(h, { id: 'locked', source: attacker.uid, turns: 99 })
  const r = settleHit(foe, defender, h, revive, key)

  // Poderes «Sanguijuela» y «Espinas» (solo en golpes del propio atacante, no de objetos): el atacante se cura / se pincha
  const extra = []
  let me2 = mapCard(me, attacker.uid, (c) => clean(c, r.fainted))
  if (!item && damage > 0) {
    const ls = attacker.statuses.find((s) => s.id === 'lifesteal'), th = !r.fainted && !revive && defender.statuses.find((s) => s.id === 'thorns')
    if (ls) { me2 = mapCard(me2, attacker.uid, (c) => healCard(c, { flat: ls.value })); extra.push(`${attacker.name} roba ${ls.value} HP`) }
    if (th) { me2 = mapCard(me2, attacker.uid, (c) => ({ ...c, hp: Math.max(1, c.hp - th.value) })); extra.push(`Las espinas hieren a ${attacker.name} (−${th.value})`) }
  }
  return endAction(state, actorId, me2, r.np, {
    keepTurn: keep, winner: r.won ? actorId : null, pendingSwap: r.pending ? foeId : null, // el rival elige su siguiente carta (gratis) y luego le toca
    revive: r.revive, lastHit: { uid: defender.uid, damage, typeMod, key }, banner: r.revive ? reviveBanner(defender.name, key) : bn,
    log: lines(state, ...pre, `${head} (−${damage})`, note && `${defender.name} ${note}`, ...extra, r.fainted && `${defender.name} cae`) })
}

/**
 * Reducer puro. Tu turno: 1 acción entre ATTACK · DEFEND · ITEM · SWAP (consume el turno, salvo acciones extra).
 * ABILITY es un efecto PREVIO (1 vez por carta) que no gasta el turno. PASS solo si no puedes actuar.
 */
export function reducer(state, action) {
  if (action.type === 'SET_FLAG') return { ...state, flags: patchFlags(state, action.player, { [action.flag]: action.value }) }
  if (state.winner) return state
  // Instrucción con número de turno (auto-paso / tiempo agotado): si el turno ya cambió, se ignora (nunca hay doble pase)
  if (action.turnSeq !== undefined && action.turnSeq !== (state.turnSeq ?? 0)) return state
  const actorId = getActor(state), foeId = opponentOf(actorId)
  const me = state.players[actorId], foe = state.players[foeId]
  const active = getActive(me), foeActive = getActive(foe)
  const pending = !!state.pendingSwap
  const rng = rngFrom(action.rand), key = action.key ?? 0

  switch (action.type) {
    case 'ATTACK': {
      if (pending || !canAct(active) || state.itemsOnly) return state
      const fixed = active.statuses.find((s) => s.id === 'atk_fixed') // «Como te la devuelva» / «Esta seguro que sube»
      return resolveStrike(state, actorId, me, foe, fixed ? { fixed: fixed.value } : {}, rng, key)
    }
    case 'DEFEND': { // el próximo turno rival recibirás la mitad del daño, redondeada a la baja
      if (pending || !canAct(active) || state.itemsOnly) return state
      const defending = mapCard(me, active.uid, (c) => addStatus(c, { id: 'defend', turns: 99 }))
      return endAction(state, actorId, defending, foe, { log: lines(state, `${active.name} se defiende: recibirá la mitad de daño`) })
    }
    case 'ABILITY': {
      const def = getUseAbility(active)
      if (pending || !def || active.abilityUsed || !canAct(active) || state.itemsOnly) return state
      const { coin, cloverUsed } = makeCoin(state.flags[actorId], rng)
      const res = def.handler({ self: active, target: foeActive, me, foe, coin })
      const immune = foeActive.ability === 'profeta_rural' // Profeta rural: las habilidades no le afectan
      const st = cloverUsed() ? { ...state, flags: patchFlags(state, actorId, { clover: false }) } : state
      const { newMe, newFoe, extraLog } = applyEffects(res, { active: { ...active, abilityUsed: true }, foeActive, me, foe, rng, immune })
      const pre = [`${active.name} activa ${def.name}`, res.log, extraLog, immune && (res.statusTarget || res.steal || res.copyType) && `${foeActive.name} es inmune a las habilidades`]
      const banner = res.banner ? { key, text: res.banner } : null
      if (res.endsTurn) return endAction(st, actorId, newMe, newFoe, { banner, log: lines(st, ...pre) })
      // Efecto previo: NO gasta el turno; después eliges tu acción. freeAction/itemsOnly dan acciones extra.
      return { ...st, players: { [actorId]: newMe, [foeId]: newFoe }, lastHit: null, banner, log: lines(st, ...pre),
        ...(res.freeAction ? { actionsLeft: Math.max(st.actionsLeft, 2), itemsOnly: !!res.itemsOnly } : {}) }
    }
    case 'ITEM': { // usar un objeto de tu mano de objetos: gasta una acción
      const item = me.items.find((i) => i.uid === action.uid)
      const def = item && getItemEffect(item.effect)
      if (!def || pending || !canUseItems(me) || !itemPlayable(me, item)) return state
      const { coin, cloverUsed } = makeCoin(state.flags[actorId], rng)
      const res = def.handler({ self: active, target: foeActive, me, foe, coin, flags: state.flags[actorId] })
      const { newMe: m0, newFoe: f0, extraLog } = applyEffects(res, { active, foeActive, me, foe, rng, immune: false })
      let newMe = { ...m0, items: m0.items.filter((i) => i.uid !== item.uid), discard: [...m0.discard, item] } // el objeto usado va a descartes
      let guardLog = null
      if (res.guard) { // «No puede sin su novio»: el elegido (action.guardUid) o, si no se indica, el personaje de la mano con más vida
        const cand = handOf(me), pick = cand.find((c) => c.uid === action.guardUid) ?? [...cand].sort((a, b) => b.hp - a.hp)[0]
        newMe = { ...newMe, guardUid: pick.uid }; guardLog = `${pick.name} sale como protector de ${active.name}`
      }
      const st = { ...state, flags: patchFlags(state, actorId, { ...(res.flagSet || {}), ...(cloverUsed() ? { clover: false } : {}) }) }
      const pre = [`${me.name} usa ${item.name}`, res.log, guardLog, extraLog]
      const keep = (state.quick ?? 0) > 0 && quickFor(me) > 0 // Manos rápidas: primer objeto del turno gratis
      const quickBanner = keep ? '✋ Manos rápidas: sigues jugando' : null
      if (res.strike) return resolveStrike(st, actorId, newMe, f0, res.strike, rng, key, { tag: item.name, pre: pre.slice(1), item: true, banner: res.banner ?? quickBanner, keep })
      let newFoe = f0, extra = { keepTurn: keep, banner: res.banner || quickBanner ? { key, text: res.banner ?? quickBanner } : null, log: lines(st, ...pre) }
      if (res.forceSwap) {
        const r = forceFoeSwap(f0, res.unpreventable)
        newFoe = r.foe
        if (r.ok) extra = { ...extra, pendingSwap: foeId, log: lines(st, ...pre, `${getActive(f0).name} vuelve a la mano`) }
        else extra = { ...extra, log: lines(st, ...pre, r.log) }
      }
      return endAction(st, actorId, newMe, newFoe, extra)
    }
    case 'PASS': { // solo si la carta no puede actuar (aturdida / sin acciones) o solo quedan objetos
      if (pending || (canAct(active) && !state.itemsOnly)) return state
      return endAction(state, actorId, me, foe, { log: lines(state, `${active.name} no puede actuar y pasa`) })
    }
    case 'TIMEOUT': { // inactividad: se pierden las acciones que quedaran y pasa el turno (la carta caída se resuelve con SWAP, ver engine/turn.js)
      if (pending) return state
      return endAction({ ...state, actionsLeft: 1, quick: 0 }, actorId, me, foe, { log: lines(state, `⏱ Se acabó el tiempo: ${active.name} pierde el turno`) })
    }
    case 'SWAP': {
      const target = me.team.find((c) => c.uid === action.uid)
      if (!target || target.fainted || target.uid === me.activeUid || target.uid === me.guardUid) return state
      if (!pending && (!canSwapPlayer(me) || state.itemsOnly)) return state
      // Se DESCARTA la carta saliente: la caída (boca abajo en el campo) al reemplazarla, y la que cambias voluntariamente (Cambiar).
      // Vuelven sin descartarse: la devuelta a la mano por «Chicos, que chapamos» y la que RENACE con ✨ Segunda oportunidad (a la mano o a la baraja).
      const reviving = pending && !!active.reviving, dead = pending ? active.fainted : true
      let team = me.team, deck = me.deck, discard = me.discard
      if (reviving) {
        const back = { ...active, reviving: false, reviveTo: undefined }
        if (active.reviveTo === 'deck') { team = team.filter((c) => c.uid !== active.uid); const at = Math.floor(rng() * (deck.length + 1)); deck = [...deck.slice(0, at), back, ...deck.slice(at)] }
        else team = team.map((c) => (c.uid === active.uid ? back : c))
      } else if (dead) { team = team.filter((c) => c.uid !== active.uid); discard = [...discard, active] }
      // Mejoras «Relevo fresco» (la que entra se cura 3) y «Revancha» (tras una baja real, la que entra hace +3 en su primer ataque)
      const entering = (c) => { let x = c; if (me.perks?.includes('relevo')) x = healCard(x, { flat: 3 }); if (pending && active.fainted && me.perks?.includes('revancha')) x = addStatus(x, { id: 'atk_next', bonusAtk: 3, turns: 99, src: 'shrine' }); return x }
      team = team.map((c) => (c.uid === target.uid ? entering(c) : c))
      const newMe = { ...me, team, deck, discard, activeUid: target.uid }
      if (pending) {
        const players = { ...state.players, [actorId]: newMe }
        const turn = state.passAfterSwap ? foeId : state.turn
        return { ...state, players, pendingSwap: null, turn, turnSeq: (state.turnSeq ?? 0) + 1, passAfterSwap: false, actionsLeft: actionsFor(players[turn]), quick: quickFor(players[turn]), itemsOnly: false,
          lastHit: null, banner: null, revive: null, log: lines(state, `${me.name} saca a ${target.name}`) }
      }
      // Al salir Bea del campo, se levanta el bloqueo de "Presión de boa"
      const newFoe = mapCard(foe, foeActive.uid, (c) => ({ ...c, statuses: c.statuses.filter((s) => !(s.id === 'locked' && s.source === active.uid)) }))
      return endAction(state, actorId, newMe, newFoe, { log: lines(state, `${me.name} descarta a ${active.name} y saca a ${target.name}`) }, false)
    }
    default: return state
  }
}
