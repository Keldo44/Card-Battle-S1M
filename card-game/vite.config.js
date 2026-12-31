import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { attachRelay } from './server/relay.js'

// En desarrollo el relé online se engancha al propio servidor de Vite (/ws): basta con `npm run dev`.
// host '0.0.0.0' = abierto a la red local e Internet (puerto 5173 dev / 4173 preview). allowedHosts: true admite acceder por IP pública, dominio o túnel.
const relay = () => ({
  name: 'card-battle-relay',
  configureServer(server) { if (server.httpServer) attachRelay(server.httpServer) },
  configurePreviewServer(server) { attachRelay(server.httpServer) },
})

// watch.ignored: data/db.json (cuentas) cambia en caliente y Vite no debe recargar la página por ello.
export default defineConfig({ plugins: [react(), relay()], server: { host: '0.0.0.0', port: 5173, allowedHosts: true, watch: { ignored: ['**/data/**'] } }, preview: { host: '0.0.0.0', port: 4173, allowedHosts: true } })
