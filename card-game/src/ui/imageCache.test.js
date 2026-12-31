// Caché LRU de imágenes: expulsión por presupuesto, recencia, fijadas, prioridades, concurrencia, reintentos y «ahorro de datos».
import { describe, it, expect } from 'vitest'
import { createImageCache, PRIORITY, networkProfile, defaultBudget } from './imageCache.js'

const img = (w = 10, h = 10) => ({ naturalWidth: w, naturalHeight: h }) // 400 bytes con 10×10
const tick = () => new Promise((r) => setTimeout(r, 0))
const fake = (log = []) => ({ log, load: (u) => { log.push(u); return Promise.resolve(img()) } })

describe('imageCache · LRU', () => {
  it('expulsa la MENOS usada recientemente al pasarse del presupuesto', async () => {
    const c = createImageCache({ budgetBytes: 1000, load: fake().load }) // caben 2 imágenes de 400 B
    await c.preload(['a', 'b']); c.touch('a')                       // b pasa a ser la más antigua
    await c.preload(['c'])
    expect(c.has('b')).toBe(false); expect(c.has('a')).toBe(true); expect(c.has('c')).toBe(true)
    expect(c.keys()).toEqual(['a', 'c']); expect(c.stats().evictions).toBe(1)
  })
  it('respeta también el máximo de entradas', async () => {
    const c = createImageCache({ budgetBytes: 1e9, maxEntries: 2, load: fake().load })
    await c.preload(['a', 'b', 'c']); expect(c.keys()).toEqual(['b', 'c'])
  })
  it('las fijadas (pin) no se expulsan hasta liberarlas', async () => {
    const c = createImageCache({ budgetBytes: 800, load: fake().load })
    await c.preload(['leg'], { pin: true }); await c.preload(['a', 'b', 'c'])
    expect(c.has('leg')).toBe(true); expect(c.has('a')).toBe(false) // se expulsó lo normal, no la fijada
    c.unpin(['leg']); await c.preload(['d', 'e']); expect(c.has('leg')).toBe(false)
  })
  it('una fijación pedida ANTES de que llegue la imagen también protege la entrada', async () => {
    let done; const c = createImageCache({ budgetBytes: 400, load: (u) => (u === 'leg' ? new Promise((r) => { done = () => r(img()) }) : Promise.resolve(img())) })
    const p = c.preload(['leg'], { pin: true }); await tick(); done(); await p
    await c.preload(['x']); expect(c.has('leg')).toBe(true)
  })
  it('no descarga dos veces la misma URL (dedupe) y la que ya está solo se «toca»', async () => {
    const f = fake(), c = createImageCache({ load: f.load })
    await Promise.all([c.preload(['a']), c.preload(['a', 'a'])]); await c.preload(['a'])
    expect(f.log).toEqual(['a'])
  })
})

describe('imageCache · cola de precarga', () => {
  it('limita la concurrencia y atiende primero la prioridad más alta', async () => {
    const order = [], pend = []; let active = 0, peak = 0
    const load = (u) => { order.push(u); active++; peak = Math.max(peak, active); return new Promise((r) => pend.push(() => { active--; r(img()) })) }
    const c = createImageCache({ concurrency: 2, load, idle: (f) => f() })
    const low = c.preload(['l1', 'l2', 'l3'], { priority: PRIORITY.IDLE })
    const hi = c.preload(['h1'], { priority: PRIORITY.NOW })
    await tick(); expect(peak).toBe(2)
    while (pend.length) { pend.shift()(); await tick() }
    await Promise.all([low, hi]); expect(order.indexOf('h1')).toBeLessThan(order.indexOf('l3')); expect(peak).toBe(2)
  })
  it('reintenta/ignora fallos sin romper: devuelve cuántas cargaron y cuántas fallaron', async () => {
    const c = createImageCache({ load: (u) => (u === 'bad' ? Promise.reject(new Error('x')) : Promise.resolve(img())) })
    expect(await c.preload(['ok', 'bad'])).toEqual({ loaded: 1, failed: 1 }); expect(c.has('bad')).toBe(false)
  })
  it('con «ahorro de datos» no baja las de relleno (prioridad IDLE) pero sí las normales', async () => {
    const f = fake(), c = createImageCache({ load: f.load, fillers: false, idle: (g) => g() })
    const r = await c.preload(['a'], { priority: PRIORITY.IDLE }); expect(r.skipped).toBe(1); expect(f.log).toEqual([])
    await c.preload(['b']); expect(f.log).toEqual(['b'])
  })
  it('perfil de red y presupuesto: móvil/lento → menos concurrencia y menos memoria', () => {
    expect(networkProfile({}, false).concurrency).toBe(6); expect(networkProfile({}, true).concurrency).toBe(3)
    expect(networkProfile({ connection: { effectiveType: '2g' } }, false).concurrency).toBe(2)
    expect(networkProfile({ connection: { saveData: true } }, false)).toEqual({ concurrency: 2, fillers: false })
    expect(defaultBudget({}, true)).toBeLessThan(defaultBudget({}, false)); expect(defaultBudget({ deviceMemory: 2 })).toBe(48 * 1024 * 1024)
  })
})
