import { useSpectatorFeed } from './tournament/useSpectatorFeed.js'
import { levelsFor } from './data/seasons.js'
import SeasonLayer from './season/SeasonLayer.jsx'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useGameEngine } from './hooks/useGameEngine.js'
import { CHARACTERS, ITEMS } from './data/cards.js'
import { handOf, getActive, getActor, itemPlayable } from './engine/index.js'
import Board from './components/Board.jsx'
import Hand from './components/Hand.jsx'
import MainMenu from './components/MainMenu.jsx'
import SurvivalMap from './components/SurvivalMap.jsx'
import Casino from './casino/Casino.jsx'
import Tournament from './tournament/Tournament.jsx'
import RogueRun from './components/RogueRun.jsx'
import * as R from './rogue/run.js'
import { PERKS, FLOORS } from './data/rogue.js'
import { LEVELS, levelSpec, loadProgress } from './data/survival.js'
import { loadDeck, activeCounts } from './data/deck.js'
import { InfoPanel, ConfirmDialog, Toast } from './components/Overlays.jsx'
import { PreviewProvider } from './components/CardPreview.jsx'
import { Confetti } from './components/Effects.jsx'
import { MenuButtons } from './components/InfoHud.jsx'
import { preloadCatalog } from './ui/preload.js'
import { Z } from './ui/layers.js'
import AuthScreen, { Connecting, ClaimScreen } from './components/AuthScreen.jsx'
import TutorialGate from './tutorial/Tutorial.jsx'
import { Coin, PcShop } from './components/ProfileBar.jsx'
import { ServerContext, useServer } from './net/useServer.js'
import { sharedClient } from './net/server.js'
import { attachRoom } from './net/connection.js'
import { usePresence } from './net/usePresence.js'
import PresenceBanner from './ui/PresenceBanner.jsx'
import CoinToss from './ui/CoinToss.jsx'
import MatchupAnnouncer from './ui/MatchupAnnouncer.jsx'
import TurnTimer from './ui/TurnTimer.jsx'
import { useHitFlash } from './ui/efficacyFlash.jsx'
import { useTurnTimer } from './hooks/useTurnTimer.js'
import { TURN } from './engine/turn.js'
import { COIN } from './ui/coin.js'
import { SoundButton } from './ui/SoundControl.jsx'
import { useBattleAudio, useAudioSync, sfx, audio } from './audio/index.js'

