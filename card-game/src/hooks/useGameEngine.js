import { useServer } from '../net/useServer.js'
import { applySkinsToPlayer } from '../data/skins.js'
import { legendaryImage } from '../ui/legendaryArt.js'
import { useState, useRef, useEffect, useCallback } from 'react'
import { reducer, initialState, getActor, getActive, swapBlock, canUseItems } from '../engine/index.js'
import { aiPick } from '../engine/ai.js'
import { canAct } from '../engine/statusEffects.js'
import { getUseAbility } from '../engine/abilities.js'
import { mirror, hashState } from '../engine/view.js'
import { flipFirst } from '../ui/coin.js'
import { getTypeMod } from '../data/types.js'
import { QUEUE_LOCK_MS, validateAction, describeAction } from '../engine/queue.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// impact = ms de animación antes de aplicar el efecto; after = ms hasta poder actuar de nuevo
const TIMING = { attack: { impact: 380, after: 800 }, ability: { impact: 450, after: 750 }, item: { impact: 750, after: 800 }, defend: { impact: 250, after: 650 } }
const AI_DELAY = 900, AI_DELAY_AFTER_KO = 2000 // tras una baja, la carta caída tiene tiempo de girarse y quedar tumbada
const REMOTE_OK = new Set(['ATTACK', 'DEFEND', 'ABILITY', 'ITEM', 'SWAP', 'PASS', 'TIMEOUT']) // acciones que el rival puede pedir

/** Sanea una instrucción recibida por la red: solo tipos conocidos, uids como texto y tiradas numéricas en [0,1). */
function cleanRemote(a) {
  if (!a || !REMOTE_OK.has(a.type)) return null
  const rand = Array.isArray(a.rand) ? a.rand.slice(0, 64).map((x) => (Number.isFinite(x) ? Math.min(0.999999, Math.max(0, x)) : 0.5)) : []
  return { type: a.type, ...(a.uid ? { uid: String(a.uid) } : {}), ...(a.guardUid ? { guardUid: String(a.guardUid) } : {}), rand, ...(Number.isInteger(a.turnSeq) ? { turnSeq: a.turnSeq } : {}), key: Number.isFinite(a.key) ? a.key : Date.now() }
}

/**
 * Motor + animaciones. Tres modos con la MISMA interfaz hacia la UI (el jugador local siempre es «p1»):
 *  · 'ai'    → el rival lo juega aiPick().
 *  · 'host' / 'guest' → ONLINE POR INSTRUCCIONES (lockstep). El servidor es un relé tonto; cada cliente carga sus propios recursos (las imágenes salen de los ids
 *    de carta en local) y ejecuta el MISMO motor determinista. Por la red solo viajan INSTRUCCIONES, nunca estados:
 *      {t:'act', n, action:{type, uid?, guardUid?, rand[], key}}  → «yo hago esto» (las tiradas de azar las pone quien actúa, así ambos resuelven igual)
 *      {t:'flag', flag, value}                                     → ajuste (mechero/bufanda)
 *      {t:'sum', n, h}                                             → huella del estado tras la acción n (detecta desincronías)
 *      {t:'init', state, seq} · {t:'hello'} · {t:'resync'}         → reparto inicial (host→invitado, UNA vez) y petición de reparto/recuperación
 *    Si una huella no coincide, el invitado pide `resync` y el anfitrión reenvía el estado completo (red de seguridad, no el camino normal).
 *
 * RECONEXIÓN (pantalla apagada, navegador minimizado, red caída o RECARGA de la página): una desconexión NO cancela la partida (ver server/relay.js). Al volver, el cliente que tiene estado
 * y el que va por delante mandan su estado al otro:
 *      {t:'sync', seq}  → «yo voy por `seq` acciones»: quien tiene el estado y va igual o por delante contesta con `init`; quien va por detrás contesta con su propio `sync` (para que le manden el estado).
 *    Con `resume:true` (página recargada) el cliente nace SIN estado (nunca crea uno nuevo, aunque sea el anfitrión), pide `sync` con seq −1 y el RIVAL le devuelve el suyo (la «copia» es el otro jugador).
 *    Si los DOS pierden el estado a la vez, tras unos segundos se usa la copia que el anfitrión va subiendo al servidor (`net.snap`) en cada acción.
 * CARA O CRUZ (`coin:true`): antes de empezar se sortea quién abre (state.first; lo sortea quien crea la partida y viaja en el estado inicial) y la interfaz enseña la moneda (`toss`); hasta `endToss()` el motor está «ocupado».
 *
 * COLA DE ACCIÓN (engine/queue.js): fuera de tu turno (o durante una animación) puedes elegir acción: se guarda en `queued` y se ejecuta sola cuando el motor te da la mano.
 * Se puede cambiar/cancelar hasta `lockMs` antes de ese momento (`queueLocked`). Antes de ejecutarla se vuelve a validar (el rival pudo aturdirte, etc.).
 */
