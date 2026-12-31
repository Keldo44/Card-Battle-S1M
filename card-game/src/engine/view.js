// Vista del INVITADO (online). El anfitrión ejecuta el motor; al invitado se le envía el estado
//   1) OCULTANDO lo secreto del anfitrión (banquillo, objetos y mazo → solo uid/tipo de carta), y
//   2) ESPEJADO (el invitado siempre se ve a sí mismo como «p1», así la interfaz es la misma que contra la IA).
const swap = (s) => (s === 'p1' ? 'p2' : s === 'p2' ? 'p1' : s)
export const mirrorSide = swap
const stub = (c) => ({ uid: c.uid, kind: c.kind, hidden: true, fainted: false })

/** Oculta a `viewer` lo secreto de su rival. Las cartas del campo, las caídas y los descartes son públicos. */
export function redactFor(state, viewer) {
  const foeId = swap(viewer), foe = state.players[foeId]
  return { ...state, players: { ...state.players, [foeId]: { ...foe,
    team: foe.team.map((c) => (c.uid === foe.activeUid || c.fainted ? c : stub(c))), items: foe.items.map(stub), deck: foe.deck.map(stub) } } }
}
/** Intercambia p1↔p2 (jugadores, ajustes, turno, cambio pendiente y ganador). */
export function mirror(state) {
  const { p1, p2 } = state.players
  return { ...state, players: { p1: { ...p2, id: 'p1', name: 'Tú' }, p2: { ...p1, id: 'p2', name: 'Rival' } },
    flags: { p1: state.flags.p2, p2: state.flags.p1 }, turn: swap(state.turn), first: swap(state.first), pendingSwap: swap(state.pendingSwap), winner: swap(state.winner) }
}
export const guestView = (state) => mirror(redactFor(state, 'p2'))

// ── Sincronía online por INSTRUCCIONES ──
// Cada cliente ejecuta el mismo motor determinista; por la red solo viajan acciones ({type, uid, rand, key}), nunca estados.
// Para detectar desincronías se compara una huella del estado de juego (sin textos ni nombres, que cambian según quién mira).
const strip = (p) => ({ ...p, name: undefined, id: undefined })
/** Parte del estado que debe ser idéntica en ambos clientes, SIEMPRE en el marco del anfitrión (p1 = anfitrión). `mine` = soy p1 en mi marco. */
export function syncCore(state, hostFrame = true) {
  const st = hostFrame ? state : mirror(state)
  return { players: { p1: strip(st.players.p1), p2: strip(st.players.p2) }, turn: st.turn, pendingSwap: st.pendingSwap, winner: st.winner, actionsLeft: st.actionsLeft, itemsOnly: st.itemsOnly, passAfterSwap: st.passAfterSwap, turnSeq: st.turnSeq }
}
/** Huella FNV-1a de 32 bits (rápida, suficiente para detectar divergencias). */
export function hashState(state, hostFrame = true) {
  const str = JSON.stringify(syncCore(state, hostFrame)); let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(16)
}