const END_WHY = { idle: ['Tu rival estaba inactivo', 'Perdiste por inactividad'], forfeit: ['Tu rival se ha rendido', 'Te has rendido'] }
const NO_PAY = { too_short: 'Partida demasiado corta: sin monedas.', too_fast: 'Combate demasiado corto: sin monedas.', disputed: 'Resultado no confirmado por ambos jugadores: sin monedas.', already_cleared: 'Nivel ya superado antes: sin monedas.', already_claimed: 'Piso ya cobrado en esta run.', ai_lost: 'Contra la IA solo se cobra al ganar.' }
/** Recompensa de monedas bajo el título de fin de partida (llega del servidor unos instantes después). */
function RewardLine({ pay, pending }) {
  if (!pay) return pending ? <p className="text-neutral-400 text-sm mt-2" role="status">Calculando recompensa…</p> : null
  return pay.coins > 0
    ? <motion.p initial={{ opacity: 0, y: 10, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} role="status" className="mt-3"><Coin n={`+${pay.coins}`} className="px-5 py-2 rounded-xl bg-amber-300/20 border border-amber-300/50 text-amber-200 text-3xl" /></motion.p>
    : pay.reason ? <p className="text-neutral-400 text-sm mt-2" role="status">{NO_PAY[pay.reason] || ''}</p> : null
}

function Game({ session, onExit, onRematch, onNext, onWin, onResult }) {
  const game = useGameEngine({ mode: session.mode, net: session.net, decks: session.decks, aiLevel: session.aiLevel, rivalName: session.rivalName, coin: session.coin ?? COIN.ENABLED, resume: !!session.resume })
  useBattleAudio(game)
  const sv = session.survival, rg = session.rogue
  const rivalPublic = !!(sv || rg) // Campaña y Rogue: la plantilla de personajes del rival se conoce de antemano (mapa / anuncio del piso)
  const { state, myTurn, mustSwap, busy, cantAct, pickMode, menuOpen, toggleFlag, synced, canItemNow, canSwapNow, swapBlocked, canIssue, queued, queueLocked } = game
  const { attack, defend, ability, startPick, closeMenu, cancelPick } = game
  const [peerLeft, setPeerLeft] = useState(false)
  const { client, matchResult } = useServer()
  const onlineMode = session.mode !== 'ai'
  const waitingOnRival = !game.synced || !!game.toss || (!state?.winner && !!state && getActor(state) === 'p2')
  useEffect(() => { if (onlineMode && !state?.winner && matchResult && matchResult.won != null) { audio.stopMusic(); sfx(matchResult.won ? 'win' : 'lose') } }, [matchResult]) // eslint-disable-line  el servidor resolvió la partida (inactividad / retirada)
  const [panel, setPanel] = useState(null)     // 'log' | 'types' | 'options' | 'discard' | null
  const [tutorialOn, setTutorialOn] = useState(false) // el tutorial de la partida está por salir o abierto (el aviso de eficacia espera)
  const linkRef = useRef(false)
  const turnClock = useTurnTimer(game, { enabled: session.clock ?? TURN.ENABLED, paused: tutorialOn || peerLeft, linkRef, online: onlineMode })
  const presence = usePresence(session.net, { enabled: onlineMode, role: session.mode, waiting: waitingOnRival && !turnClock.afk }) // tras agotar el tiempo, «esperar» no cuenta hasta que vuelva a tocar
  linkRef.current = !!(presence.linkDown || presence.peerAway)
  useHitFlash(state)
  const [confirm, setConfirm] = useState(null) // carta de la mano soltada en el campo, pendiente de confirmar
  const [drag, setDrag] = useState(null)       // { card, over } mientras arrastras una carta
  const [toast, setToast] = useState(null)
  const sidRef = useRef(null)                 // sesión de recompensa del servidor (combates contra la IA)
  const [reward, setReward] = useState(null)  // { coins, reason } de un combate contra la IA
  const pve = session.mode === 'ai' && session.fight
  useEffect(() => { if (!pve) return; let live = true; client.fightStart(session.fight).then((sid) => { if (live) sidRef.current = sid }); return () => { live = false } }, []) // eslint-disable-line
  useSpectatorFeed(client, session, state)
  const tourBot = !!session.tournament && session.mode === 'ai'
  useEffect(() => { // fin de partida: PvE → el servidor paga la sesión; online → informo de MI resultado y el servidor lo cruza con el del rival
    if (!state?.winner) return
    if (pve) client.fightEnd(sidRef.current, state.winner === 'p1').then((r) => setReward(r || { coins: 0, reason: null }))
    else if (session.mode !== 'ai') session.net?.finish(state.winner === 'p1')
    if (tourBot) client.tourReport(session.tournament.tid, state.winner === 'p1').then((r) => setReward({ coins: r?.coins || 0 })) // torneo contra un bot: informo de mi resultado
  }, [state?.winner]) // eslint-disable-line
  useEffect(() => { session.net?.setHandlers({ onClose: () => setPeerLeft(true) }) }, [session.net])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2200); return () => clearTimeout(t) }, [toast])
  useEffect(() => { if (game.queueNote) setToast(game.queueNote) }, [game.queueNote?.key]) // eslint-disable-line  avisos de la cola de acción (descartada por imposible, fijada…)

  useEffect(() => { if (sv && state?.winner === 'p1') onWin?.(sv.level) }, [state?.winner]) // eslint-disable-line  Campaña: guarda el nivel superado
  useEffect(() => { if (rg && state?.winner) onResult?.(state.winner === 'p1') }, [state?.winner]) // eslint-disable-line  Rogue: avanza la run (victoria) o la termina (derrota)

  const p1 = state?.players.p1
  /** ¿Se puede jugar esta carta de la mano ahora? null = sí; si no, el motivo (se muestra al arrastrar y al soltar). */
  const playReason = useCallback((c) => {
    if (!state || state.winner) return 'La partida ha terminado.'
    if (!myTurn && !canIssue) return busy ? 'Espera a que termine la animación.' : 'No es tu turno.'
    if (c.kind === 'item') {
      if (mustSwap) return 'Primero elige la carta que reemplaza a la caída.'
      if (canItemNow && !itemPlayable(p1, c)) return p1.guardUid ? 'Ya tienes un protector en el campo.' : 'Necesitas al menos un personaje en la mano.'
      return canItemNow ? null : p1.items.length === 0 ? 'No tienes objetos.' : p1.noItems > 0 ? 'Estás lleno: sin objetos este turno.' : 'No puedes usar objetos ahora.'
    }
    return canSwapNow ? null : state.itemsOnly ? 'Solo puedes usar objetos.' : swapBlocked === 'hp' ? 'Necesitas más de la mitad de vida para cambiar.' : 'Tu carta no puede cambiar ahora.'
  }, [state, myTurn, canIssue, busy, mustSwap, canItemNow, canSwapNow, swapBlocked, p1])
  const play = (c, guardUid) => (c.kind === 'item' ? game.useItem(c.uid, guardUid) : game.swap(c.uid))
  /** Los objetos se lanzan directamente (sin confirmación). Única excepción: «No puede sin su novio» con varios personajes en la mano → hay que ELEGIR cuál sale de protector. */
  const needsGuardPick = (c) => c.kind === 'item' && c.effect === 'sin_su_novio' && handOf(p1).length > 1
  const smartPlay = (c) => { const why = c.kind === 'item' && !mustSwap ? playReason(c) : null; if (why) return setToast({ key: Date.now(), text: why }); needsGuardPick(c) ? setConfirm(c) : play(c) }

  const onDrop = (c) => {
    const why = playReason(c)
    if (why) return setToast({ key: Date.now(), text: why })
    if (mustSwap || c.kind === 'item') smartPlay(c) // reemplazo forzado u objeto: sin confirmación
    else setConfirm(c)
  }
  const yes = useCallback((guardUid) => { const c = confirm; setConfirm(null); if (c && !playReason(c)) play(c, guardUid) }, [confirm, playReason]) // eslint-disable-line
  const no = useCallback(() => setConfirm(null), [])

  // Atajos: A atacar · D defender · H habilidad · O objeto · C cambiar · Esc cierra panel / menú / selección
  useEffect(() => {
    if (!synced) return
    const on = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT' || confirm) return
      const k = e.key.toLowerCase()
      if (k === 'escape') { if (panel) setPanel(null); else { closeMenu(); cancelPick() } return }
      if (panel) return
      if (k === 'a') attack(); else if (k === 'd') defend(); else if (k === 'h') ability()
      else if (k === 'o' && canItemNow) startPick('item'); else if (k === 'c' && canSwapNow && !mustSwap) startPick('swap')
    }
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on)
  })

  // uid → carta VISIBLE para el panel de hover (las cartas secretas del rival nunca se enlazan al panel)
  const index = useMemo(() => {
    const m = new Map()
    if (state) for (const [id, p] of Object.entries(state.players)) for (const c of [...p.team, ...p.items, ...p.discard, ...(id === 'p1' || rivalPublic ? p.deck : [])]) if (!c.hidden && c.name) m.set(c.uid, c)
    return m
  }, [state?.players, rivalPublic])
  const resolve = useCallback((uid) => index.get(uid), [index])

  // ¡TODOS los hooks van ANTES del `return` de «sincronizando»! El invitado online renderiza primero sin estado; un hook detrás de ese return cambiaba el nº de hooks al llegar
  // el estado y React reventaba («Rendered more hooks…») dejando solo el fondo. (El anfitrión nunca lo notaba: nace ya sincronizado.)
  const handCards = useMemo(() => (p1 ? [...handOf(p1), ...p1.items] : []), [p1?.team, p1?.items, p1?.activeUid]) // eslint-disable-line

  if (!synced) return <div className="h-screen grid place-items-center text-neutral-300 font-display text-xl" role="status">Sincronizando partida…</div>

  const reviving = mustSwap && !!getActive(p1)?.reviving // ✨ Segunda oportunidad: tu carta no ha caído, vuelve a tu mano
  const badge = state.winner ? 'Fin de la partida' : mustSwap ? 'Elige carta' : myTurn ? 'Tu turno' : 'Turno rival'
  const hint = state.winner ? '' : reviving ? '✨ Tu carta renace y vuelve a tu mano: elige quién sale ahora.' : mustSwap ? 'Tu carta cayó: elige otra de tu mano.'
    : pickMode === 'item' ? 'Elige el objeto que vas a usar.' : pickMode === 'swap' ? 'Elige el personaje que sale (el actual se descarta).'
    : queued ? `⏳ En cola: ${queued.label}${queueLocked ? ' (fijada)' : ' · pulsa tu carta para cambiarla'}`
    : !myTurn ? (canIssue ? 'Aún no es tu momento: pulsa tu carta para preseleccionar tu acción.' : busy ? '' : 'Esperando al rival…')
    : state.itemsOnly ? 'Solo puedes usar objetos (o pasar): pulsa tu carta.'
    : cantAct ? 'Tu carta no puede actuar: pulsa tu carta para usar un objeto, cambiar o pasar.'
    : 'Pulsa tu carta del campo para elegir una acción.'
  const extra = myTurn && state.actionsLeft > 1 ? ` · Acciones restantes: ${state.actionsLeft}` : ''
  const online = onlineMode
  const ended = online && !state.winner && matchResult && matchResult.won !== null && matchResult.won !== undefined // el servidor resolvió la partida (rival inactivo o retirado) sin que el motor tenga ganador
  const lastLevel = sv && sv.level >= LEVELS.length - 1
  const dropHint = drag && { card: drag.card, over: drag.over, reason: playReason(drag.card) }
  const flag = (k, label, title) => (
    <label className="flex items-start gap-2.5 text-[15px] text-neutral-200 cursor-pointer leading-snug" title={title}>
      <input type="checkbox" className="mt-1 accent-cyan-300 w-4 h-4" checked={state.flags.p1[k]} onChange={() => toggleFlag(k)} /> <span>{label}</span></label>)

  return (
    <PreviewProvider resolve={resolve} size="max" disabled={menuOpen || (!!panel && panel !== 'rival' && panel !== 'discard') || !!confirm}>
      {/* --hw: carta de la mano · --cw: carta del campo, calculada con el alto libre (cabecera 56 + margen 8 + mano) para que las dos filas SIEMPRE quepan */}
      <div className="h-screen flex flex-col overflow-hidden" data-menu={menuOpen ? 'open' : 'closed'}
        style={{ '--hw': 'clamp(120px, 17vh, 175px)', '--gw': 'calc(var(--cw) * 0.78)', '--cw': 'clamp(100px, calc(((100vh - 64px - var(--hw) * 1.12) / 2 - 92px) / 1.4), 200px)' }}>
        <header className="h-14 shrink-0 px-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1.6fr)] items-center gap-4">
          <h1 className="font-display text-2xl font-bold tracking-[.22em]">CARD <span className="text-neon">BATTLE</span></h1>
          <AnimatePresence mode="wait">
            <motion.span key={badge} data-tut="game-turn" initial={{ opacity: 0, y: -8, scale: 0.85 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
              className={`font-display px-6 py-1.5 rounded-full text-lg font-bold tracking-wide ${myTurn ? 'bg-neon text-black' : 'bg-white/10 text-neutral-200'}`}>{badge}</motion.span>
          </AnimatePresence>
          <div className="flex items-center justify-end gap-4 min-w-0">
            <p data-tut="game-hint" className="text-sm text-neutral-300 text-right leading-snug min-w-0">{hint}<b className="text-neon">{extra}</b>{myTurn && p1.noItems > 0 && <b className="text-amber-300"> · Sin objetos este turno</b>}</p>
            <SoundButton className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-base" />
            <MenuButtons onPanel={setPanel} canLeave={!state.winner} />
          </div>
        </header>

        <main className="relative flex-1 min-h-0">
          <Board game={game} onPanel={setPanel} dropHint={dropHint} />
          {/* tu mano: misma ligera bajada de saturación que tu carta activa cuando no es tu turno, sin desenfoque */}
          <motion.div animate={{ filter: (state.pendingSwap ?? state.turn) === 'p1' ? 'saturate(1)' : 'saturate(0.8)' }} transition={{ duration: 0.4 }}>
            <Hand cards={handCards} pickMode={pickMode} urgent={mustSwap}
              hint={reviving ? 'Tu carta renace: elige quién sale' : mustSwap ? 'Tu carta cayó: elige otra' : pickMode === 'item' ? 'Elige un objeto' : 'Elige el personaje que sale'}
              onPick={smartPlay} onCancel={cancelPick} onDrop={onDrop} onDragState={(d) => { if (d && !drag) sfx('card_pick'); else if (!d && drag) sfx('card_drop'); setDrag(d) }} />
          </motion.div>
        </main>

        <InfoPanel panel={panel} onClose={() => setPanel(null)} game={game} flag={flag} sessionCode={session.code} rivalPublic={rivalPublic} onLeave={sv ? onExit : rg ? () => { onResult?.(false); onExit() } : onExit} leaveWhat={rg ? 'run' : 'nivel'} notes={session.notes} />
        <TutorialGate id="game" when={!state.winner && !game.toss} onActiveChange={setTutorialOn} />
        <TurnTimer clock={turnClock} rival={game.rivalClock} turnSeq={state.turnSeq ?? 0} />
        <MatchupAnnouncer me={game.myActive} foe={game.foeActive} hold={!game.synced || !!game.toss || tutorialOn || !!state.winner} />
        {game.toss && <CoinToss first={game.toss.first} rivalName={game.rivalLabel.replace(/^Rival · /, '')} onDone={game.endToss} />}
        {online && <PresenceBanner presence={presence} rivalName={session.rivalName || 'Tu rival'} />}
        <ConfirmDialog card={confirm} active={getActive(p1)} hand={handOf(p1)} onYes={yes} onNo={no} />
        <Toast toast={toast} />

        <AnimatePresence>
          {(state.winner || peerLeft || ended) && (
            <motion.div className="fixed inset-0 bg-black/80 grid place-items-center" style={{ zIndex: Z.winner }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              {(state.winner === 'p1' || (ended && matchResult.won)) && <Confetti />}
              <motion.div className="text-center relative z-10" initial={{ scale: 0.5, rotate: -6 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', delay: state.winner ? 1.2 : 0 }}>
                <h2 className="font-display text-6xl font-bold mb-3">{ended ? (matchResult.won ? '¡Ganaste!' : 'Perdiste') : !state.winner ? 'Rival desconectado' : rg ? (state.winner === 'p1' ? (rg.floor >= FLOORS ? '¡Run completada!' : '¡Piso superado!') : 'Fin de la run') : sv ? (state.winner === 'p1' ? (lastLevel ? '¡Survival completado!' : '¡Nivel superado!') : 'Derrota') : (state.winner === 'p1' ? '¡Ganaste!' : 'Perdiste')}</h2>
                {ended && END_WHY[matchResult.reason] && <p className="text-neutral-300 mb-3">{END_WHY[matchResult.reason][matchResult.won ? 0 : 1]}</p>}
                {!state.winner && !ended && <p className="text-neutral-300 mb-5">Tu rival ha salido de la partida.</p>}
                <RewardLine pay={pve || tourBot ? reward : matchResult} pending={!!state.winner || online} />
                {rg && <p className="text-neutral-300 mb-2">Piso {rg.floor} · {rg.name}</p>}
                {sv && <p className="text-neutral-300 mb-2">Nivel {sv.level + 1} · {LEVELS[sv.level].name}</p>}
                <div className="flex gap-3 justify-center mt-4">
                  {sv && state.winner === 'p1' && !lastLevel && <button className="px-7 py-3 rounded-lg bg-neon text-black font-display font-bold text-xl" onClick={onNext}>Siguiente nivel</button>}
                  {sv && state.winner === 'p2' && <button className="px-7 py-3 rounded-lg bg-neon text-black font-display font-bold text-xl" onClick={onRematch}>Reintentar</button>}
                  {!sv && !rg && !online && !session.tournament && <button className="px-7 py-3 rounded-lg bg-neon text-black font-display font-bold text-xl" onClick={onRematch}>Jugar de nuevo</button>}
                  {rg
                    ? <button className="px-7 py-3 rounded-lg bg-neon text-black font-display font-bold text-xl" onClick={onExit}>{state.winner === 'p1' && rg.floor < FLOORS ? 'Continuar' : 'Ver resultado'}</button>
                    : <button className={`px-7 py-3 rounded-lg font-display font-bold text-xl ${online || session.tournament || (sv && (lastLevel || !state.winner)) ? 'bg-neon text-black' : 'bg-white/10 hover:bg-white/20'}`} onClick={onExit}>{sv ? 'Volver al mapa' : session.tournament ? 'Volver al torneo' : 'Menú principal'}</button>}
                </div>
              </motion.div>
            </motion.div>)}
        </AnimatePresence>
      </div>
    </PreviewProvider>
  )
}

function AppInner() {
  const { client, profile } = useServer()
  const album = profile?.album, saved = profile?.state // todo el progreso vive en la base de datos (profile.state)
  const [session, setSession] = useState(null) // { mode:'ai'|'host'|'guest', net, code?, decks, survival?:{level}, aiLevel?, rivalName? }
  const [view, setView] = useState('menu')     // 'menu' | 'map' (Campaña) | 'rogue' | 'casino'
  const [menuAt, setMenuAt] = useState('choose') // submenú del inicio que se reabre al volver: 'choose' | 'single' | 'online'
  const [round, setRound] = useState(0)
  const progress = loadProgress(saved)                  // niveles de Campaña superados seguidos (base de datos)
  const [run, setRun] = useState(() => R.loadRun(saved?.rogue_save)) // run de Rogue en curso (se guarda en la base de datos tras cada decisión)
  const runRef = useRef(run); runRef.current = run
  useAudioSync() // ajustes de sonido de la cuenta (profile.state.audio) → motor de audio
  const { resumeMatch } = useServer()
  useEffect(() => { // recarga de la página en plena partida online: el servidor te devuelve a ella y el rival (o la copia del servidor) te pasa el estado
    if (!resumeMatch || session) return
    const m = client.consumeResume(); if (!m) return
    setSession({ mode: m.role, net: attachRoom(client, {}, { live: true, snap: m.snap }), code: m.code, decks: m.role === 'host' ? { p1: m.decks.host, p2: m.decks.guest } : {}, rivalName: m.rival?.name, resume: true, ...(m.tour ? { tournament: { tid: m.tour.tid } } : {}) })
    setRound((r) => r + 1)
  }, [resumeMatch]) // eslint-disable-line
  useEffect(() => { preloadCatalog([...CHARACTERS, ...ITEMS], album) }, [!!album]) // eslint-disable-line — «precocinado»: lo tuyo primero y el resto en ratos libres (caché LRU)
  if (CHARACTERS.length < 3) return (
    <div className="min-h-screen grid place-items-center text-center p-6">
      <div><h1 className="text-xl font-bold mb-2">Faltan las cartas</h1>
        <p className="text-neutral-300">Copia tus PNG en <code>src/card_imgs/</code> (mismos nombres de archivo) y recarga.<br />Encontradas: {CHARACTERS.length} (mínimo 3).</p></div>
    </div>)

  /** Survival: tu mazo (el del constructor o aleatorio) contra el enemigo PREFIJADO del nivel i, con la IA de ese nivel. */
  const startLevel = (i) => {
    const l = levelsFor(profile?.season)[i]
    setSession({ mode: 'ai', net: null, decks: { p1: activeCounts(loadDeck(saved?.deck, album), album), p2: levelSpec(l) }, survival: { level: i }, aiLevel: l.ai, rivalName: `Nivel ${i + 1}`, fight: { kind: 'campaign', level: i } })
    setRound((r) => r + 1)
  }
  const onWin = (i) => { const n = Math.max(progress, i + 1); if (n !== progress) client.saveState('survival_progress', n).catch(() => {}) }
  const exit = () => { session.net?.close(); setMenuAt(session.mode === 'ai' ? 'single' : 'online'); setView(session.survival ? 'map' : session.rogue ? 'rogue' : session.tournament ? 'tournament' : 'menu'); setSession(null) }

  // ── Rogue ──
  const change = (r) => { setRun(r); client.saveState('rogue_save', r ?? null).catch(() => {}); if (r && (r.phase === 'won' || r.phase === 'lost') && r.floor > R.loadBest(saved)) client.saveState('rogue_best', r.floor).catch(() => {}) }
  const startRogueBattle = (enc) => {
    const cur = runRef.current, note = (k, mine) => ({ mine, icon: PERKS[k].icon, name: PERKS[k].name, desc: PERKS[k].desc })
    change(R.startBattle(cur))
    setSession({ mode: 'ai', net: null, decks: { p1: R.playerSpec(cur), p2: enc.spec }, rogue: { floor: enc.floor, name: enc.name }, aiLevel: enc.ai, fight: { kind: 'rogue', floor: enc.floor, run: cur.seed },
      rivalName: `Piso ${enc.floor} · ${enc.name}${enc.mod ? ' ' + PERKS[enc.mod].icon : ''}`, notes: [...cur.perks.map((k) => note(k, true)), ...(enc.mod ? [note(enc.mod, false)] : [])] })
    setRound((r) => r + 1)
  }
  const onRogueResult = (won) => { const cur = runRef.current; if (cur) change(won ? R.winBattle(cur) : R.loseRun(cur)) }

  if (session) return <Game key={round} session={session} onRematch={() => (session.survival ? startLevel(session.survival.level) : setRound((r) => r + 1))}
    onNext={() => startLevel(session.survival.level + 1)} onWin={onWin} onResult={onRogueResult} onExit={exit} />
  if (view === 'casino') return <Casino onExit={() => setView('menu')} renderShop={(open, onClose) => <PcShop open={open} onClose={onClose} />} />
  if (view === 'tournament') return <Tournament onExit={() => { setMenuAt('online'); setView('menu') }} onStart={(sess) => { setSession(sess); setRound((r) => r + 1) }} />
  if (view === 'map') return <SurvivalMap levels={levelsFor(profile?.season)} progress={progress} onPlay={startLevel} onBack={() => setView('menu')} onReset={() => client.saveState('survival_progress', null).catch(() => {})}
    deckLabel={activeCounts(loadDeck(saved?.deck, album)) ? 'personalizado' : 'aleatorio de tu álbum'} />
  if (view === 'rogue') return <RogueRun run={run} best={R.loadBest(saved)} onChange={change} onBattle={startRogueBattle} onNew={() => change(R.newRun())} onAbandon={() => change(R.loseRun(run))} onExit={() => setView('menu')} />
  const live = run && !['won', 'lost'].includes(run.phase)
  return <><SeasonLayer id={profile?.season} /><MainMenu onCasino={() => setView('casino')} onTournament={() => setView('tournament')} startAt={menuAt} onSubmenu={setMenuAt} onStart={(sess) => { setSession(sess); setRound((r) => r + 1) }} onSurvival={() => { setMenuAt('single'); setView('map') }} onRogue={() => { setMenuAt('single'); setView('rogue') }} rogueInfo={live ? `Continuar tu run · piso ${Math.min(run.floor + 1, FLOORS)}/${FLOORS}` : undefined} /></>
}

/** Puerta de acceso: sin cuenta no se ve el juego. Una cuenta antigua (sin contraseña) debe elegir usuario y contraseña antes de seguir. */
function AuthGate({ children }) {
  const { auth, status, profile } = useServer()
  if (auth === 'in') return profile?.legacy ? <ClaimScreen name={profile.name} /> : children
  if (auth === 'unknown') return <Connecting offline={status === 'offline'} />
  return <AuthScreen />
}

/** `client`: ServerClient (por defecto el compartido de la app; las pruebas inyectan el suyo). */
export default function App({ client = null }) {
  const c = useMemo(() => client || sharedClient(), [client])
  useEffect(() => { c.start() }, [c])
  return <ServerContext.Provider value={c}><AuthGate><AppInner /></AuthGate></ServerContext.Provider>
}
