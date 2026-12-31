import { useSpectatorFeed } from '../tournament/useSpectatorFeed.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useGameEngine } from '../hooks/useGameEngine.js'
import { handOf, getActive, getActor, itemPlayable } from '../engine/index.js'
import MBoard from './MBoard.jsx'
import MHand from './MHand.jsx'
import MActionSheet from './MActionSheet.jsx'
import { Panels, MConfirm } from './MPanels.jsx'
import CardSheet from './ui/CardSheet.jsx'
import { HoldProvider } from './ui/hold.jsx'
import { MToast, MBtn } from './ui/Sheet.jsx'
import { TipCtx } from './MFighter.jsx'
import { Confetti } from '../components/Effects.jsx'
import { FLOORS } from '../data/rogue.js'
import { LEVELS } from '../data/survival.js'
import { Z } from '../ui/layers.js'
import { createPortal } from 'react-dom'
import { useServer } from '../net/useServer.js'
import { Coin } from './MProfile.jsx'
import TutorialGate from '../tutorial/Tutorial.jsx'
import { usePresence } from '../net/usePresence.js'
import PresenceBanner from '../ui/PresenceBanner.jsx'
import CoinToss from '../ui/CoinToss.jsx'
import MatchupAnnouncer from '../ui/MatchupAnnouncer.jsx'
import TurnTimer from '../ui/TurnTimer.jsx'
import { useHitFlash } from '../ui/efficacyFlash.jsx'
import { useTurnTimer } from '../hooks/useTurnTimer.js'
import { TURN } from '../engine/turn.js'
import { COIN } from '../ui/coin.js'
import { useBattleAudio, sfx, audio } from '../audio/index.js'

const END_WHY = { idle: ['Tu rival estaba inactivo', 'Perdiste por inactividad'], forfeit: ['Tu rival se ha rendido', 'Te has rendido'] }

