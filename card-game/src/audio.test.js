// Audio: listado de sonidos, archivos presentes, mapeo de objetos y reglas de cuándo suena cada cosa (puras: sin navegador).
import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { SOUNDS, SOUND_IDS, ITEM_SOUND, itemSound, abilitySound, AUDIO } from './audio/sounds.js'
import { battleSounds, isLowLife, fxSound } from './audio/useBattleAudio.js'
import { ITEM_REGISTRY } from './engine/items.js'
import { initialState, reducer } from './engine/index.js'
import { validateState } from './data/userState.js'
import { GameAudio } from './audio/audio.js'
import { createShuffle } from './audio/playlist.js'

const FILES = path.resolve(__dirname, 'audio/files')
const have = (id) => ['mp3', 'ogg', 'wav'].some((e) => fs.existsSync(path.join(FILES, `${id}.${e}`)))

describe('listado de sonidos', () => {
  it('cada sonido del listado tiene archivo (placeholder .wav o el definitivo)', () => { for (const id of SOUND_IDS) expect(have(id), id).toBe(true) })
  it('incluye todo lo pedido: música de pelea y tensa, cartas, ataques, habilidades, poca vida, muerte y objetos', () => {
    for (const id of ['music_tension', 'card_move', 'attack', 'hit', 'ability', 'death', 'item_use', 'item_heal', 'item_damage']) expect(SOUNDS[id], id).toBeTruthy()
    expect(SOUNDS.music_tension.loop).toBe(true)
  })
  it('todos los objetos del motor tienen su categoría de sonido y esa categoría existe', () => {
    for (const k of Object.keys(ITEM_REGISTRY)) { expect(ITEM_SOUND[k], `objeto ${k}`).toBeTruthy(); expect(SOUNDS[ITEM_SOUND[k]], k).toBeTruthy() }
    expect(itemSound('no_existe')).toBe('item_special')
  })
  it('habilidad: sonido propio por tipo y genérico si no lo hay', () => { expect(abilitySound('A')).toBe('ability_A'); expect(abilitySound('V')).toBe('ability_V'); expect(abilitySound('F')).toBe('ability_F'); expect(abilitySound('Z')).toBe('ability') })
})

describe('cuándo suena', () => {
  const hit = (s, hp) => { const p2 = s.players.p2; return { ...s, players: { ...s.players, p2: { ...p2, team: p2.team.map((c) => (c.uid === p2.activeUid ? { ...c, hp } : c)) } } } }
  it('golpe: sonido de impacto según la ventaja de tipo; muerte con retardo', () => {
    const a = initialState(), act = a.players.p2.team.find((c) => c.uid === a.players.p2.activeUid), fx = { kind: 'attack', attacker: 'p1' }
    expect(battleSounds(a, { ...hit(a, act.hp - 3), lastHit: { typeMod: 2 } }, fx).map((x) => x.id)).toContain('hit_strong')
    expect(battleSounds(a, { ...hit(a, act.hp - 3), lastHit: { typeMod: -2 } }, fx).map((x) => x.id)).toContain('hit_weak')
    expect(battleSounds(a, { ...hit(a, act.hp - 3), lastHit: { typeMod: 0 } }, fx).map((x) => x.id)).toContain('hit')
    const dead = { ...hit(a, 0), players: { ...hit(a, 0).players, p2: { ...hit(a, 0).players.p2, faintedCount: 1 } } }
    expect(battleSounds(a, dead, fx).find((x) => x.id === 'death').delay).toBe(AUDIO.DEATH_DELAY_MS)
    expect(battleSounds(a, a, fx)).toEqual([])
  })
  it('objeto: suena la categoría del objeto; atacar/defender/habilidad/objeto arrancan su sonido', () => {
    const a = initialState(), item = { effect: 'cubata' }, next = { ...a, turn: 'p2' }
    expect(battleSounds(a, next, { kind: 'item', attacker: 'p1', item }).map((x) => x.id)).toContain('item_heal')
    expect(fxSound(a, { kind: 'attack' })).toBe('attack'); expect(fxSound(a, { kind: 'defend' })).toBe('defend'); expect(fxSound(a, { kind: 'item' })).toBe('item_use')
    expect(fxSound(a, { kind: 'ability', attacker: 'p1' })).toMatch(/^ability/)
  })
  it('cambiar de carta, ganar y perder', () => {
    const a = initialState(), p1 = a.players.p1, other = p1.team.find((c) => c.uid !== p1.activeUid)
    const sw = reducer(a, { type: 'SWAP', uid: other.uid, rand: [], key: 1 })
    expect(battleSounds(a, sw, null).map((x) => x.id)).toContain('card_move')
    expect(battleSounds(a, { ...a, winner: 'p1' }, null).map((x) => x.id)).toContain('win'); expect(battleSounds(a, { ...a, winner: 'p2' }, null).map((x) => x.id)).toContain('lose')
  })
  it('música tensa: carta del campo con poca vida o una sola baja de perder; con histéresis', () => {
    const a = initialState(), me = a.players.p1;
    const withHp = (hp) => ({ ...a, players: { ...a.players, p1: { ...me, team: me.team.map((c) => (c.uid === me.activeUid ? { ...c, hp, maxHp: 10 } : c)) } } }) // (vida máx. fija: el personaje activo es aleatorio)
    expect(isLowLife(a)).toBe(false)
    expect(isLowLife(withHp(2))).toBe(true)
    const mid = withHp(4); expect(isLowLife(mid, false)).toBe(false); expect(isLowLife(mid, true)).toBe(true) // ya en peligro: no vuelve hasta recuperarse del todo
    expect(isLowLife({ ...a, players: { ...a.players, p1: { ...me, faintedCount: 2 } } })).toBe(true)
    expect(isLowLife({ ...a, winner: 'p2' })).toBe(false)
  })
})

