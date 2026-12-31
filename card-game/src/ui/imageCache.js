// ─────────────────────────────────────────────────────────────────────────────
// CACHÉ DE IMÁGENES (LRU) + PRECARGA CON PRIORIDADES. Módulo sin dependencias de React.
//
// QUÉ GUARDA: referencias a <img> ya DESCARGADOS y DECODIFICADOS. Mientras el navegador conserve la referencia, la imagen está lista para pintar
// sin parpadeo; la red la sigue cubriendo la caché HTTP del navegador, así que expulsar una entrada solo cuesta «volver a decodificar», no
// «volver a bajar» (salvo que el servidor no mande cabeceras de caché).
//
// LÍMITE DE MEMORIA: cada entrada pesa ≈ ancho × alto × 4 bytes (píxeles decodificados, no el tamaño del PNG). Cuando el total supera
// `budgetBytes` (o hay más de `maxEntries`), se expulsa la MENOS usada recientemente (LRU) que no esté fijada. Fijadas (`pin`) = lo que se está
// viendo ahora mismo (p. ej. la legendaria de una apertura): nunca se expulsan hasta que se liberan.
// RECENCIA: un `Map` conserva el orden de inserción → la primera clave es la más antigua. Usar una imagen (`touch`) = borrarla y reinsertarla al final.
//
// PRECARGA: cola con 3 prioridades (0 ahora mismo · 1 normal · 2 de relleno) y concurrencia limitada (6 en PC, 3 en móvil, 2 con conexión lenta).
// Con «ahorro de datos» activado en el navegador, la prioridad 2 NO se descarga (se bajará cuando haga falta). Cada descarga se reintenta
// 2 veces con espera creciente (conexiones lentas o cortes cortos). Las de prioridad 2 esperan a que el navegador esté ocioso.
// ─────────────────────────────────────────────────────────────────────────────

export const PRIORITY = { NOW: 0, NORMAL: 1, IDLE: 2 }
const MB = 1024 * 1024
const FALLBACK_BYTES = 512 * 1024 // si el navegador no dice el tamaño decodificado

/** Decodifica una URL → Promise<HTMLImageElement> (con reintentos). Sustituible en pruebas con `load`. */
export function defaultLoad(url, { retries = 2, backoff = 400 } = {}) {
  const once = () => new Promise((resolve, reject) => {
    const img = new Image(); img.decoding = 'async'
    img.onload = () => (img.decode ? img.decode().catch(() => {}).then(() => resolve(img)) : resolve(img))
    img.onerror = () => reject(new Error(`no se pudo cargar ${url}`))
    img.src = url
  })
  return (async () => {
    let last
    for (let k = 0; k <= retries; k++) {
      try { return await once() } catch (e) { last = e; if (k < retries) await new Promise((r) => setTimeout(r, backoff * (k + 1))) }
    }
    throw last
  })()
}

const sizeOf = (img) => (img?.naturalWidth && img?.naturalHeight ? img.naturalWidth * img.naturalHeight * 4 : FALLBACK_BYTES)

/** Presupuesto razonable según el dispositivo (memoria declarada si existe; si no, móvil 64 MB · PC 192 MB). */
export function defaultBudget(nav = typeof navigator !== 'undefined' ? navigator : {}, coarse = false) {
  const mem = Number(nav.deviceMemory) // GB, solo Chromium
  if (mem > 0) return Math.round(Math.min(256, Math.max(48, mem * 24)) * MB)
  return (coarse ? 64 : 192) * MB
}
/** Conexión: concurrencia y si se descargan las imágenes de relleno. */
export function networkProfile(nav = typeof navigator !== 'undefined' ? navigator : {}, coarse = false) {
  const c = nav.connection || {}
  const slow = /(^|-)2g$/.test(c.effectiveType || '') || c.effectiveType === '3g'
  return { concurrency: c.saveData || slow ? 2 : coarse ? 3 : 6, fillers: !c.saveData }
}