const NO_PAY = { too_short: 'Partida demasiado corta: sin monedas.', too_fast: 'Combate demasiado corto: sin monedas.', disputed: 'Resultado no confirmado por ambos jugadores: sin monedas.', already_cleared: 'Nivel ya superado antes: sin monedas.', already_claimed: 'Piso ya cobrado en esta run.', ai_lost: 'Contra la IA solo se cobra al ganar.' }
/** Recompensa de monedas bajo el título de fin de partida (llega del servidor unos instantes después). */
function RewardLine({ pay, pending }) {
  if (!pay) return pending ? <p className="text-neutral-400 text-sm mt-2" role="status">Calculando recompensa…</p> : null
  return pay.coins > 0
    ? <motion.p initial={{ opacity: 0, y: 10, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} role="status" className="mt-3"><Coin n={`+${pay.coins}`} className="px-5 py-2 rounded-xl bg-amber-300/20 border border-amber-300/50 text-amber-200 text-3xl" /></motion.p>
    : pay.reason ? <p className="text-neutral-400 text-sm mt-2" role="status">{NO_PAY[pay.reason] || ''}</p> : null
}

/**
 * Combate móvil. Misma lógica que App.jsx (Game) sobre el MISMO motor (useGameEngine), con interacción táctil:
 *   toca TU carta → menú de acciones · toca cualquier carta → inspector grande (lo que en PC es el hover) · toca una carta de la mano → inspector con botón «Jugar».
 * En modo selección (Objeto / Cambiar / reemplazo forzado) tocar la carta elegible la juega directamente (los objetos NUNCA piden confirmación).
 */
const HH = 'clamp(116px, 17dvh, 152px)' // alto de la franja de la mano (se repite en los avisos en portal, que quedan fuera de .m-screen)
export default function MGame({ session, onExit, onRematch, onNext, onWin, onResult }) {
  const game = useGameEngine({ mode: session.mode, net: session.net, decks: session.decks, aiLevel: session.aiLevel, rivalName: session.rivalName, coin: session.coin ?? COIN.ENABLED, resume: !!session.resume })
  useBattleAudio(game)
  const sv = session.survival, rg = session.rogue
  // ── Economía (v17): el servidor mide el combate contra la IA y paga una vez por sesión; online cada cliente informa de SU resultado y el servidor lo cruza con el del rival ──
  const { client, matchResult } = useServer()
  const sidRef = useRef(null), [reward, setReward] = useState(null)
  const pve = session.mode === 'ai' && session.fight
  const tourBot = !!session.tournament && session.mode === 'ai'
  const { state, myTurn, mustSwap, busy, cantAct, pickMode, menuOpen, toggleFlag, synced, canItemNow, canSwapNow, swapBlocked, free, canIssue, queued, queueLocked } = game
  const [tutorialOn, setTutorialOn] = useState(false) // el tutorial de la partida está por salir o abierto (el aviso de eficacia espera)
  const [peerLeft, setPeerLeft] = useState(false), [panel, setPanel] = useState(null), [confirm, setConfirm] = useState(null), [inspect, setInspect] = useState(null), [toast, setToast] = useState(null), [tip, setTip] = useState(null)
  useEffect(() => { session.net?.setHandlers({ onClose: () => setPeerLeft(true) }) }, [session.net])
  const onlineMode = session.mode !== 'ai'
  const waitingOnRival = !game.synced || !!game.toss || (!!state && !state.winner && getActor(state) === 'p2')
  const linkRef = useRef(false)
  const turnClock = useTurnTimer(game, { enabled: session.clock ?? TURN.ENABLED, paused: tutorialOn || peerLeft, linkRef, online: onlineMode })
  const presence = usePresence(session.net, { enabled: onlineMode, role: session.mode, waiting: waitingOnRival && !turnClock.afk }) // tras agotar el tiempo, «esperar» no cuenta hasta que vuelva a tocar
  linkRef.current = !!(presence.linkDown || presence.peerAway)
  useSpectatorFeed(client, session, state)
  useHitFlash(state)
  useEffect(() => { if (onlineMode && !state?.winner && matchResult && matchResult.won != null) { audio.stopMusic(); sfx(matchResult.won ? 'win' : 'lose') } }, [matchResult]) // eslint-disable-line  el servidor resolvió la partida (inactividad / retirada)
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2200); return () => clearTimeout(t) }, [toast])
  useEffect(() => { if (!tip) return; const t = setTimeout(() => setTip(null), 4200); return () => clearTimeout(t) }, [tip])
  useEffect(() => { if (!pve) return; let live = true; client.fightStart(session.fight).then((sid) => { if (live) sidRef.current = sid }); return () => { live = false } }, []) // eslint-disable-line
  useEffect(() => {
    if (!state?.winner) return
    if (pve) client.fightEnd(sidRef.current, state.winner === 'p1').then((r) => setReward(r || { coins: 0, reason: null }))
    else if (session.mode !== 'ai') session.net?.finish(state.winner === 'p1')
    if (tourBot) client.tourReport(session.tournament.tid, state.winner === 'p1').then((r) => setReward({ coins: r?.coins || 0 })) // torneo contra un bot: informo de mi resultado
  }, [state?.winner]) // eslint-disable-line
  useEffect(() => { if (sv && state?.winner === 'p1') onWin?.(sv.level) }, [state?.winner]) // eslint-disable-line
  useEffect(() => { if (rg && state?.winner) onResult?.(state.winner === 'p1') }, [state?.winner]) // eslint-disable-line
  const say = (text) => setToast({ key: Date.now(), text })
  useEffect(() => { if (game.queueNote) setToast(game.queueNote) }, [game.queueNote?.key]) // eslint-disable-line  avisos de la cola de acción

  const p1 = state?.players.p1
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
  const needsGuardPick = (c) => c.kind === 'item' && c.effect === 'sin_su_novio' && handOf(p1).length > 1 // única excepción a «objeto sin confirmar»: hay que elegir quién protege
  const smartPlay = (c) => { const why = playReason(c); if (why) return say(why); needsGuardPick(c) ? setConfirm(c) : play(c) }
  const yes = useCallback((guardUid) => { const c = confirm; setConfirm(null); if (c && !playReason(c)) play(c, guardUid) }, [confirm, playReason]) // eslint-disable-line

  // Mano: modo selección → juega directo; fuera de él → inspector con botón de jugar
  const onHandTap = (c) => {
    if (pickMode) { const ok = pickMode === 'item' ? c.kind === 'item' : c.kind === 'creature'; return ok ? smartPlay(c) : say(pickMode === 'item' ? 'Elige un objeto.' : 'Elige un personaje.') }
    sfx('card_pick'); setInspect({ card: c, hand: true })
  }
  const onTapMine = () => { if (menuOpen) return game.closeMenu(); if (canIssue) return game.openMenu(); say(state.winner ? 'La partida ha terminado.' : mustSwap ? 'Elige una carta de tu mano.' : busy ? 'Espera a que termine la animación.' : 'No es tu turno.') }
  const inspectAction = (c) => {
    const why = playReason(c), item = c.kind === 'item'
    return { label: item ? `Usar ${c.name}` : `Cambiar a ${c.name}`, kind: item ? 'amber' : 'primary', disabled: !!why, reason: why, note: item ? undefined : 'La carta actual se descarta y gastas tu acción.',
      onClick: () => { setInspect(null); if (mustSwap || item) smartPlay(c); else setConfirm(c) } }
  }

  const handCards = useMemo(() => (p1 ? [...handOf(p1), ...p1.items] : []), [p1?.team, p1?.items, p1?.activeUid]) // eslint-disable-line
  if (!synced) return <div className="m-screen place-items-center justify-center text-neutral-300 font-display text-lg text-center px-6">Sincronizando partida…</div>

  const reviving = mustSwap && !!getActive(p1)?.reviving
  const badge = state.winner ? 'Fin' : mustSwap ? 'Elige carta' : myTurn ? 'Tu turno' : 'Turno rival'
  const hint = state.winner ? '' : reviving ? '✨ Tu carta renace y vuelve a tu mano: elige quién sale.' : mustSwap ? 'Tu carta cayó: elige otra.' : pickMode === 'item' ? 'Elige el objeto a usar.' : pickMode === 'swap' ? 'Elige el personaje que sale.'
    : queued ? `⏳ En cola: ${queued.label}${queueLocked ? ' (fijada)' : ''}` : !myTurn ? (canIssue ? 'Toca tu carta para preseleccionar.' : busy ? '' : 'Esperando al rival…') : state.itemsOnly ? 'Solo objetos (o pasar).' : cantAct ? 'No puede actuar: usa objeto, cambia o pasa.' : ''
  const extra = myTurn && state.actionsLeft > 1 ? `Acciones restantes: ${state.actionsLeft}` : myTurn && p1.noItems > 0 ? 'Sin objetos este turno' : ''
  const online = onlineMode, lastLevel = sv && sv.level >= LEVELS.length - 1
  const flag = (k, label, desc) => (
    <label className="flex items-start gap-3 leading-snug cursor-pointer"><input type="checkbox" className="mt-0.5 w-6 h-6 accent-cyan-300 shrink-0" checked={state.flags.p1[k]} onChange={() => toggleFlag(k)} /><span><b className="block text-[15px]">{label}</b><span className="text-[12px] text-neutral-400">{desc}</span></span></label>)
  const title = !state.winner ? '' : rg ? (state.winner === 'p1' ? (rg.floor >= FLOORS ? '¡Run completada!' : '¡Piso superado!') : 'Fin de la run') : sv ? (state.winner === 'p1' ? (lastLevel ? '¡Survival completado!' : '¡Nivel superado!') : 'Derrota') : (state.winner === 'p1' ? '¡Ganaste!' : 'Perdiste')
  const ended = online && !state.winner && matchResult && matchResult.won != null // el servidor resolvió la partida (rival inactivo o retirado)
  const big = 'min-h-[54px] px-7 rounded-xl font-display font-bold text-xl'

  return (
    <HoldProvider><TipCtx.Provider value={setTip}>
      {/* --hh: franja de la mano · --hw: carta de la mano · --cw: carta del campo, calculada con el alto libre (cabecera 56) para que las dos filas SIEMPRE quepan · --gw: protector */}
      <div className="m-screen" data-menu={menuOpen ? 'open' : 'closed'}
        style={{ '--hh': HH, '--hw': 'calc((var(--hh) - 20px) / 1.398)', '--gw': 'calc(var(--cw) * 0.72)',
          '--cw': 'max(84px, min(42vw, calc(((100dvh - 56px - var(--hh) - env(safe-area-inset-top) - env(safe-area-inset-bottom)) / 2 - 68px) / 1.398)))' }}>
        <header className="h-14 shrink-0 px-2.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2" style={{ zIndex: Z.hud }}>
          <button type="button" data-hit="menu-btn" onClick={() => setPanel('menu')} className="m-press h-11 px-3.5 rounded-xl bg-white/10 border border-white/15 font-display font-bold text-[14px] flex items-center gap-1.5"><span className="text-lg leading-none" aria-hidden>☰</span>Menú</button>
          <div className="min-w-0 flex flex-col items-center">
            <AnimatePresence mode="wait">
              {pickMode && !mustSwap
                ? <motion.button key="cancel" type="button" data-hit="cancel-pick" onClick={game.cancelPick} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="m-press font-display h-8 px-4 rounded-full text-[14px] font-bold whitespace-nowrap border-2 border-neon text-neon bg-black">✕ Cancelar</motion.button>
                : <motion.span key={badge} data-tut="game-turn" initial={{ opacity: 0, y: -6, scale: 0.85 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6 }} className={`font-display px-4 py-0.5 rounded-full text-[15px] font-bold whitespace-nowrap ${myTurn ? 'bg-neon text-black' : 'bg-white/10 text-neutral-200'}`}>{badge}</motion.span>}
            </AnimatePresence>
            <p data-tut="game-hint" className={`text-[11px] leading-tight text-center mt-0.5 line-clamp-2 ${pickMode ? 'text-neon font-semibold' : 'text-neutral-300'}`}>{hint}{extra && <b className="text-neon"> {hint && '· '}{extra}</b>}</p>
          </div>
          {!state.winner ? <button type="button" data-hit="menu-surrender" onClick={() => setPanel('leave')} className="m-press h-11 px-3 rounded-xl bg-red-600/30 border border-red-400/70 text-red-100 font-display font-bold text-[13px] flex items-center gap-1.5"><span aria-hidden>🏳</span>Rendirse</button> : <span />}
        </header>

        <MBoard game={game} onInspect={(c) => setInspect({ card: c })} onTapMine={onTapMine} onPanel={setPanel} hint={myTurn && free && !busy && !menuOpen && !pickMode} />
        <MHand cards={handCards} pickMode={pickMode} urgent={mustSwap} onTap={onHandTap} />

        {menuOpen && <MActionSheet game={game} />}
        <Panels panel={panel} setPanel={setPanel} game={game} flag={flag} sessionCode={session.code} onLeave={sv ? onExit : rg ? () => { onResult?.(false); onExit() } : onExit} leaveWhat={rg ? 'run' : 'nivel'} notes={session.notes} onInspect={(c) => setInspect({ card: c })} />
        <CardSheet card={inspect?.card} onClose={() => setInspect(null)} action={inspect?.hand ? inspectAction(inspect.card) : undefined} />
        <TutorialGate id="game" when={!state.winner && !game.toss} onActiveChange={setTutorialOn} />
        <TurnTimer clock={turnClock} rival={game.rivalClock} turnSeq={state.turnSeq ?? 0} />
        <MatchupAnnouncer me={game.myActive} foe={game.foeActive} hold={!game.synced || !!game.toss || tutorialOn || !!state.winner} />
        {game.toss && <CoinToss first={game.toss.first} rivalName={game.rivalLabel.replace(/^Rival · /, '')} onDone={game.endToss} />}
        {online && <PresenceBanner presence={presence} rivalName={session.rivalName || 'Tu rival'} />}
        <MConfirm card={confirm} active={getActive(p1)} hand={handOf(p1)} onYes={yes} onNo={() => setConfirm(null)} />
        <MToast toast={toast} bottom={`calc(${HH} + 56px)`} />
        {createPortal(<AnimatePresence>{tip && <motion.div key={tip.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onClick={() => setTip(null)} role="status" className="fixed left-3 right-3 rounded-2xl bg-[#0b0c18] border border-white/25 p-3 text-[13px] leading-snug" style={{ zIndex: Z.toast, bottom: `calc(${HH} + 56px + env(safe-area-inset-bottom))` }}><b className="block text-sm">{tip.icon} {tip.title}</b><span className="text-neutral-200">{tip.desc}</span></motion.div>}</AnimatePresence>, document.body)}

        <AnimatePresence>
          {(state.winner || peerLeft || ended) && (
            <motion.div className="fixed inset-0 bg-black/85 grid place-items-center px-5" style={{ zIndex: Z.winner }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              {(state.winner === 'p1' || (ended && matchResult.won)) && <Confetti />}
              <motion.div className="text-center relative z-10 w-full" initial={{ scale: 0.5, rotate: -6 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', delay: state.winner ? 1.2 : 0 }}>
                <h2 className="font-display text-[40px] leading-[1.05] font-bold mb-3 break-words">{ended ? (matchResult.won ? '¡Ganaste!' : 'Perdiste') : !state.winner ? 'Rival desconectado' : title}</h2>
                {ended && END_WHY[matchResult.reason] && <p className="text-neutral-300 mb-3">{END_WHY[matchResult.reason][matchResult.won ? 0 : 1]}</p>}
                {!state.winner && !ended && <p className="text-neutral-300 mb-4">Tu rival ha salido de la partida.</p>}
                {rg && <p className="text-neutral-300 mb-2">Piso {rg.floor} · {rg.name}</p>}
                {sv && <p className="text-neutral-300 mb-2">Nivel {sv.level + 1} · {LEVELS[sv.level].name}</p>}
                <RewardLine pay={pve || tourBot ? reward : matchResult} pending={!!state.winner && (!!pve || tourBot || online)} />
                <div className="flex flex-col gap-3 mt-5 max-w-[320px] mx-auto">
                  {sv && state.winner === 'p1' && !lastLevel && <MBtn className={big} onClick={onNext}>Siguiente nivel</MBtn>}
                  {sv && state.winner === 'p2' && <MBtn className={big} onClick={onRematch}>Reintentar</MBtn>}
                  {!sv && !rg && !online && !session.tournament && <MBtn className={big} onClick={onRematch}>Jugar de nuevo</MBtn>}
                  {rg ? <MBtn className={big} onClick={onExit}>{state.winner === 'p1' && rg.floor < FLOORS ? 'Continuar' : 'Ver resultado'}</MBtn>
                    : <MBtn kind={online || session.tournament || (sv && (lastLevel || !state.winner)) ? 'primary' : 'ghost'} className={big} onClick={onExit}>{sv ? 'Volver al mapa' : session.tournament ? 'Volver al torneo' : 'Menú principal'}</MBtn>}
                </div>
              </motion.div>
            </motion.div>)}
        </AnimatePresence>
      </div>
    </TipCtx.Provider></HoldProvider>)
}
