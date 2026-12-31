// Simulación de partidas completas (movimientos legales aleatorios vs. IA) para detectar fallos del motor.  npm test
import { describe, it, expect } from 'vitest'
import { reducer, initialState, getActor, getActive, handOf, canSwapPlayer, canUseItems, KOS_TO_WIN, MAX_TEAM, MAX_ITEMS, itemPlayable } from './index.js'
import { aiPick } from './ai.js'
import { canAct } from './statusEffects.js'
import { getUseAbility, ABILITY_REGISTRY } from './abilities.js'
import { ITEM_REGISTRY } from './items.js'
import { CHARACTERS, ITEMS } from '../data/cards.js'

const rand = () => Array.from({ length: 24 }, Math.random)
const pickRandom = (a) => a[Math.floor(Math.random() * a.length)]

function randomLegal(state, side) {
  const me = state.players[side], active = getActive(me), moves = []
  if (state.pendingSwap === side) return { type: 'SWAP', uid: pickRandom(handOf(me)).uid }
  if (canAct(active) && !state.itemsOnly) moves.push({ type: 'ATTACK' }, { type: 'ATTACK' }, { type: 'DEFEND' })
  const def = getUseAbility(active)
  if (def && !active.abilityUsed && canAct(active) && !state.itemsOnly) moves.push({ type: 'ABILITY' })
  if (canUseItems(me)) me.items.filter((i) => itemPlayable(me, i)).forEach((i) => moves.push({ type: 'ITEM', uid: i.uid }))
  if (canSwapPlayer(me) && !state.itemsOnly) handOf(me).forEach((c) => moves.push({ type: 'SWAP', uid: c.uid }))
  if (!canAct(active) || state.itemsOnly) moves.push({ type: 'PASS' })
  return pickRandom(moves)
}

function invariants(s) {
  const seen = new Set()
  for (const p of Object.values(s.players)) {
    expect(p.faintedCount).toBeLessThanOrEqual(KOS_TO_WIN)
    expect(p.team.length).toBeLessThanOrEqual(MAX_TEAM + 1)
    expect(p.items.length).toBeLessThanOrEqual(MAX_ITEMS)
    expect(getActive(p)).toBeTruthy()
    for (const c of [...p.team, ...p.items, ...p.deck, ...p.discard]) { expect(seen.has(c.uid)).toBe(false); seen.add(c.uid) }
    for (const c of p.team) { expect(c.hp).toBeGreaterThanOrEqual(0); expect(c.hp).toBeLessThanOrEqual(c.maxHp) }
  }
}

describe('catálogo', () => {
  it('todas las habilidades e items del catálogo tienen implementación', () => {
    for (const c of CHARACTERS) expect(ABILITY_REGISTRY[c.ability], `${c.file}: ${c.ability}`).toBeTruthy()
    for (const i of ITEMS) expect(ITEM_REGISTRY[i.effect], `${i.file}: ${i.effect}`).toBeTruthy()
  })
})

describe('partidas simuladas', () => {
  it('300 partidas terminan sin errores, sin estados atascados y con invariantes correctos', () => {
    let wins = 0, itemsUsed = 0
    for (let g = 0; g < 300; g++) {
      let s = initialState()
      for (let step = 0; step < 600 && !s.winner; step++) {
        const side = getActor(s)
        const action = { ...(side === 'p2' ? aiPick(s) : randomLegal(s, side)), rand: rand(), key: step }
        const next = reducer(s, action)
        expect(next, `acción ignorada por el reducer: ${JSON.stringify(action)}`).not.toBe(s)
        if (action.type === 'ITEM') itemsUsed++
        s = next; invariants(s)
      }
      if (s.winner) wins++
    }
    expect(wins).toBeGreaterThan(250) // casi todas acaban (algunas pueden alargarse con curaciones)
    expect(itemsUsed).toBeGreaterThan(0)
  })
})

