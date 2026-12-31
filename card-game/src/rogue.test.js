// @vitest-environment jsdom
// Lógica del modo Rogue: enemigos por piso, flujo de la run, estancias y mejoras en el motor.
import { describe, it, expect, beforeEach } from 'vitest'
import { CHARACTERS, ITEMS } from './data/cards.js'
import { CATALOG } from './data/deck.js'
import { FLOORS, BOSSES, MAX_CHARS, MAX_POWERS, PERKS, POWERS, UPGRADES, ROOMS, applyEntry } from './data/rogue.js'
import * as R from './rogue/run.js'
import { initialState, reducer, getActor, getActive, swapBlock } from './engine/index.js'
import { aiPick } from './engine/ai.js'

const seed = 12345
const fresh = () => { const r = R.newRun(seed); return R.chooseStarter(r, r.startOffers[0]) }
/** Gana el combate actual y entra en la primera estancia ofrecida. */
const nextRoom = (r, kindPick = 0) => { r = R.winBattle(R.startBattle(r)); return r.phase === 'rooms' ? R.enterRoom(r, r.offers[kindPick]) : r }
const rand = () => Array.from({ length: 24 }, Math.random)

describe('enemigos por piso', () => {
  it('el piso 1 es UNA carta, crecen sin bajar, y el enemigo del piso es siempre el mismo', () => {
    const e = Array.from({ length: FLOORS }, (_, i) => R.encounterAt(seed, i + 1))
    expect(e[0].chars.length).toBe(1); expect(e[1].chars.length).toBe(1)
    e.forEach((x, i) => { if (i) { expect(x.chars.length).toBeGreaterThanOrEqual(e[i - 1].chars.length); expect(x.ai).toBeGreaterThanOrEqual(e[i - 1].ai) } })
    expect(e[14].chars.length).toBe(10); expect(e[14].ai).toBe(4)
    expect(JSON.stringify(R.encounterAt(seed, 7))).toBe(JSON.stringify(R.encounterAt(seed, 7)))
    expect(JSON.stringify(R.encounterAt(seed, 7))).not.toBe(JSON.stringify(R.encounterAt(seed + 1, 7)))
    for (const x of e) for (const id of [...x.chars, ...x.items]) expect(CATALOG.has(id)).toBe(true)
  })
  it('la mejora del enemigo: ninguna en pisos 1–2, UNA desde el 3, nunca exclusiva del jugador, más fuerte en jefes', () => {
    for (let s = 1; s <= 40; s++) for (let f = 1; f <= FLOORS; f++) {
      const x = R.encounterAt(s, f)
      if (f < 3) expect(x.mod).toBeNull(); else { expect(typeof x.mod).toBe('string'); expect(PERKS[x.mod].playerOnly).toBeFalsy() }
      expect(x.spec.fixed.perks.length).toBe(x.mod ? 1 : 0)
      if (f >= 6 && f <= 9 && x.mod) expect(PERKS[x.mod].tier).toBeLessThanOrEqual(2)
      if (BOSSES.includes(f) && f === 5) expect(PERKS[x.mod].tier).toBe(2)
    }
  })
  it('el enemigo del piso 1 pierde al caer su única carta (1 baja)', () => {
    const r0 = fresh(); let s = initialState({ p1: R.playerSpec(r0), p2: R.encounter(r0).spec })
    for (let i = 0; i < 300 && !s.winner; i++) { const a = getActor(s) === 'p1' ? { type: 'ATTACK' } : aiPick(s, 'p2', 0); s = reducer(s, { ...a, rand: rand(), key: i }) }
    expect(s.winner).toBe('p1'); expect(s.players.p2.faintedCount).toBe(1)
  })
})

