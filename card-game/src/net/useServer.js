import { createContext, useContext, useSyncExternalStore } from 'react'
import { sharedClient } from './server.js'

/** Contexto con el ServerClient de la app (por defecto, el compartido). Las pruebas con varios clientes lo sustituyen. */
export const ServerContext = createContext(null)
/** → { client, status:'connecting'|'online'|'offline', auth:'unknown'|'out'|'in', profile, matchResult } */
export function useServer() {
  const client = useContext(ServerContext) ?? sharedClient()
  return { client, ...useSyncExternalStore(client.subscribe, client.getSnapshot) }
}
