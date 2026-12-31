import { useEffect, useRef } from 'react'
import { audio } from './audio.js'
import { AUDIO, itemSound, abilitySound } from './sounds.js'
import { getActive, KOS_TO_WIN } from '../engine/index.js'

/** ¿Te queda poca vida? Tu carta del campo ≤ AUDIO.LOW.hpFrac (con histéresis: `was` = ya estaba en peligro → hasta exitFrac) o te queda UNA baja para perder. Puro. */
export function isLowLife(state, was = false) {
  if (!state || state.winner) return false
  const me = state.players.p1, a = getActive(me)
  if (AUDIO.LOW.lastKo && me.faintedCount >= KOS_TO_WIN - 1) return true
  if (!a || !a.maxHp) return false
  return a.hp / a.maxHp <= (was ? AUDIO.LOW.exitFrac : AUDIO.LOW.hpFrac)
}

/** Sonido del COMIENZO de una animación (`fx` del motor): el golpe «se lanza», la habilidad se «carga», el objeto sale de la mano. Puro. */
export function fxSound(state, fx) {
  if (!fx || !state) return null
  if (fx.kind === 'attack') return 'attack'
  if (fx.kind === 'defend') return 'defend'
  if (fx.kind === 'item') return 'item_use'
  if (fx.kind === 'ability') { const a = state.players[fx.attacker] && getActive(state.players[fx.attacker]); return abilitySound(a?.type) }
  return null
}

/**
 * Sonidos del IMPACTO: compara el estado de antes y de después de aplicar una acción → [{ id, delay }]. Puro (sin audio): así se prueba sin navegador.
 * `fx` = la animación en curso cuando se aplicó (dice quién actuó y con qué: ataque, habilidad u objeto).
 */
export function battleSounds(prev, next, fx) {
  if (!prev || !next || prev === next) return []
  const out = [], push = (id, delay = 0) => out.push({ id, delay })
  const hurt = {}, healed = {}, gained = {}
  let fell = false
  for (const side of ['p1', 'p2']) {
    const a = prev.players[side], b = next.players[side]
    if (a.activeUid !== b.activeUid) push('card_move')
    if (b.team.length + b.items.length > a.team.length + a.items.length) push('card_draw', 80)
    if (b.faintedCount > a.faintedCount) fell = true
    const ca = a.team.find((c) => c.uid === a.activeUid), cb = b.team.find((c) => c.uid === a.activeUid)
    if (ca && cb) {
      if (cb.hp < ca.hp) hurt[side] = true
      if (cb.hp > ca.hp) healed[side] = true
      if ((cb.statuses?.length || 0) > (ca.statuses?.length || 0)) gained[side] = true
    }
  }
  const actor = fx?.attacker
  if (fx?.kind === 'item') push(itemSound(fx.item?.effect))              // el objeto trae su propio efecto (curar, dañar, mejorar…)
  else {
    if (hurt.p1 || hurt.p2) push(fx?.kind === 'attack' ? (next.lastHit?.typeMod > 0 ? 'hit_strong' : next.lastHit?.typeMod < 0 ? 'hit_weak' : 'hit') : 'hit')
    if (healed.p1 || healed.p2) push('heal', 60)
    for (const side of ['p1', 'p2']) if (gained[side]) push(actor && side === actor ? 'status_good' : 'status_bad', 120)
  }
  if (fell) push('death', AUDIO.DEATH_DELAY_MS)
  if (next.winner && !prev.winner) push(next.winner === 'p1' ? 'win' : 'lose', 900)
  else if (next.turn === 'p1' && prev.turn !== 'p1' && !next.pendingSwap && !next.winner) push('turn_start', 250)
  return out
}

/**
 * Banda sonora de un combate (PC y móvil): música de pelea en bucle, música tensa con poca vida, efectos de cartas, golpes, habilidades, objetos y muerte.
 * `game` = lo que devuelve useGameEngine. Va SIEMPRE antes de cualquier `return` temprano del componente (regla de los hooks).
 * Empieza cuando la partida está sincronizada y ha terminado el cara o cruz; al desmontar (o al acabar) la música se apaga con un fundido.
 */
export function useBattleAudio(game) {
  const { state, fx, synced, toss } = game
  const live = !!synced && !toss
  const prev = useRef(null), fxRef = useRef(null), low = useRef(false)
  fxRef.current = fx

  useEffect(() => { if (!live) return; audio.preload(); audio.play('card_shuffle'); audio.startBattle(); return () => audio.stopMusic() }, [live])
  useEffect(() => { if (!live || !fx) return; const id = fxSound(state, fx); if (id) audio.play(id) }, [fx?.key, live]) // eslint-disable-line
  useEffect(() => {
    if (!state) return
    const before = prev.current; prev.current = state
    if (!live) return
    for (const s of battleSounds(before, state, fxRef.current)) audio.play(s.id, { delay: s.delay })
    const l = isLowLife(state, low.current); low.current = l; audio.setTension(l)
    if (state.winner) audio.stopMusic()
  }, [state, live])
}