export function createImageCache({ budgetBytes = 192 * MB, maxEntries = 400, concurrency = 6, fillers = true, load = defaultLoad, idle = defaultIdle } = {}) {
  const entries = new Map()           // url → { img, bytes, pins }  (orden = recencia: la primera es la más antigua)
  const inflight = new Map()          // url → Promise<boolean> (dedupe)
  const queue = []                    // { url, priority, resolve }
  const pending = new Map()           // fijaciones pedidas antes de que la imagen llegue (se aplican al insertarla)
  let running = 0, total = 0, evictions = 0, hits = 0, misses = 0
  let limits = { budgetBytes, maxEntries, concurrency, fillers }

  const evict = () => {
    for (const [url, e] of entries) {
      if (total <= limits.budgetBytes && entries.size <= limits.maxEntries) break
      if (e.pins > 0) continue          // las fijadas no se tocan (el presupuesto es «blando» si todo está fijado)
      entries.delete(url); total -= e.bytes; evictions++
    }
  }
  const put = (url, img) => {
    const old = entries.get(url); if (old) { total -= old.bytes; entries.delete(url) }
    const bytes = sizeOf(img), pins = (old?.pins || 0) + (pending.get(url) || 0); pending.delete(url)
    entries.set(url, { img, bytes, pins }); total += bytes; evict()
  }
  /** Marca la imagen como usada ahora (la pasa al final de la cola LRU). → true si estaba en caché. */
  const touch = (url) => {
    const e = entries.get(url); if (!e) { if (url) misses++; return false }
    entries.delete(url); entries.set(url, e); hits++; return true
  }
  const pin = (urls) => { for (const u of urls || []) { if (!u) continue; const e = entries.get(u); if (e) e.pins++; else pending.set(u, (pending.get(u) || 0) + 1) } }
  const unpin = (urls) => {
    for (const u of urls || []) {
      if (!u) continue; const e = entries.get(u)
      if (e && e.pins > 0) e.pins--
      else if (pending.has(u)) { const n = pending.get(u) - 1; if (n > 0) pending.set(u, n); else pending.delete(u) }
    }
    evict()
  }
  const pump = () => {
    while (running < limits.concurrency && queue.length) {
      queue.sort((a, b) => a.priority - b.priority)       // estable: dentro de una prioridad se respeta el orden de petición
      const job = queue.shift()
      if (entries.has(job.url)) { touch(job.url); inflight.delete(job.url); job.resolve(true); continue }
      running++
      const run = () => load(job.url).then((img) => { put(job.url, img); return true }, () => false)
        .then((ok) => { running--; inflight.delete(job.url); job.resolve(ok); pump() })
      job.priority >= PRIORITY.IDLE ? idle(run) : run()
    }
  }
  const enqueue = (url, priority) => {
    if (!url) return Promise.resolve(false)
    if (entries.has(url)) { touch(url); return Promise.resolve(true) }
    const cur = inflight.get(url)
    if (cur) { const q = queue.find((j) => j.url === url); if (q && priority < q.priority) q.priority = priority; return cur } // ya en camino: solo se sube su prioridad
    const p = new Promise((resolve) => queue.push({ url, priority, resolve }))
    inflight.set(url, p); return p
  }

  return {
    /** Descarga y decodifica `urls`. → Promise<{ loaded, failed }> cuando TODAS terminan (nunca rechaza). `pin`: no se expulsan hasta `unpin`. */
    preload(urls, { priority = PRIORITY.NORMAL, pin: fix = false } = {}) {
      const list = [...new Set((urls || []).filter(Boolean))]
      if (priority >= PRIORITY.IDLE && !limits.fillers) return Promise.resolve({ loaded: 0, failed: 0, skipped: list.length })
      if (fix) pin(list)
      const ps = list.map((u) => enqueue(u, priority))
      pump()
      return Promise.all(ps).then((r) => ({ loaded: r.filter(Boolean).length, failed: r.filter((x) => !x).length }))
    },
    touch,
    has: (url) => entries.has(url),
    get: (url) => { touch(url); return entries.get(url)?.img ?? null },
    /** Fija imágenes (se anota ya, aunque aún no hayan llegado, para que no se expulsen al llegar). `unpin` las libera. */
    pin, unpin,
    /** Ajusta límites en caliente (p. ej. al cambiar la conexión). */
    configure(o) { limits = { ...limits, ...o }; evict(); pump() },
    clear() { entries.clear(); total = 0 },
    stats: () => ({ entries: entries.size, bytes: total, budget: limits.budgetBytes, evictions, hits, misses, queued: queue.length, running }),
    keys: () => [...entries.keys()], // de la más antigua a la más reciente
  }
}
function defaultIdle(fn) { (typeof requestIdleCallback === 'function' ? requestIdleCallback : (f) => setTimeout(f, 60))(fn, { timeout: 1500 }) }

// ── Instancia compartida de la app ──
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const net = networkProfile(undefined, coarse)
export const imageCache = createImageCache({ budgetBytes: defaultBudget(undefined, coarse), concurrency: net.concurrency, fillers: net.fillers })
// Si cambia la conexión (4G → 2G…), se reajusta sola.
if (typeof navigator !== 'undefined' && navigator.connection?.addEventListener) navigator.connection.addEventListener('change', () => { const n = networkProfile(undefined, coarse); imageCache.configure({ concurrency: n.concurrency, fillers: n.fillers }) })
