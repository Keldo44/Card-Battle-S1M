// Servidor de producción: sirve /dist y el relé WebSocket en el mismo puerto.   npm run build && npm start
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { networkInterfaces } from 'node:os'
import { attachRelay } from './relay.js'
import { DEFAULT_PORT } from './config.js'

const DIST = fileURLToPath(new URL('../dist', import.meta.url))
const PORT = Number(process.env.PORT) || DEFAULT_PORT
// 0.0.0.0 = escucha en TODAS las interfaces (localhost, red local e Internet). Para limitarlo: HOST=127.0.0.1 npm start
const HOST = process.env.HOST || '0.0.0.0'
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' }

const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0])
  const file = normalize(join(DIST, url === '/' ? 'index.html' : url))
  if (!file.startsWith(DIST)) { res.writeHead(403).end(); return }
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }).end(body)
  } catch { // SPA: cualquier ruta desconocida devuelve index.html
    let html = null
    try { html = await readFile(join(DIST, 'index.html')) } catch { /* sin compilar */ } // se lee ANTES de escribir cabeceras (si no, el 404 llegaba con las cabeceras ya enviadas y tumbaba el servidor)
    if (html) res.writeHead(200, { 'Content-Type': MIME['.html'] }).end(html)
    else res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Falta compilar la interfaz: ejecuta «npm run build» y reinicia «npm start».')
  }
})
const wss = attachRelay(server)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { wss.store.close(); process.exit(0) }) // las cuentas se guardan al apagar
server.listen(PORT, HOST, () => {
  console.log(`Card Battle escuchando en ${HOST}:${PORT}  (servidor de juego + cuentas en /ws · base de datos SQLite: data/game.sqlite)`)
  console.log(`  Local:  http://localhost:${PORT}`)
  for (const list of Object.values(networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`  Red:    http://${n.address}:${PORT}`)
  console.log('  Internet: abre el puerto en tu router/firewall (reenvío TCP) y comparte http://<tu-IP-pública>:' + PORT)
})
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `El puerto ${PORT} está ocupado (usa PORT=otro npm start)` : e); process.exit(1) })