describe('flujo de la run', () => {
  it('3 personajes iniciales (uno por tipo), eliges uno y empiezas con 2 objetos', () => {
    const r = R.newRun(seed); expect(r.startOffers.length).toBe(3)
    expect(new Set(r.startOffers.map((id) => CATALOG.get(id).type)).size).toBe(3)
    expect(R.chooseStarter(r, 'zzz')).toBe(r)
    const g = R.chooseStarter(r, r.startOffers[1]); expect(g.phase).toBe('intro'); expect(g.roster.length).toBe(1); expect(g.items.length).toBe(2); expect(g.roster[0].id).toBe(r.startOffers[1])
  })
  it('recorre los 15 pisos eligiendo estancias y termina GANADA; las ofertas no cambian al recargar', () => {
    let r = fresh(), seen = new Set()
    for (let f = 1; f < FLOORS; f++) {
      r = R.winBattle(R.startBattle(r)); expect(r.phase).toBe('rooms'); expect(new Set(r.offers).size).toBe(3)
      expect(JSON.stringify(R.roomOffers(r))).toBe(JSON.stringify(r.offers)); r.offers.forEach((k) => seen.add(k))
      if (f <= 4) expect(r.offers).toContain('draft')            // al principio siempre puedes reclutar
      const kind = r.offers.find((k) => k === 'draft') ?? r.offers[0]; r = R.enterRoom(r, kind); expect(r.phase).toBe('room')
      if (kind === 'draft') r = R.draftPick(r, r.room.options[0]); else r = R.leaveRoom(r)
      expect(r.phase).toBe('intro'); expect(r.floor).toBe(f)
    }
    r = R.winBattle(R.startBattle(r)); expect(r.phase).toBe('won'); expect(r.floor).toBe(FLOORS)
    expect(R.loseRun(r).phase).toBe('won'); expect(seen.size).toBeGreaterThan(3)
  })
  it('no se puede hacer trampa: acciones fuera de fase se ignoran', () => {
    const r = fresh(); expect(R.winBattle(r)).toBe(r); expect(R.enterRoom(r, 'draft')).toBe(r); expect(R.draftPick(r, 'x')).toBe(r)
    expect(R.startBattle(r).phase).toBe('battle'); expect(R.loseRun(R.startBattle(r)).phase).toBe('lost')
  })
  it('guarda/carga; una recarga en pleno combate vuelve a la presentación', () => {
    expect(R.loadRun(undefined)).toBeNull() // el guardado vive en la base de datos (profile.state.rogue_save): aquí solo se sanea
    const r = R.startBattle(fresh()); expect(R.loadRun(r).phase).toBe('intro'); expect(R.loadRun(r).roster).toEqual(r.roster)
    expect(R.loadRun(null)).toBeNull(); expect(R.loadRun({ v: 9 })).toBeNull()
    expect(R.loadBest({ rogue_best: 4 })).toBe(4); expect(R.loadBest({})).toBe(0)
  })
})

