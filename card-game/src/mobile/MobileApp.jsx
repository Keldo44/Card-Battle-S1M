import { levelsFor } from '../data/seasons.js'
import SeasonLayer from '../season/SeasonLayer.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import './mobile.css'
import { CHARACTERS, ITEMS } from '../data/cards.js'
import { preloadCatalog } from '../ui/preload.js'
import * as R from '../rogue/run.js'
import { PERKS, FLOORS } from '../data/rogue.js'
import { LEVELS, levelSpec, loadProgress } from '../data/survival.js'
import { loadDeck, activeCounts } from '../data/deck.js'
import MGame from './MGame.jsx'
import MMenu from './MMenu.jsx'
import MMap from './MMap.jsx'
import MRogue from './MRogue.jsx'
import Casino from '../casino/Casino.jsx'
import { MOBILE_TABLES } from './casino/index.js'
import { MShop } from './MProfile.jsx'
import Tournament from '../tournament/Tournament.jsx'
import MAuthScreen, { MConnecting, MClaimScreen } from './MAuth.jsx'
import { ServerContext, useServer } from '../net/useServer.js'
import { sharedClient } from '../net/server.js'
import { attachRoom } from '../net/connection.js'
import { useAudioSync } from '../audio/index.js'

/**
 * Raíz de la versión MÓVIL (0.15m). Gemela de App.jsx: misma gestión de sesión / campaña / run, pero pintando pantallas de src/mobile/*.
 * No importa nada de App.jsx ni de los componentes de PC (solo motor, datos y efectos visuales sueltos), así que ninguna de las dos versiones puede romper la otra.
 */
