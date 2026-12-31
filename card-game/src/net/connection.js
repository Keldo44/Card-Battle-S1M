// Sala online sobre la conexión persistente del servidor (net/server.js). Los mensajes recibidos antes de que alguien se suscriba se guardan y se entregan al suscribirse.
export const CODE_RE = /^[A-Z0-9]{4}$/
export const normalizeCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)

/**
 * connect(client, code, { onRole, onQueued, onReady, onError, onClose }, { quick, deck }) → { send(data), subscribe(fn) → unsubscribe, setHandlers(patch), close(), finish(won) }
 *   quick:true → PARTIDA RÁPIDA (el servidor te empareja con quien espere; onQueued() si toca esperar). deck: tu mazo ({id: unidades}) o null = aleatorio de tu álbum.
 *   onRole('host'|'guest', código) · onReady({ role, decks:{host,guest}, rival:{name} }) cuando hay dos jugadores (el SERVIDOR ya validó ambos mazos contra sus álbumes)
 *   onError('full'|'bad_code'|'bad_deck'|'few_cards'|'self'|'auth'|'network', mensaje?) · onClose() si el rival se va o se corta la conexión.
 *   finish(won): informa al servidor del resultado visto en MI motor (con el que reparte monedas: ver server/relay.js).
 *   active(): «he tocado la pantalla / sigo aquí» (el servidor cuenta la inactividad: ver PVP_IDLE) · snap(seq, state): copia de seguridad del estado (la manda el anfitrión) · snapshot(): la última que tenía el servidor al volver a entrar.
 *   Eventos extra de partida en curso (setHandlers): onLink(false|true) mi conexión se cortó / volvió · onAway(true|false) la del rival · onIdle({who:'host'|'guest'|null, left}) cuenta atrás por inactividad · onRejoin(msg).
 *   Un corte de conexión en plena partida NO la cancela: onClose() solo llega si el rival SE RETIRA o si no se puede volver a entrar.
 */
export function connect(client, code, initial, { quick = false, deck = null } = {}) {
  const room = { h: { ...initial }, queue: [], sub: null, done: false, live: false, offline: false, snap: null }
  if (client.room && !client.room.done) client.send({ t: 'leave' })
  client.room = room; client._set({ matchResult: null })
  client.start()
  if (!client.ws || client.ws.readyState !== 1) queueMicrotask(() => { if (!room.done && (!client.ws || client.ws.readyState !== 1)) { room.done = true; room.h.onError?.('network') } })
  else client.send(quick ? { t: 'quick', deck } : { t: 'join', code, deck })
  return makeLink(client, room, true)
}

/** El enlace de una sala: lo que usan el motor de la partida (useGameEngine) y la interfaz. */
function makeLink(client, room, cancelToo) {
  return {
    setHandlers: (patch) => { room.h = { ...room.h, ...patch } },
    send: (data) => client.send({ t: 'relay', data }),
    finish: (won) => client.send({ t: 'finish', won: !!won }),
    active: () => client.send({ t: 'active' }),
    snap: (seq, state) => client.send({ t: 'snap', seq, state }),
    snapshot: () => room.snap || null,
    subscribe: (fn) => { room.sub = fn; while (room.queue.length) fn(room.queue.shift()); return () => { if (room.sub === fn) room.sub = null } },
    close: () => { if (!room.done) { room.done = true; if (cancelToo) client.send({ t: 'cancel' }); client.send({ t: 'leave' }) } if (client.room === room) client.room = null },
  }
}

/**
 * Engancha el cliente a una sala que el SERVIDOR abre por su cuenta (partidas de torneo entre humanos): no envía `join`; cuando el rival también pulsa «Jugar»
 * llegan `joined` y `ready` igual que en una sala normal. Devuelve el mismo enlace que `connect`.
 */
export function attachRoom(client, initial, { live = false, snap = null } = {}) {
  const room = { h: { ...initial }, queue: [], sub: null, done: false, live, offline: false, snap }
  if (client.room && !client.room.done) client.send({ t: 'leave' })
  client.room = room; client._set({ matchResult: null }); client.start()
  return makeLink(client, room, false)
}
