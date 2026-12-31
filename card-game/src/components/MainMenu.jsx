import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { connect, normalizeCode, CODE_RE } from '../net/connection.js'
import DeckBuilder from './DeckBuilder.jsx'
import ProfileBar from './ProfileBar.jsx'
import TutorialGate from '../tutorial/Tutorial.jsx'
import { CASINO_ICON } from '../data/casino.js'
import { useServer } from '../net/useServer.js'
import { loadDeck, deckToSave, activeCounts, deckTotals, MIN_CHARS } from '../data/deck.js'
import { AI_TIERS } from '../data/survival.js'
import { AI_REWARD } from '../data/shop.js'

const ERRORS = { full: 'Esa sala ya tiene dos jugadores. Prueba con otro código.', bad_code: 'El código debe tener 4 caracteres (letras o números).', network: 'No se pudo conectar con el servidor. ¿Está en marcha (npm run dev)?',
  self: 'Ya estás en esa sala con tu propia cuenta (¿otra pestaña?).', auth: 'Tu sesión ha caducado. Vuelve a entrar.', bad_deck: 'Tu mazo no es válido.', few_cards: `Necesitas al menos ${MIN_CHARS} personajes distintos en tu álbum.` }

const Big = ({ icon, title, sub, onClick, delay = 0, badge, disabled, tut }) => (
  <motion.button type="button" onClick={disabled ? undefined : onClick} aria-disabled={disabled || undefined} initial={{ opacity: 0, y: 24 }} animate={{ opacity: disabled ? 0.55 : 1, y: 0 }} transition={{ delay, type: 'spring', stiffness: 200, damping: 20 }}
    whileHover={disabled ? {} : { scale: 1.04, y: -3 }} whileTap={disabled ? {} : { scale: 0.97 }} data-hit="menu-option" data-tut={tut}
    className={`group relative w-[460px] text-left rounded-2xl border border-white/15 bg-white/[.05] px-7 py-4 flex items-center gap-5 transition-colors ${disabled ? 'cursor-not-allowed' : 'hover:bg-white/10 hover:border-neon/70 hover:shadow-[0_0_34px_#7ff5ff44]'}`}>
    <span className="text-4xl" aria-hidden>{icon}</span>
    <span className="min-w-0"><span className="block font-display text-2xl font-bold leading-tight">{title}</span><span className="block text-sm text-neutral-400 mt-1 leading-snug">{sub}</span></span>
    {badge && <span className="absolute top-2.5 right-3 px-2.5 py-0.5 rounded-full bg-amber-300/90 text-black text-[11px] font-display font-bold tracking-wide">{badge}</span>}
  </motion.button>)

/** Botón «‹ Volver» de los submenús. */
const Back = ({ onClick }) => <button type="button" onClick={onClick} data-hit="menu-back" className="self-start mb-1 px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-semibold">← Volver</button>

/** Combate rápido contra la IA: botón grande + selector de dificultad (los 5 grados de engine/ai.js). */
function AiCard({ level, setLevel, onStart, delay }) {
  return (
    <div className="flex flex-col gap-2">
      <Big delay={delay} icon="🤖" title="Combate contra la IA" sub="Un duelo suelto, con tu mazo (o uno aleatorio) y la dificultad que elijas." onClick={onStart} />
      <div role="radiogroup" aria-label="Dificultad de la IA" className="w-[460px] flex items-center gap-1.5 px-1">
        <span className="text-xs text-neutral-400 mr-1.5 tracking-wide">IA</span>
        {AI_TIERS.map((t, i) => (
          <button key={t} type="button" role="radio" aria-checked={level === i} onClick={() => setLevel(i)} data-hit="ai-tier"
            className={`flex-1 py-1.5 rounded-lg text-xs font-display font-bold border transition-colors ${level === i ? 'bg-neon text-black border-neon' : 'bg-white/[.05] border-white/15 text-neutral-300 hover:bg-white/10'}`}>{t}</button>))}
      </div>
      <p className="w-[460px] px-1 text-xs text-neutral-300" data-testid="ai-reward">Victoria contra IA {AI_TIERS[level]}: <b className="text-amber-200 tabular-nums">+{AI_REWARD[level]} 🪙</b> <span className="text-neutral-500">(cantidad fija; perder no paga)</span></p>
    </div>)
}