// ── Escenarios concretos ──────────────────────────────────────────────────────
import { instantiate, instantiateItem } from './team.js'
const ch = (file) => instantiate(CHARACTERS.find((c) => c.file === file))
const itemOf = (file) => instantiateItem(ITEMS.find((c) => c.file === file))
/** Estado de prueba: p1 y p2 con cartas elegidas. */
function setup({ a = '03.png', b = '19.png', bench1 = ['01.png'], bench2 = ['17.png', '26.png'], items1 = [], items2 = [], deck1 = [] } = {}) {
  const s = initialState()
  const mk = (p, act, bench, items, deck = []) => { const t = [ch(act), ...bench.map(ch)]; return { ...p, team: t, activeUid: t[0].uid, items: items.map(itemOf), deck, discard: [] } }
  return { ...s, players: { p1: mk(s.players.p1, a, bench1, items1, deck1.map(itemOf)), p2: mk(s.players.p2, b, bench2, items2) } }
}
const act = (s, a) => reducer(s, { ...a, rand: Array(24).fill(0.1), key: 1 }) // rand 0.1 → cara
const A = (s, side = 'p1') => getActive(s.players[side])

describe('objetos', () => {
  it('Cerveza caña: +6 HP (con tope), el objeto va a descartes y pasa el turno', () => {
    let s = setup({ items1: ['60.png'] }); s.players.p1.team[0].hp = 10
    const uid = s.players.p1.items[0].uid
    s = act(s, { type: 'ITEM', uid })
    expect(A(s).hp).toBe(16); expect(s.players.p1.items.length).toBe(0); expect(s.players.p1.discard.length).toBe(1); expect(s.turn).toBe('p2')
  })
  it('Chapa de botella: 3 de daño fijo al rival', () => {
    let s = setup({ items1: ['54.png'] }); const hp = A(s, 'p2').hp
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(A(s, 'p2').hp).toBe(hp - 3)
  })
  it('Gafas de sol: reducen 5 el siguiente golpe y se consumen', () => {
    let s = setup({ a: '03.png', b: '22.png', items1: ['48.png'] }) // Raúl (ATK 7, F) vs Mar (V): F es débil contra V
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid })
    const hp = A(s).hp; s = act(s, { type: 'ATTACK' }); expect(hp - A(s).hp).toBe(0) // 7 ATK −2 (resiste) = 5, −5 de las gafas; expect(A(s).statuses.some((x) => x.id === 'guard_next')).toBe(false)
  })
  it('No puede sin su novio: sale un 2.º personaje de la mano como protector; recibe los golpes con +3 y das 2 acciones por turno', () => {
    let s = setup({ items1: ['53.png'], a: '03.png', b: '19.png' }); const mine = A(s).hp
    const guard = handOf(s.players.p1)[0]
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid, guardUid: guard.uid })
    expect(s.players.p1.guardUid).toBe(guard.uid); expect(handOf(s.players.p1).some((c) => c.uid === guard.uid)).toBe(false)
    const gHp = s.players.p1.team.find((c) => c.uid === guard.uid).hp
    s = act(s, { type: 'ATTACK' }) // el rival ataca: el golpe va al protector (+3), no a tu carta
    expect(A(s).hp).toBe(mine); expect(s.players.p1.team.find((c) => c.uid === guard.uid).hp).toBeLessThan(gHp - 2)
    expect(s.turn).toBe('p1'); expect(s.actionsLeft).toBe(2)
  })
  it('No puede sin su novio: necesita ≥ 1 personaje en la mano; si cae el protector es una baja y el defendido sigue', () => {
    const solo = setup({ items1: ['53.png'], a: '03.png', b: '19.png', bench1: [] })
    { const r = act(solo, { type: 'ITEM', uid: solo.players.p1.items[0].uid }); expect(r.players.p1.guardUid).toBeFalsy(); expect(r.players.p1.items.length).toBe(1) }
    let s = setup({ items1: ['53.png'], a: '03.png', b: '19.png' }); const g = handOf(s.players.p1)[0]
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid, guardUid: g.uid })
    s = { ...s, players: { ...s.players, p1: { ...s.players.p1, team: s.players.p1.team.map((c) => (c.uid === g.uid ? { ...c, hp: 1 } : c)) } } }
    const mine = A(s).uid; s = act(s, { type: 'ATTACK' })
    expect(s.players.p1.faintedCount).toBe(1); expect(s.players.p1.guardUid).toBeNull(); expect(s.players.p1.discard.some((c) => c.uid === g.uid)).toBe(true); expect(A(s).uid).toBe(mine); expect(s.pendingSwap).toBeNull()
  })
  it('Chicos, que chapamos: el rival elige otra carta y la anterior vuelve a su mano (no a descartes)', () => {
    let s = setup({ items1: ['52.png'] }); const old = A(s, 'p2').uid
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid })
    expect(s.pendingSwap).toBe('p2')
    s = act(s, { type: 'SWAP', uid: handOf(s.players.p2)[0].uid })
    expect(A(s, 'p2').uid).not.toBe(old); expect(s.players.p2.team.some((c) => c.uid === old)).toBe(true); expect(s.players.p2.discard.length).toBe(0); expect(s.turn).toBe('p2')
  })
  it('Chupitos: el tercero hace triple efecto y se acumulan', () => {
    let s = setup({ items1: ['67.png', '68.png', '69.png'] })
    for (let i = 0; i < 3; i++) { s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); s = { ...s, turn: 'p1', actionsLeft: 1 } }
    expect(A(s).statuses.find((x) => x.id === 'atk_next').bonusAtk).toBe(2 + 2 + 6)
  })
  it('Trébol de la suerte: fuerza cara en la próxima moneda (Matecito → +6 HP)', () => {
    let s = setup({ a: '77.png', items1: ['Carta-25.png'] }); s.players.p1.team[0].hp = 1
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); s = { ...s, turn: 'p1', actionsLeft: 1 }
    s = reducer(s, { type: 'ABILITY', rand: Array(24).fill(0.99), key: 1 }) // sin trébol saldría cruz
    expect(A(s).hp).toBe(7); expect(s.flags.p1.clover).toBe(false)
  })
  it('Bomba de humo: 2 acciones solo de objetos (atacar se ignora, pasar termina)', () => {
    let s = setup({ a: '05.png', items1: ['60.png', '65.png'] })
    s = act(s, { type: 'ABILITY' }); expect(s.itemsOnly).toBe(true); expect(s.actionsLeft).toBe(2)
    expect(act(s, { type: 'ATTACK' })).toBe(s)
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(s.turn).toBe('p1')
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(s.turn).toBe('p2'); expect(s.itemsOnly).toBe(false)
  })
  it('Bocadillo de lomo: +10 HP y bloquea objetos el siguiente turno propio', () => {
    let s = setup({ items1: ['63.png', '60.png'] }); s.players.p1.team[0].hp = 5
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(A(s).hp).toBe(15)
    s = act(s, { type: 'ATTACK' })                                   // turno rival
    expect(canUseItems(s.players.p1)).toBe(false); expect(act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid })).toBe(s)
    s = act(s, { type: 'ATTACK' }); s = act(s, { type: 'ATTACK' })   // p1 ataca, p2 ataca
    expect(canUseItems(s.players.p1)).toBe(true)
  })
  it('Picadura de la cobra gay: cambia el tipo rival a Víbora', () => {
    let s = setup({ items1: ['70.png'] }); s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(A(s, 'p2').type).toBe('V')
  })
  it('Cartón de bingo: roba hasta 5 cartas (personajes → equipo, objetos → mano de objetos)', () => {
    let s = setup({ items1: ['72.png'], deck1: ['60.png', '65.png', '66.png'] })
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(s.players.p1.items.length).toBe(3); expect(s.players.p1.deck.length).toBe(0)
  })
})