describe('ajustes de audio en la cuenta', () => {
  it('se validan y recortan a 0–1', () => {
    expect(validateState('audio', { music: 2, sfx: -1, muted: 1 })).toEqual({ ok: true, value: { music: 1, sfx: 0, muted: true } })
    expect(validateState('audio', { music: 'x', sfx: 0.5 }).ok).toBe(false); expect(validateState('audio', null)).toEqual({ ok: true, value: null })
  })
})

describe('música de partida (motor con AudioContext simulado)', () => {
  // Web Audio mínimo: registra qué pistas arrancan/paran y a qué volumen objetivo se funden.
  const started = [], stopped = []
  const node = () => ({ connect() {}, gain: { value: 0, setTargetAtTime() {} } })
  class FakeCtx {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {} }
    createGain() { return node() }
    createBufferSource() { const s = { buffer: null, loop: false, playbackRate: { value: 1 }, connect() {}, start: () => started.push(s.buffer.id), stop: () => stopped.push(s.buffer.id) }; return s }
    decodeAudioData(ab, ok) { ok({ id: ab.id }) }
    resume() { return Promise.resolve() } suspend() { return Promise.resolve() }
  }
  const setup = () => {
    started.length = 0; stopped.length = 0
    vi.stubGlobal('window', Object.assign(globalThis.window || {}, { AudioContext: FakeCtx, addEventListener() {} }))
    vi.stubGlobal('document', { hidden: false, addEventListener() {} })
    vi.stubGlobal('fetch', (url) => Promise.resolve({ arrayBuffer: () => Promise.resolve({ id: String(url).match(/([^/]+)\.(mp3|ogg|wav)/)?.[1] }) }))
    return new GameAudio()
  }
  const tick = () => new Promise((r) => setTimeout(r, 20))
  afterEach(() => vi.unstubAllGlobals())

  const tracks = ['a', 'b', 'c'].map((id) => ({ id, url: `/${id}.mp3`, title: id, vol: 1 }))
  it('dos llamadas seguidas no duplican audio; la siguiente partida cambia de canción', async () => {
    setup(); const a = new GameAudio({ tracks }); await Promise.all([a.startBattle(), a.startBattle()]); await tick()
    expect(started).toHaveLength(1)
    a.stopMusic(); await a.startBattle(); await tick()
    expect(stopped).toEqual([started[0]]); expect(started[1]).not.toBe(started[0])
  })
  it('parar mientras carga no deja nada sonando', async () => {
    setup(); const a = new GameAudio({ tracks }); const p = a.startBattle(); a.stopMusic(); await p
    expect(started).toEqual([])
  })
})

describe('shuffle', () => {
  it('suenan todas antes de repetir y nunca dos iguales seguidas', () => {
    const next = createShuffle(['a', 'b', 'c', 'd']), seq = Array.from({ length: 400 }, next)
    expect(seq.some((x, i) => x === seq[i - 1])).toBe(false)
    for (let i = 0; i < 400; i += 4) expect(new Set(seq.slice(i, i + 4)).size).toBe(4)
    expect(createShuffle(['solo'])()).toBe('solo'); expect(createShuffle([])()).toBeNull()
  })
})