/**
 * Pantalla de inicio, en dos niveles:
 *   · Modo individual → Campaña · Rogue · Combate contra la IA (con dificultad)
 *   · Online → Partida por código (4 caracteres: quien lo escribe primero crea la sala, el segundo entra) · Partida rápida (emparejamiento automático
 *     con otro jugador que esté esperando) · Torneo (aún no implementado)
 * Al haber dos jugadores → onStart({ mode:'host'|'guest', net }); contra la IA → onStart({ mode:'ai', … }). `startAt` = submenú con el que se abre ('choose' | 'single' | 'online').
 */
export default function MainMenu({ onStart, onSurvival, onRogue, onCasino, onTournament, rogueInfo, startAt = 'choose', onSubmenu }) {
  const { client, profile } = useServer()
  const album = profile?.album
  const [step, setStepRaw] = useState(startAt)   // choose | single | online | code | waiting | searching
  const setStep = (v) => { setStepRaw(v); if (['choose', 'single', 'online'].includes(v)) onSubmenu?.(v) }
  const [aiLevel, setAiLevel] = useState(2)
  const [code, setCode] = useState('')
  const [err, setErr] = useState(null)
  const net = useRef(null), handedOff = useRef(false)
  const [deck, setDeck] = useState(() => loadDeck(profile?.state?.deck, album)) // { counts, enabled } guardado en la base de datos para ESTA cuenta (recortado a tu álbum)
  const [building, setBuilding] = useState(false) // constructor de mazo abierto
  const mine = activeCounts(deck)                 // mazo que se jugará (null = aleatorio de tu álbum: lo sortea quien reparte, con tus cartas)
  const mineRef = useRef(mine); mineRef.current = mine
  useEffect(() => () => { if (net.current && !handedOff.current) net.current.close() }, [])
  const update = (d) => { setDeck(d); client.saveState('deck', deckToSave(d)).catch(() => {}) }

  /** Conecta al relé: con código (sala) o en modo partida rápida (el servidor decide el código y quién es anfitrión). */
  const join = (quick = false) => {
    if (!quick && !CODE_RE.test(code)) return setErr(ERRORS.bad_code)
    setErr(null); setStep(quick ? 'searching' : 'waiting')
    let role = null, room = code
    net.current = connect(client, code, {
      onRole: (r, c) => { role = r; if (c) room = c },
      // El SERVIDOR ya validó ambos mazos contra sus álbumes y nos manda los dos: no hay intercambio de mazos entre clientes.
      onReady: (info) => {
        const link = net.current; handedOff.current = true
        const rivalName = info?.rival?.name
        if (role === 'host') onStart({ mode: 'host', net: link, code: room, decks: { p1: info.decks.host, p2: info.decks.guest }, rivalName })
        else onStart({ mode: 'guest', net: link, code: room, decks: {}, rivalName })
      },
      onError: (e, msg) => { setErr((e === 'bad_deck' && msg) || ERRORS[e] || ERRORS.network); setStep(quick ? 'online' : 'code'); net.current?.close(); net.current = null },
      onClose: () => { setErr('Se perdió la conexión con el servidor.'); setStep(quick ? 'online' : 'code'); net.current = null },
    }, { quick, deck: mineRef.current })
  }
  const cancel = (back = 'code') => { net.current?.close(); net.current = null; setStep(back) }

  return (
    <div className="h-screen grid place-items-center overflow-hidden relative">
      <ProfileBar />
      <TutorialGate id="menu" when={step === 'choose' && !building} />
      {building && <TutorialGate id="deckbuilder" />}
      {/* Casino: solo una ruleta (sin texto; el nombre solo se ve dentro) */}
      {step === 'choose' && onCasino && <button type="button" onClick={onCasino} data-hit="casino-open" data-tut="casino" aria-label="Ruleta" className="absolute bottom-6 right-7 z-hud w-16 h-16 rounded-full grid place-items-center text-4xl bg-gradient-to-br from-amber-300/25 to-purple-700/30 border-2 border-amber-300/60 hover:scale-110 hover:shadow-[0_0_30px_#fbbf24aa] transition-all">{CASINO_ICON}</button>}
      <div className="floor opacity-40" style={{ inset: '35% 0 -20% 0' }} aria-hidden />
      <div className="relative z-10 flex flex-col items-center">
        <motion.h1 initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="font-display text-6xl font-bold tracking-[.22em] mb-12">CARD <span className="text-neon">BATTLE</span></motion.h1>
        <AnimatePresence mode="wait">
          {step === 'choose' && (
            <motion.div key="choose" exit={{ opacity: 0, y: -16 }} className="flex flex-col gap-3">
              <Big delay={0.1} icon="🎮" title="Modo individual" sub="Campaña, Rogue o un combate suelto contra la IA." tut="menu-play" onClick={() => setStep('single')} />
              <Big delay={0.2} icon="🌐" title="Online" sub="Contra otra persona: por código, partida rápida o torneo." onClick={() => setStep('online')} />
              <DeckButton deck={deck} onBuild={() => setBuilding(true)} onToggle={() => update({ ...deck, enabled: !deck.enabled })} />
            </motion.div>)}
          {step === 'single' && (
            <motion.div key="single" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="flex flex-col gap-3">
              <Back onClick={() => setStep('choose')} />
              <Big delay={0.05} icon="⚔️" title="Campaña" sub="10 enemigos prefijados, nivel a nivel, con una IA cada vez más dura." onClick={onSurvival} />
              <Big delay={0.1} icon="🎲" title="Rogue" sub={rogueInfo || 'Una run: reclutas, mejoras y construyes tu mazo entre combates.'} onClick={onRogue} />
              <AiCard delay={0.15} level={aiLevel} setLevel={setAiLevel}
                onStart={() => onStart({ mode: 'ai', net: null, decks: { p1: activeCounts(deck, album) }, aiLevel, rivalName: `IA ${AI_TIERS[aiLevel]}`, fight: { kind: 'ai', tier: aiLevel } })} />
            </motion.div>)}
          {step === 'online' && (
            <motion.div key="online" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="flex flex-col gap-3">
              <Back onClick={() => { setStep('choose'); setErr(null) }} />
              <Big delay={0.05} icon="🔑" title="Partida por código" sub="Tú y un amigo escribís el mismo código de 4 caracteres." onClick={() => { setErr(null); setStep('code') }} />
              <Big delay={0.1} icon="⚡" title="Partida rápida" sub="Te emparejamos con el primer jugador que esté esperando rival." onClick={() => join(true)} />
              <Big delay={0.15} icon="🏆" title="Torneo" sub="Cuadros eliminatorios: casual, oficiales o privados con código." onClick={onTournament} />
              {err && <p role="alert" className="text-sm text-red-300 leading-snug text-center">{err}</p>}
            </motion.div>)}
          {step === 'searching' && (
            <motion.div key="searching" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="w-[460px] rounded-2xl border border-white/15 bg-black/50 p-7 text-center">
              <motion.div className="mx-auto w-10 h-10 rounded-full border-4 border-white/15 border-t-neon" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} />
              <h2 className="font-display text-2xl font-bold mt-4">Buscando rival…</h2>
              <p className="text-sm text-neutral-400 mt-1.5 leading-snug">En cuanto otro jugador pulse «Partida rápida», la partida empieza sola.</p>
              <button type="button" onClick={() => cancel('online')} className="mt-5 px-5 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">Cancelar</button>
            </motion.div>)}
          {step === 'code' && (
            <motion.form key="code" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onSubmit={(e) => { e.preventDefault(); join(false) }}
              className="w-[460px] rounded-2xl border border-white/15 bg-black/50 p-7 text-center">
              <h2 className="font-display text-2xl font-bold">Código de sala</h2>
              <p className="text-sm text-neutral-400 mt-1.5 leading-snug">Escribid el mismo código de 4 caracteres: quien entre primero crea la sala y el segundo se une.</p>
              <input autoFocus value={code} onChange={(e) => { setCode(normalizeCode(e.target.value)); setErr(null) }} maxLength={4} spellCheck={false} autoComplete="off" aria-label="Código de 4 caracteres" placeholder="ABCD"
                className="mt-5 w-full text-center font-display text-5xl font-bold tracking-[.4em] pl-[.4em] py-3 rounded-xl bg-white/[.06] border border-white/20 focus:border-neon outline-none placeholder:text-white/20" />
              {err && <p role="alert" className="mt-3 text-sm text-red-300 leading-snug">{err}</p>}
              <div className="flex gap-3 mt-5">
                <button type="button" onClick={() => { setStep('online'); setErr(null) }} className="flex-1 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">Volver</button>
                <button type="submit" disabled={code.length < 4} className="flex-1 py-2.5 rounded-lg bg-neon text-black font-display font-bold text-lg disabled:opacity-40 disabled:cursor-not-allowed">Conectar</button>
              </div>
            </motion.form>)}
          {step === 'waiting' && (
            <motion.div key="waiting" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="w-[460px] rounded-2xl border border-white/15 bg-black/50 p-7 text-center">
              <motion.div className="mx-auto w-10 h-10 rounded-full border-4 border-white/15 border-t-neon" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} />
              <h2 className="font-display text-2xl font-bold mt-4">Esperando al rival…</h2>
              <p className="text-sm text-neutral-400 mt-1.5">Dile que escriba este código:</p>
              <div className="font-display text-5xl font-bold tracking-[.4em] pl-[.4em] text-neon mt-2">{code}</div>
              <button type="button" onClick={() => cancel('code')} className="mt-5 px-5 py-2 rounded-lg bg-white/10 hover:bg-white/20 font-semibold">Cancelar</button>
            </motion.div>)}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {building && <DeckBuilder key="builder" album={album} legendaries={profile?.legendaries} skins={profile?.state?.skins || {}} onSkin={(base, leg) => client.saveState('skins', { ...(profile?.state?.skins || {}), ...(leg ? { [base]: leg } : { [base]: undefined }) }).catch(() => {})} initial={deck.counts} onClose={() => setBuilding(false)}
          onSave={(counts) => { update(counts ? { counts, enabled: true } : { counts: null, enabled: false }); setBuilding(false) }} />}
      </AnimatePresence>
    </div>
  )
}