describe('estancias', () => {
  // coloca la run directamente en una estancia
  const inRoom = (r, kind) => { r = { ...r, phase: 'rooms', floor: 5, offers: [kind, 'loot', 'forge'] }; return R.enterRoom(r, kind) }
  const big = () => { let r = fresh(); for (const id of CHARACTERS.slice(0, 3).map((c) => c.id)) { r = inRoom(r, 'draft'); r = R.draftPick(r, r.room.options[0]) } return r }

  it('reclutamiento: 3 opciones, te quedas la elegida; con el mazo lleno ya no se ofrece', () => {
    let r = inRoom(fresh(), 'draft'); expect(r.room.options.length).toBe(3); const n = r.roster.length; r = R.draftPick(r, r.room.options[1]); expect(r.roster.length).toBe(n + 1)
    const full = { ...fresh(), floor: 3, roster: Array.from({ length: MAX_CHARS }, (_, i) => ({ uid: `r${i}`, id: CHARACTERS[0].id, atk: 0, hp: 0, powers: [] })) }
    expect(R.roomOffers(full)).not.toContain('draft'); expect(R.roomOffers(full)).not.toContain('twins')
  })
  it('botín: añade el objeto elegido', () => { let r = inRoom(fresh(), 'loot'); const id = r.room.options[2]; r = R.lootPick(r, id); expect(r.items.at(-1)).toBe(id); expect(r.items.length).toBe(3) })
  it('forja: mejora stats o añade poder (máx. 2, sin repetir) y se refleja en la carta', () => {
    let r = fresh(); const uid = r.roster[0].uid, base = CATALOG.get(r.roster[0].id)
    r = inRoom(r, 'forge'); expect(r.room.options.length).toBe(3); expect(r.room.options.some((k) => UPGRADES[k].mods)).toBe(true)
    const direct = { ...fresh(), phase: 'room', room: { kind: 'forge', options: ['afilar', 'p_gafas', 'p_regen'], source: null } }
    let g = R.forgeApply(direct, 'afilar', uid); expect(g.roster[0].atk).toBe(2); expect(applyEntry({ ...base, maxHp: base.hp, statuses: [] }, g.roster[0]).attack).toBe(base.attack + 2)
    let p = R.forgeApply(direct, 'p_gafas', uid); expect(p.roster[0].powers).toEqual(['gafas'])
    const two = { ...direct, roster: [{ ...direct.roster[0], powers: ['gafas', 'regen'] }] }; expect(R.canForge(two.roster[0], 'p_regen')).toBe(false); expect(R.forgeApply(two, 'p_gafas', uid)).toBe(two)
    expect(R.forgeApply({ ...direct, roster: [{ ...direct.roster[0], powers: ['gafas'] }] }, 'p_gafas', uid).phase).toBe('room')    // sin repetir
    expect(MAX_POWERS).toBe(2)
  })
  it('gemelos: duplica con sus mejoras y uid propio', () => {
    let r = { ...fresh() }; r.roster[0] = { ...r.roster[0], atk: 2, powers: ['regen'] }; r = inRoom(r, 'twins'); r = R.twinsApply(r, r.roster[0].uid)
    expect(r.roster.length).toBe(2); expect(r.roster[1]).toMatchObject({ id: r.roster[0].id, atk: 2, powers: ['regen'] }); expect(r.roster[1].uid).not.toBe(r.roster[0].uid)
    r.roster[1].powers.push('x'); expect(r.roster[0].powers).toEqual(['regen'])      // copias independientes
  })
  it('purga: elimina una carta u objeto, pero nunca tu último personaje', () => {
    let r = inRoom(fresh(), 'purge'); expect(R.purgeApply(r, { char: r.roster[0].uid })).toBe(r)
    expect(R.purgeApply(r, { item: 0 }).items.length).toBe(1)
    let b = inRoom(big(), 'purge'); const uid = b.roster[1].uid; b = R.purgeApply(b, { char: uid }); expect(b.roster.some((e) => e.uid === uid)).toBe(false)
  })
  it('trueque: entregas una carta y eliges 1 de 3 nuevas de nivel parecido o superior', () => {
    let r = inRoom(fresh(), 'trade'); const src = r.roster[0]; r = R.tradeChoose(r, src.uid); expect(r.room.options.length).toBe(3)
    for (const id of r.room.options) expect(CATALOG.get(id).rank).toBeGreaterThanOrEqual(CATALOG.get(src.id).rank - 0.1)
    const pick = r.room.options[0]; r = R.tradePick(r, pick); expect(r.roster.length).toBe(1); expect(r.roster[0].id).toBe(pick); expect(r.roster[0].atk).toBe(0)
  })
  it('santuario: 3 mejoras de run sin repetir las que ya tienes', () => {
    let r = { ...fresh(), perks: ['filo', 'coraza'] }; r = inRoom(r, 'shrine'); expect(r.room.options.length).toBe(3); for (const k of r.room.options) expect(['filo', 'coraza']).not.toContain(k)
    const k = r.room.options[0]; r = R.shrinePick(r, k); expect(r.perks).toContain(k); expect(R.shrinePick({ ...r, phase: 'room', room: { kind: 'shrine', options: [k] } }, k).perks.filter((x) => x === k).length).toBe(1)
  })
  it('todas las estancias y mejoras tienen nombre, icono y descripción', () => {
    for (const o of [...Object.values(ROOMS), ...Object.values(PERKS), ...Object.values(POWERS), ...Object.values(UPGRADES)]) { expect(o.name).toBeTruthy(); expect(o.icon).toBeTruthy(); expect(o.desc.length).toBeGreaterThan(10) }
  })
})