function MobileInner() {
  const { client, profile } = useServer()
  const album = profile?.album, saved = profile?.state // mazo y progreso guardados POR CUENTA en la base de datos (el mazo se recorta al álbum)
  const [session, setSession] = useState(null)
  const [view, setView] = useState('menu')       // 'menu' | 'map' | 'rogue'
  const [menuAt, setMenuAt] = useState('choose') // submenú que se reabre al volver
  const [round, setRound] = useState(0)
  const progress = loadProgress(saved)
  const [run, setRun] = useState(() => R.loadRun(saved?.rogue_save))
  const runRef = useRef(run); runRef.current = run

  useAudioSync() // ajustes de sonido de la cuenta → motor de audio
  const { resumeMatch } = useServer()
  useEffect(() => { // recarga de la página en plena partida online: el servidor te devuelve a ella y el rival (o la copia del servidor) te pasa el estado
    if (!resumeMatch || session) return
    const m = client.consumeResume(); if (!m) return
    setSession({ mode: m.role, net: attachRoom(client, {}, { live: true, snap: m.snap }), code: m.code, decks: m.role === 'host' ? { p1: m.decks.host, p2: m.decks.guest } : {}, rivalName: m.rival?.name, resume: true, ...(m.tour ? { tournament: { tid: m.tour.tid } } : {}) })
    setRound((r) => r + 1)
  }, [resumeMatch]) // eslint-disable-line
  useEffect(() => { preloadCatalog([...CHARACTERS, ...ITEMS], album) }, [!!album]) // eslint-disable-line — misma precarga que en PC (antes el móvil no precargaba nada); concurrencia y memoria se ajustan solas

  useEffect(() => { // pantalla completa «de app»: sin zoom, con muescas, vertical
    document.documentElement.classList.add('m-root')
    let meta = document.querySelector('meta[name=viewport]')
    if (!meta) { meta = document.createElement('meta'); meta.name = 'viewport'; document.head.appendChild(meta) }
    const old = meta.content
    meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover'
    return () => { document.documentElement.classList.remove('m-root'); meta.content = old }
  }, [])

  if (CHARACTERS.length < 3) return <div className="m-screen place-items-center justify-center text-center p-6"><div><h1 className="text-xl font-bold mb-2">Faltan las cartas</h1><p className="text-neutral-300">Copia tus PNG en <code>src/card_imgs/</code> y recarga.</p></div></div>

  const startLevel = (i) => { const l = levelsFor(profile?.season)[i]; setSession({ mode: 'ai', net: null, decks: { p1: activeCounts(loadDeck(saved?.deck, album), album), p2: levelSpec(l) }, survival: { level: i }, aiLevel: l.ai, rivalName: `Nivel ${i + 1}`, fight: { kind: 'campaign', level: i } }); setRound((r) => r + 1) }
  const onWin = (i) => { const n = Math.max(progress, i + 1); if (n !== progress) client.saveState('survival_progress', n).catch(() => {}) }
  const exit = () => { session.net?.close(); setMenuAt(session.mode === 'ai' ? 'single' : 'online'); setView(session.survival ? 'map' : session.rogue ? 'rogue' : session.tournament ? 'tournament' : 'menu'); setSession(null) }
  const change = (r) => { setRun(r); client.saveState('rogue_save', r ?? null).catch(() => {}); if (r && (r.phase === 'won' || r.phase === 'lost') && r.floor > R.loadBest(saved)) client.saveState('rogue_best', r.floor).catch(() => {}) }
  const startRogueBattle = (enc) => {
    const cur = runRef.current, note = (k, mine) => ({ mine, icon: PERKS[k].icon, name: PERKS[k].name, desc: PERKS[k].desc })
    change(R.startBattle(cur))
    setSession({ mode: 'ai', net: null, decks: { p1: R.playerSpec(cur), p2: enc.spec }, rogue: { floor: enc.floor, name: enc.name }, aiLevel: enc.ai, fight: { kind: 'rogue', floor: enc.floor, run: cur.seed },
      rivalName: `Piso ${enc.floor} · ${enc.name}${enc.mod ? ' ' + PERKS[enc.mod].icon : ''}`, notes: [...cur.perks.map((k) => note(k, true)), ...(enc.mod ? [note(enc.mod, false)] : [])] })
    setRound((r) => r + 1)
  }
  const onRogueResult = (won) => { const cur = runRef.current; if (cur) change(won ? R.winBattle(cur) : R.loseRun(cur)) }

  let screen
  if (session) screen = <MGame key={round} session={session} onRematch={() => (session.survival ? startLevel(session.survival.level) : setRound((r) => r + 1))} onNext={() => startLevel(session.survival.level + 1)} onWin={onWin} onResult={onRogueResult} onExit={exit} />
  else if (view === 'map') screen = <MMap levels={levelsFor(profile?.season)} progress={progress} onPlay={startLevel} onBack={() => setView('menu')} onReset={() => client.saveState('survival_progress', null).catch(() => {})} deckLabel={activeCounts(loadDeck(saved?.deck, album)) ? 'personalizado' : 'aleatorio de tu álbum'} />
  else if (view === 'casino') screen = <Casino onExit={() => setView('menu')} views={MOBILE_TABLES} renderShop={(open, onClose) => <MShop open={open} onClose={onClose} />} />
  else if (view === 'tournament') screen = <Tournament onExit={() => { setMenuAt('online'); setView('menu') }} onStart={(sess) => { setSession(sess); setRound((r) => r + 1) }} />
  else if (view === 'rogue') screen = <MRogue run={run} best={R.loadBest(saved)} onChange={change} onBattle={startRogueBattle} onNew={() => change(R.newRun())} onAbandon={() => change(R.loseRun(run))} onExit={() => setView('menu')} />
  else {
    const live = run && !['won', 'lost'].includes(run.phase)
    screen = <><SeasonLayer id={profile?.season} /><MMenu onCasino={() => setView('casino')} onTournament={() => setView('tournament')} startAt={menuAt} onSubmenu={setMenuAt} onStart={(sess) => { setSession(sess); setRound((r) => r + 1) }} onSurvival={() => { setMenuAt('single'); setView('map') }} onRogue={() => { setMenuAt('single'); setView('rogue') }} rogueInfo={live ? `Continuar tu run · piso ${Math.min(run.floor + 1, FLOORS)}/${FLOORS}` : undefined} /></>
  }
  return <>{screen}<div className="m-rotate" role="alert"><div className="m-phone text-6xl" aria-hidden>📱</div><p className="font-display text-xl font-bold">Gira el móvil</p><p className="text-neutral-300 text-sm max-w-[260px]">Card Battle se juega en vertical. Tu partida sigue donde estaba.</p></div></>
}

/** Puerta de acceso: sin cuenta no se ve el juego. Una cuenta antigua (sin contraseña) debe elegir usuario y contraseña antes de seguir. */
function MAuthGate({ children }) {
  const { auth, status, profile } = useServer()
  if (auth === 'in') return profile?.legacy ? <MClaimScreen name={profile.name} /> : children
  if (auth === 'unknown') return <MConnecting offline={status === 'offline'} />
  return <MAuthScreen />
}

/** Raíz móvil. `client`: ServerClient (por defecto el compartido de la app; las pruebas inyectan el suyo). */
export default function MobileApp({ client = null }) {
  const c = useMemo(() => client || sharedClient(), [client])
  useEffect(() => { c.start() }, [c])
  return <ServerContext.Provider value={c}><MAuthGate><MobileInner /></MAuthGate></ServerContext.Provider>
}