/** Botón secundario «Constructor de mazo» + estado del mazo que se usará (y un interruptor para volver al aleatorio). */
function DeckButton({ deck, onBuild, onToggle }) {
  const has = !!deck.counts, on = has && deck.enabled
  const t = has ? deckTotals(deck.counts) : null
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, type: 'spring', stiffness: 200, damping: 20 }} className="w-[460px] mt-1" data-tut="deck">
      <motion.button type="button" onClick={onBuild} whileHover={{ scale: 1.03, y: -2 }} whileTap={{ scale: 0.97 }} data-hit="deck-builder"
        className="w-full text-left rounded-xl border border-white/15 bg-white/[.04] hover:bg-white/10 hover:border-amber-300/70 px-6 py-3.5 flex items-center gap-4 transition-colors">
        <span className="text-3xl" aria-hidden>🃏</span>
        <span className="min-w-0"><span className="block font-display text-xl font-bold leading-tight">Constructor de mazo</span>
          <span className="block text-sm text-neutral-400 leading-snug">{has ? 'Edita tu colección de cartas elegidas.' : 'Elige tus cartas de la colección.'}</span></span>
      </motion.button>
      <p className="mt-2 px-1 flex items-center justify-between gap-3 text-sm text-neutral-300">
        <span>Mazo: <b className={on ? 'text-neon' : 'text-neutral-200'}>{on ? `personalizado · ${t.total} cartas` : 'aleatorio de tu álbum'}</b></span>
        {has && <button type="button" onClick={onToggle} className="underline underline-offset-2 text-neutral-400 hover:text-white">{on ? 'Usar aleatorio' : `Usar el mío (${t.total})`}</button>}
      </p>
    </motion.div>)
}