export function useGameEngine({ mode = 'ai', net = null, decks, aiLevel = 2, rivalName = null, lockMs = QUEUE_LOCK_MS, coin = false, resume = false } = {}) {
  const isGuest = mode === 'guest', online = mode === 'host' || mode === 'guest'
  const csRef = useRef(null)                       // estado en MI marco (yo = p1), siempre al día (el estado de React va un render por detrás)
  const { profile } = useServer(), mySkins = profile?.state?.skins
  if (csRef.current === null && !isGuest && !resume) { // el invitado (y quien recarga la página) espera el reparto del rival (`init`)
    const st = initialState(decks, { first: coin ? flipFirst() : 'p1' })
    csRef.current = st?.players?.p1 && mySkins ? { ...st, players: { ...st.players, p1: applySkinsToPlayer(st.players.p1, mySkins, legendaryImage) } } : st // skins de legendarias equipadas (solo imagen)
  }
  const [state, setState] = useState(csRef.current)
  const [toss, setToss] = useState(() => (coin && csRef.current ? { first: csRef.current.first } : null)) // cara o cruz pendiente: { first:'p1'|'p2' }
  const [fx, setFx] = useState(null)   // animación en curso: { attacker, kind:'attack'|'ability'|'item'|'defend', ability:bool, item?, key }
  const [busy, setBusy] = useState(!!toss)
  const [menuOpen, setMenuOpen] = useState(false) // menú «araña» de acciones abierto sobre tu carta
  const [pick, setPick] = useState(null)          // 'item' | 'swap' → eliges una carta de tu mano
  const busyRef = useRef(!!toss), tossRef = useRef(!!toss) // tossRef: el motor está «ocupado» solo por el cara o cruz (el reparto al rival NO espera a la moneda)
  const [queued, setQueued] = useState(null)     // acción preseleccionada { action, icon, label, key } o null
  const [locked, setLocked] = useState(false)    // dentro del margen de bloqueo: la acción en cola ya no se puede cambiar
  const [queueNote, setQueueNote] = useState(null) // { key, text }: aviso para la UI (acción en cola descartada por imposible)
  const [rivalClock, setRivalClock] = useState(null) // cuenta atrás de turno que anuncia el rival online: { turnSeq, secs, at }
  const queuedRef = useRef(null), lockedRef = useRef(false)
  const seq = useRef(0), sums = useRef({ mine: new Map(), theirs: new Map() }), inbox = useRef(Promise.resolve())

  /** Termina el cara o cruz: libera el motor (a partir de aquí se puede jugar; si abre el rival, la IA o su instrucción ya esperan). */
  const endToss = useCallback(() => { tossRef.current = false; setToss(null); busyRef.current = false; setBusy(false) }, [])
  const startToss = useCallback((first) => { tossRef.current = true; setToss({ first }); busyRef.current = true; setBusy(true) }, [])
  /** Adopta un estado recibido (reparto, recuperación o copia del servidor): `first` = es la primera vez que este cliente tiene estado (entonces va el cara o cruz, salvo al recuperar). */
  const adopt = useCallback((st, sq) => {
    const first = !csRef.current
    csRef.current = st; seq.current = Number(sq) || 0; sums.current = { mine: new Map(), theirs: new Map() }
    setState(st); setFx(null)
    if (first && coin && !resume) startToss(st.first === 'p2' ? 'p2' : 'p1')
  }, [coin, resume, startToss])

  const apply = useCallback((action) => { const next = reducer(csRef.current, action); csRef.current = next; setState(next); return next }, [])

  /** Tras aplicar una acción online: manda mi huella y la compara con la del otro lado si ya llegó. */
  const checkpoint = useCallback((n, next) => {
    if (!online) return
    const h = hashState(next, !isGuest)
    net.send({ t: 'sum', n, h })
    const theirs = sums.current.theirs.get(n)
    if (theirs === undefined) sums.current.mine.set(n, h)
    else { sums.current.theirs.delete(n); if (theirs !== h && isGuest) net.send({ t: 'resync' }) }
  }, [online, isGuest, net])

  /** Ejecuta una acción con su animación: anima → aplica en el momento del impacto → espera → libera. `remote`: la pide el rival (espera su turno de animación, nunca se descarta). */
  const run = useCallback(async (side, action, { remote = false } = {}) => {
    if (remote) { while (busyRef.current) await sleep(25) } else if (busyRef.current) return
    busyRef.current = true; setBusy(true); if (side === 'p1') { setMenuOpen(false); setPick(null) } // (la acción del rival no cierra el menú con el que estás preseleccionando)
    // rand/key los genera quien actúa (la UI local, la IA o, online, el emisor) para que el reducer sea puro y ambos clientes resuelvan igual
    const full = { ...action, rand: action.rand ?? Array.from({ length: 24 }, Math.random), key: action.key ?? Date.now() }
    const n = seq.current + 1
    if (online && !remote) net.send({ t: 'act', n, action: full }) // la INSTRUCCIÓN viaja al empezar: el rival anima a la vez que yo
    const me = csRef.current.players[side]
    let anim = null
    if (full.type === 'ATTACK') anim = { kind: 'attack', ability: false }
    if (full.type === 'DEFEND') anim = { kind: 'defend', ability: false }
    if (full.type === 'ABILITY') anim = { kind: 'ability', ability: true }
    if (full.type === 'ITEM') anim = { kind: 'item', ability: false, item: me.items.find((i) => i.uid === full.uid) }
    if (anim) { setFx({ attacker: side, ...anim, key: Date.now() }); await sleep(TIMING[anim.kind].impact) }
    const next = apply(full); seq.current = n; checkpoint(n, next)
    if (online && !isGuest) net.snap?.(n, next) // copia de seguridad en el servidor (solo se usa si los dos jugadores pierden su estado a la vez)
    const after = anim ? TIMING[anim.kind].after : 600
    if (!next.winner && getActor(next) === 'p1') { // la siguiente acción será MÍA: los últimos `lockMs` de la animación bloquean los cambios de la cola
      await sleep(Math.max(0, after - lockMs)); lockedRef.current = true; setLocked(true); await sleep(Math.min(after, lockMs))
    } else await sleep(after)
    setFx(null); lockedRef.current = false; setLocked(false); busyRef.current = false; setBusy(false)
  }, [net, online, isGuest, apply, checkpoint, lockMs])

  // ── Rival IA ──
  useEffect(() => {
    if (mode !== 'ai' || state.winner || busy || getActor(state) !== 'p2') return
    const t = setTimeout(() => run('p2', aiPick(state, 'p2', aiLevel)), state.pendingSwap === 'p2' ? AI_DELAY_AFTER_KO : AI_DELAY)
    return () => clearTimeout(t)
  }, [mode, state, busy, run, aiLevel])

  // ── Online: reparto inicial + instrucciones del rival ──
  useEffect(() => {
    if (!online) return
    const sendInit = async () => { // el reparto se manda en reposo: así incluye todas las acciones ya anunciadas
      while (busyRef.current && !tossRef.current) await sleep(25)
      if (csRef.current) net.send({ t: 'init', seq: seq.current, state: mirror(csRef.current) })
    }
    const off = net.subscribe((m) => {
      if (m.t === 'act') {
        const a = cleanRemote(m.action); if (!a) return
        inbox.current = inbox.current.then(async () => { // las instrucciones se ejecutan en orden, una a una
          if (!csRef.current || (Number.isFinite(m.n) && m.n <= seq.current)) return // ya incluida en el reparto
          while (busyRef.current) await sleep(25)
          const s = csRef.current
          if (s.winner || getActor(s) !== 'p2') { if (isGuest) net.send({ t: 'resync' }); return } // instrucción imposible: algo se desfasó
          await run('p2', a, { remote: true })
        })
      } else if (m.t === 'clock') { // solo informativo: quien decide el paso es su cliente
        setRivalClock(Number.isFinite(m.secs) ? { turnSeq: m.turnSeq, secs: m.secs, at: Date.now() } : null)
      } else if (m.t === 'flag') {
        if ((m.flag === 'lighter' || m.flag === 'scarf') && csRef.current) apply({ type: 'SET_FLAG', player: 'p2', flag: m.flag, value: !!m.value })
      } else if (m.t === 'sum') {
        const mine = sums.current.mine.get(m.n)
        if (mine === undefined) sums.current.theirs.set(m.n, m.h)
        else { sums.current.mine.delete(m.n); if (mine !== m.h && isGuest) net.send({ t: 'resync' }) }
      } else if (m.t === 'init' && m.state) {
        const have = !!csRef.current
        if (!(isGuest || !have || Number(m.seq) > seq.current)) return // el anfitrión solo acepta un reparto si no tiene estado o el del rival va por delante
        inbox.current = inbox.current.then(async () => { while (busyRef.current && !tossRef.current && csRef.current) await sleep(25); adopt(m.state, m.seq) }) // se instala en reposo y en orden: nunca en mitad de una animación
      } else if (m.t === 'sync') { // tras una reconexión: el que va por delante (o igual) manda su estado; el que va por detrás se lo pide
        if (!csRef.current) return
        const theirs = Number.isFinite(m.seq) ? m.seq : -1
        if (seq.current < theirs) net.send({ t: 'sync', seq: seq.current }); else sendInit()
      } else if ((m.t === 'hello' || m.t === 'resync') && !isGuest) sendInit()
    })
    net.setHandlers?.({ onRejoin: () => { if (csRef.current) net.send({ t: 'sync', seq: seq.current }) } }) // mi conexión volvió: comparo mi estado con el del rival
    if (resume) net.send({ t: 'sync', seq: -1 }); else if (isGuest) net.send({ t: 'hello' }); else sendInit()
    return off
  }, [online, isGuest, resume, net, run, apply, adopt])
  // Sin estado (invitado, o página recargada) se sigue pidiendo hasta recibirlo; si nadie lo tiene (los dos recargaron), a los pocos segundos se usa la copia del servidor
  useEffect(() => { if ((!isGuest && !resume) || state) return; const t = setInterval(() => net.send(resume ? { t: 'sync', seq: -1 } : { t: 'hello' }), 1500); return () => clearInterval(t) }, [isGuest, resume, state, net])
  useEffect(() => {
    if (!resume || state) return
    const t = setTimeout(() => { const sn = net.snapshot?.(); if (sn?.state && !csRef.current) adopt(isGuest ? mirror(sn.state) : sn.state, sn.seq) }, 4000)
    return () => clearTimeout(t)
  }, [resume, state, net, isGuest, adopt])

  const synced = !!state
  const p1 = state?.players.p1
  const myActive = synced ? getActive(p1) : null, foeActive = synced ? getActive(state.players.p2) : null
  const isBusy = busy
  const myTurn = synced && !state.winner && !isBusy && getActor(state) === 'p1'
  const mustSwap = synced && !state.winner && state.pendingSwap === 'p1'
  const cantAct = synced && (!canAct(myActive) || state.itemsOnly)  // sin Atacar/Defender/Habilidad (aturdida, o solo objetos)
  const free = myTurn && !mustSwap
  const planning = synced && !state.winner && !mustSwap && !myTurn   // no es tu momento (turno rival o animación en curso): puedes PRESELECCIONAR
  const canIssue = free || planning                                  // «puedo dar una orden»: ejecutarla ya o dejarla en cola
  const block = synced ? swapBlock(p1) : null                         // 'locked' | 'hp' | null
  const canSwapNow = synced && ((myTurn && (mustSwap || (block === null && !state.itemsOnly))) || (planning && block === null && !state.itemsOnly))
  const canItemNow = synced && canIssue && canUseItems(p1) && p1.items.length > 0
  const canAbilityNow = synced && canIssue && !cantAct && !!getUseAbility(myActive) && !myActive.abilityUsed

  // Si ya no puedes dar órdenes (fin de partida o debes reemplazar una carta caída), se cierran menú y selección y se descarta la cola
  const dropQueue = useCallback((text) => { if (!queuedRef.current) return; queuedRef.current = null; setQueued(null); if (text) setQueueNote({ key: Date.now(), text }) }, [])
  useEffect(() => { if (!canIssue) { setMenuOpen(false); setPick(null) } if (synced && (state.winner || mustSwap)) dropQueue(mustSwap && !state.winner ? 'Tu carta cayó: la acción en cola se cancela.' : null) }, [canIssue, mustSwap, synced, state?.winner, dropQueue])

  // ── Ejecución de la acción en cola: en cuanto el motor te da la mano ──
  useEffect(() => {
    const q = queuedRef.current
    if (!q || !myTurn || mustSwap) return
    queuedRef.current = null; setQueued(null)
    const why = validateAction(csRef.current, 'p1', q.action)  // el rival pudo cambiar las cosas mientras tanto
    if (why) return setQueueNote({ key: Date.now(), text: `Tu acción en cola (${q.label}) ya no es posible: ${why}` })
    run('p1', q.action)
  }, [myTurn, mustSwap, queued, run])

  /** Guarda (o sustituye) la acción en cola. false si no se puede: bloqueada por el margen, o imposible ahora. */
  const enqueue = (action) => {
    const s = csRef.current
    if (!s || s.winner || s.pendingSwap === 'p1') return false
    if (queuedRef.current && lockedRef.current) { setQueueNote({ key: Date.now(), text: '🔒 Acción fijada: ya se está ejecutando.' }); return false }
    const why = validateAction(s, 'p1', action)
    if (why) { setQueueNote({ key: Date.now(), text: why }); return false }
    const q = { action, ...describeAction(s, 'p1', action), key: Date.now() }
    queuedRef.current = q; setQueued(q); setMenuOpen(false); setPick(null)
    return true
  }
  /** Da una orden: si el motor ya te da la mano, se ejecuta; si no, queda en cola. */
  const act = (action) => {
    const ready = !busyRef.current && csRef.current && !csRef.current.winner && getActor(csRef.current) === 'p1'
    if (ready) { if (queuedRef.current) return; return run('p1', action) } // (si hay una en cola a punto de saltar, manda ella: evita la carrera entre el clic y la ejecución)
    enqueue(action)
  }
  const cancelQueue = () => { if (!queuedRef.current) return; if (lockedRef.current) return setQueueNote({ key: Date.now(), text: '🔒 Acción fijada: ya no se puede cancelar.' }); dropQueue() }
  const pickMode = mustSwap ? 'swap' : pick
  /** Orden automática (sin jugadas / tiempo agotado). Solo la emite el dueño del turno; `run` marca el motor ocupado al instante, así que no puede salir dos veces. */
  const autoPlay = useCallback((action) => {
    const s = csRef.current
    if (!action || !s || s.winner || busyRef.current || getActor(s) !== 'p1' || action.turnSeq !== (s.turnSeq ?? 0)) return false
    run('p1', action); return true
  }, [run])

  return {
    mode, synced, state, fx, toss, endToss, free, canIssue, busy: isBusy, myActive, foeActive, myTurn, mustSwap, cantAct, canSwapNow, canItemNow, canAbilityNow, swapBlocked: block,
    typeMod: synced ? getTypeMod(myActive.type, foeActive.type) : 0,
    rivalLabel: rivalName ?? (mode === 'ai' ? 'Rival · IA' : 'Rival · online'),
    // menú de acciones y modo «elige una carta de tu mano»
    menuOpen, pickMode,
    openMenu: () => canIssue && setMenuOpen(true),
    closeMenu: () => setMenuOpen(false),
    startPick: (kind) => { setMenuOpen(false); setPick(kind) },
    cancelPick: () => setPick(null),
    // acciones
    attack: () => canIssue && !cantAct && act({ type: 'ATTACK' }),
    defend: () => canIssue && !cantAct && act({ type: 'DEFEND' }),
    ability: () => canAbilityNow && act({ type: 'ABILITY' }),
    pass: () => canIssue && cantAct && act({ type: 'PASS' }),
    swap: (uid) => canSwapNow && act({ type: 'SWAP', uid }),
    useItem: (uid, guardUid) => canItemNow && act({ type: 'ITEM', uid, ...(guardUid ? { guardUid } : {}) }),
    // cola de acción (preselección)
    autoPlay, rivalClock, sendClock: (turnSeq, secs) => { if (online) net.send({ t: 'clock', turnSeq, secs }) },
    queued, queueLocked: locked && !!queued, queueNote, cancelQueue, lockMs,
    toggleFlag: (flag) => {
      const value = !state.flags.p1[flag]
      apply({ type: 'SET_FLAG', player: 'p1', flag, value }); if (online) net.send({ t: 'flag', flag, value }) // ajuste local + instrucción al rival
    },
  }
}