describe('mejoras en el motor', () => {
  const mine = (patch) => ({ ...R.playerSpec(fresh()), fixed: { ...R.playerSpec(fresh()).fixed, ...patch } })
  const items = ITEMS.slice(0, 4).map((i) => i.id)
  it('Filo/Coraza se aplican a las cartas; los poderes de la Forja entran como estados iniciales', () => {
    const r = fresh(), base = CATALOG.get(r.roster[0].id)
    r.roster[0] = { ...r.roster[0], atk: 1, powers: ['gafas', 'piel_dura'] }
    const c = getActive(initialState({ p1: { fixed: { ...R.playerSpec({ ...r, perks: ['filo', 'coraza'] }).fixed } } }).players.p1)
    expect(c.attack).toBe(base.attack + 1 + 1); expect(c.maxHp).toBe(base.hp + 3); expect(c.statuses.map((s) => s.id)).toEqual(expect.arrayContaining(['guard_next', 'dmg_down']))
  })
  it('Mochila: un objeto más en la mano inicial', () => {
    const r = { ...fresh(), items: [...items] }
    expect(initialState({ p1: R.playerSpec(r) }).players.p1.items.length).toBe(3)
    expect(initialState({ p1: R.playerSpec({ ...r, perks: ['mochila'] }) }).players.p1.items.length).toBe(4)
  })
  it('Manos rápidas: el primer objeto del turno no gasta la acción; el segundo sí', () => {
    const s0 = initialState({ p1: { fixed: { team: [CHARACTERS[3].id], items: ['46', '47', '48'].filter((id) => CATALOG.has(id)).concat(items).slice(0, 3), deck: [], perks: ['manos_rapidas'] } } })
    expect(s0.quick).toBe(1)
    const [a, b] = s0.players.p1.items
    const s1 = reducer(s0, { type: 'ITEM', uid: a.uid, rand: rand(), key: 1 })
    if (!s1.winner && !s1.pendingSwap) { expect(s1.turn).toBe('p1'); expect(s1.quick).toBe(0); expect(s1.banner?.text ?? '').toContain('Manos rápidas')
      const s2 = reducer(s1, { type: 'ITEM', uid: b.uid, rand: rand(), key: 2 }); expect(s2.turn === 'p2' || s2.winner || s2.pendingSwap).toBeTruthy() }
    const sNo = initialState(); expect(sNo.quick).toBe(0)
    const t = reducer(sNo, { type: 'ITEM', uid: sNo.players.p1.items[0].uid, rand: rand(), key: 1 }); expect(t.turn === 'p2' || t.winner || t.pendingSwap).toBeTruthy()
  })
  it('Cambio libre: se puede cambiar con la carta activa casi muerta', () => {
    const s = initialState({ p1: { fixed: { team: [CHARACTERS[0].id, CHARACTERS[1].id], items: [], deck: [], perks: ['cambio_libre'] } } })
    const p = s.players.p1; p.team[0] = { ...p.team[0], hp: 1 }; expect(swapBlock(p)).toBeNull()
    const q = initialState({ p1: { fixed: { team: [CHARACTERS[0].id, CHARACTERS[1].id], items: [], deck: [], perks: [] } } }).players.p1; q.team[0] = { ...q.team[0], hp: 1 }; expect(swapBlock(q)).toBe('hp')
  })
  it('Estratega: la ventaja de tipo vale +3; Trébol: moneda a cara ya activa', () => {
    const adv = (perks) => { const A = CHARACTERS.find((c) => c.type === 'A'), V = CHARACTERS.find((c) => c.type === 'V') // A > V
      const s = initialState({ p1: { fixed: { team: [A.id], items: [], deck: [], perks } }, p2: { fixed: { team: [V.id], items: [], deck: [] } } })
      const before = getActive(s.players.p2).hp, n = reducer(s, { type: 'ATTACK', rand: rand(), key: 1 }); return before - getActive(n.players.p2).hp }
    expect(adv(['estratega']) - adv([])).toBe(1)
    expect(initialState({ p1: { fixed: { team: [CHARACTERS[0].id], items: [], deck: [], perks: ['trebol'] } } }).flags.p1.clover).toBe(true)
  })
  it('la IA con Manos rápidas juega partidas completas sin acciones ilegales', () => {
    for (let g = 0; g < 8; g++) {
      let s = initialState({ p1: R.encounterAt(50 + g, 12).spec, p2: { fixed: { ...R.encounterAt(70 + g, 13).spec.fixed, perks: ['manos_rapidas', 'cambio_libre', 'estratega'] } } })
      for (let i = 0; i < 700 && !s.winner; i++) { const side = getActor(s), a = aiPick(s, side, 3), n = reducer(s, { ...a, rand: rand(), key: i }); if (n === s) throw new Error('acción ilegal ' + JSON.stringify(a)); s = n }
      expect(s.winner).toBeTruthy()
    }
  })
})