describe('reglas de turno', () => {
  it('ventaja de tipo plana: +2 muy eficaz, −2 resistido', () => {
    let s = setup({ a: '30.png', b: '03.png' }) // Joan (A, ATK 4) vence a Mar (V)
    const hp = A(s, 'p2').hp; s = act(s, { type: 'ATTACK' }); expect(hp - A(s, 'p2').hp).toBe(6)
    let r = setup({ a: '03.png', b: '30.png' }) // Mar (V, ATK 3) contra Joan (A): resiste
    const h2 = A(r, 'p2').hp; r = act(r, { type: 'ATTACK' }); expect(h2 - A(r, 'p2').hp).toBe(1)
  })
  it('Defender: el rival hace la mitad redondeada a la baja y el estado se retira al empezar tu turno', () => {
    let s = setup({ a: '03.png', b: '23.png' }) // Iván F (ATK 7) vs Mar V: −2 → 5 → mitad = 2
    s = act(s, { type: 'DEFEND' }); expect(s.turn).toBe('p2')
    const hp = A(s).hp; s = act(s, { type: 'ATTACK' }); expect(hp - A(s).hp).toBe(2)
    expect(A(s).statuses.some((x) => x.id === 'defend')).toBe(false)
  })
  it('las habilidades son un efecto previo: no gastan el turno y se puede actuar después', () => {
    let s = setup({ a: '06.png' }); s.players.p1.team[0].hp = 5 // Nerea: +6 HP
    s = act(s, { type: 'ABILITY' }); expect(A(s).hp).toBe(11); expect(s.turn).toBe('p1'); expect(A(s).abilityUsed).toBe(true)
    expect(act(s, { type: 'ABILITY' })).toBe(s) // una vez por carta
    s = act(s, { type: 'ATTACK' }); expect(s.turn).toBe('p2')
  })
  it('habilidad que potencia el ataque (Furia rumana: +4 en el próximo ataque)', () => {
    let s = setup({ a: '10.png', b: '19.png' }) // Andra V (4) vs Ian F: +2 por tipo
    s = act(s, { type: 'ABILITY' }); const hp = A(s, 'p2').hp; s = act(s, { type: 'ATTACK' }); expect(hp - A(s, 'p2').hp).toBe(4 + 4 + 2)
  })
  it('Cambiar: necesita MÁS de la mitad de vida y la carta saliente se descarta', () => {
    let s = setup({}); const old = A(s).uid; s.players.p1.team[0].hp = Math.floor(A(s).maxHp / 2)
    const bench = handOf(s.players.p1)[0].uid
    expect(act(s, { type: 'SWAP', uid: bench })).toBe(s) // justo la mitad: no vale
    s.players.p1.team[0].hp = A(s).maxHp
    s = act(s, { type: 'SWAP', uid: bench })
    expect(A(s).uid).toBe(bench); expect(s.players.p1.discard.map((c) => c.uid)).toContain(old); expect(s.turn).toBe('p2')
  })
  it('Me voy al gym: cambia aunque tenga poca vida', () => {
    let s = setup({ a: '34.png' }); s.players.p1.team[0].hp = 1
    s = act(s, { type: 'SWAP', uid: handOf(s.players.p1)[0].uid }); expect(s.turn).toBe('p2')
  })
})

describe('caídas y descartes', () => {
  it('la carta caída queda en el campo hasta que se saca otra; entonces va a la pila de descartes', () => {
    let s = setup({ a: '03.png', b: '19.png', items1: ['47.png'] }); s.players.p2.team[0].hp = 3
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid })   // 5 de daño → cae
    expect(A(s, 'p2').fainted).toBe(true); expect(s.pendingSwap).toBe('p2'); expect(s.players.p2.faintedCount).toBe(1)
    const dead = A(s, 'p2').uid
    s = act(s, { type: 'SWAP', uid: handOf(s.players.p2)[0].uid })
    expect(s.players.p2.discard.map((c) => c.uid)).toContain(dead); expect(s.players.p2.team.some((c) => c.uid === dead)).toBe(false)
  })
  it('3 bajas = victoria', () => {
    let s = setup({ items1: ['47.png'] }); s.players.p2.faintedCount = 2; s.players.p2.team[0].hp = 1
    s = act(s, { type: 'ITEM', uid: s.players.p1.items[0].uid }); expect(s.winner).toBe('p1')
  })
})
