import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { connect, normalizeCode, CODE_RE } from '../net/connection.js'
import MDeckBuilder from './MDeckBuilder.jsx'
import { MBtn } from './ui/Sheet.jsx'
import MProfile from './MProfile.jsx'
import TutorialGate from '../tutorial/Tutorial.jsx'
import { CASINO_ICON } from '../data/casino.js'
import { useServer } from '../net/useServer.js'
import { loadDeck, deckToSave, activeCounts, deckTotals, MIN_CHARS } from '../data/deck.js'
import { AI_TIERS } from '../data/survival.js'
import { AI_REWARD } from '../data/shop.js'
import { MOBILE_VERSION } from './device.js'

const ERRORS = { full: 'Esa sala ya tiene dos jugadores. Prueba con otro código.', bad_code: 'El código debe tener 4 caracteres (letras o números).', network: 'No se pudo conectar con el servidor. ¿Está en marcha?',
  self: 'Ya estás en esa sala con tu propia cuenta (¿otra pestaña?).', auth: 'Tu sesión ha caducado. Vuelve a entrar.', bad_deck: 'Tu mazo no es válido.', few_cards: `Necesitas al menos ${MIN_CHARS} personajes distintos en tu álbum.` }

/** Botón de menú a todo el ancho (≥ 72 px de alto): icono · título · explicación (se ajusta a varias líneas, nunca se corta). */
const Big = ({ icon, title, sub, onClick, delay = 0, badge, disabled, tut }) => (
  <motion.button type="button" data-tut={tut} onClick={disabled ? undefined : onClick} aria-disabled={disabled || undefined} initial={{ opacity: 0, y: 20 }} animate={{ opacity: disabled ? 0.55 : 1, y: 0 }} transition={{ delay, type: 'spring', stiffness: 220, damping: 22 }} whileTap={disabled ? {} : { scale: 0.97 }}
    className="relative w-full text-left rounded-2xl border border-white/15 bg-white/[.06] px-4 py-3.5 flex items-center gap-4 min-h-[76px]">
    <span className="text-[34px] w-10 text-center shrink-0" aria-hidden>{icon}</span>
    <span className="min-w-0"><span className="block font-display text-[20px] font-bold leading-tight">{title}</span><span className="block text-[13px] text-neutral-400 mt-0.5 leading-snug">{sub}</span></span>
    {badge && <span className="absolute -top-2 right-3 px-2.5 py-0.5 rounded-full bg-amber-300 text-black text-[10px] font-display font-bold">{badge}</span>}
  </motion.button>)

const Panel = ({ children, k }) => <motion.div key={k} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="w-full flex flex-col gap-3">{children}</motion.div>
const Spinner = () => <motion.div className="mx-auto w-11 h-11 rounded-full border-4 border-white/15 border-t-neon" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} />

/**
 * Menú inicial móvil: una columna, botones grandes, sin hover. Mismos submenús y red que MainMenu (PC):
 *   choose → single (Campaña · Rogue · IA + dificultad) · online (código · rápida · torneo) · código · espera · búsqueda.
 */
export default function MMenu({ onStart, onSurvival, onRogue, onCasino, onTournament, rogueInfo, startAt = 'choose', onSubmenu }) {
  const { client, profile } = useServer()
  const album = profile?.album
  const [step, setStepRaw] = useState(startAt)
  const setStep = (v) => { setStepRaw(v); if (['choose', 'single', 'online'].includes(v)) onSubmenu?.(v) }
  const [aiLevel, setAiLevel] = useState(2), [code, setCode] = useState(''), [err, setErr] = useState(null)
  const net = useRef(null), handedOff = useRef(false)
  const [deck, setDeck] = useState(() => loadDeck(profile?.state?.deck, album)), [building, setBuilding] = useState(false)
  const mine = activeCounts(deck), mineRef = useRef(mine); mineRef.current = mine
  useEffect(() => () => { if (net.current && !handedOff.current) net.current.close() }, [])
  const update = (d) => { setDeck(d); client.saveState('deck', deckToSave(d)).catch(() => {}) }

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
  const back = (to) => <button type="button" onClick={() => { setStep(to); setErr(null) }} className="m-press self-start h-11 px-4 rounded-xl bg-white/10 text-[15px] font-semibold">← Volver</button>
  const has = !!deck.counts, on = has && deck.enabled, t = has ? deckTotals(deck.counts) : null

  return (
    <div className="m-screen">
      <TutorialGate id="menu" when={step === 'choose' && !building} />
      {building && <TutorialGate id="deckbuilder" />}
      {step === 'choose' && onCasino && <button type="button" onClick={onCasino} data-hit="casino-open" data-tut="casino" aria-label="Ruleta" className="m-press absolute z-20 right-4 w-14 h-14 rounded-full grid place-items-center text-3xl bg-gradient-to-br from-amber-300/25 to-purple-700/30 border-2 border-amber-300/60" style={{ bottom: 'calc(16px + env(safe-area-inset-bottom))' }}>{CASINO_ICON}</button>}
      <div className="m-floor opacity-50" style={{ inset: '35% 0 -20% 0' }} aria-hidden />
      <div className="relative z-10 flex-1 min-h-0 m-scroll px-5">
        <div className="min-h-full flex flex-col justify-center items-center py-6 max-w-[460px] mx-auto">
          <div className="w-full mb-6"><MProfile /></div>
          <motion.h1 initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="font-display text-[34px] leading-none font-bold tracking-[.16em] text-center mb-6">CARD <span className="text-neon">BATTLE</span></motion.h1>
          <AnimatePresence mode="wait">
            {step === 'choose' && <Panel k="choose">
              <Big delay={0.05} icon="🎮" title="Modo individual" sub="Campaña, Rogue o un combate suelto contra la IA." tut="menu-play" onClick={() => setStep('single')} />
              <Big delay={0.12} icon="🌐" title="Online" sub="Contra otra persona: por código, partida rápida o torneo." onClick={() => setStep('online')} />
              <div className="rounded-2xl border border-white/15 bg-white/[.04] p-3.5 mt-1">
                <button type="button" onClick={() => setBuilding(true)} className="m-press w-full flex items-center gap-3.5 text-left"><span className="text-3xl" aria-hidden>🃏</span><span className="min-w-0"><span className="block font-display text-[18px] font-bold leading-tight">Constructor de mazo</span><span className="block text-[13px] text-neutral-400 leading-snug">{has ? 'Edita tu colección de cartas elegidas.' : 'Elige tus cartas de la colección.'}</span></span></button>
                <p className="mt-2.5 pt-2.5 border-t border-white/10 flex items-center justify-between gap-3 text-[13px] text-neutral-300"><span>Mazo: <b className={on ? 'text-neon' : 'text-neutral-200'}>{on ? `personalizado · ${t.total} cartas` : 'aleatorio de tu álbum'}</b></span>
                  {has && <button type="button" onClick={() => update({ ...deck, enabled: !deck.enabled })} className="m-press underline underline-offset-2 text-neutral-300 min-h-[36px] px-1">{on ? 'Usar aleatorio' : `Usar el mío (${t.total})`}</button>}</p>
              </div>
            </Panel>}
            {step === 'single' && <Panel k="single">
              {back('choose')}
              <Big delay={0.04} icon="⚔️" title="Campaña" sub="10 enemigos prefijados, nivel a nivel, con una IA cada vez más dura." onClick={onSurvival} />
              <Big delay={0.08} icon="🎲" title="Rogue" sub={rogueInfo || 'Una run: reclutas, mejoras y construyes tu mazo entre combates.'} onClick={onRogue} />
              <Big delay={0.12} icon="🤖" title="Combate contra la IA" sub="Un duelo suelto con tu mazo (o uno aleatorio de tu álbum)." onClick={() => onStart({ mode: 'ai', net: null, decks: { p1: activeCounts(deck, album) }, aiLevel, rivalName: `IA ${AI_TIERS[aiLevel]}`, fight: { kind: 'ai', tier: aiLevel } })} />
              <div role="radiogroup" aria-label="Dificultad de la IA" className="flex items-center gap-1.5 px-0.5">
                <span className="text-xs text-neutral-400 mr-1 tracking-wide">IA</span>
                {AI_TIERS.map((n, i) => <button key={n} type="button" role="radio" aria-checked={aiLevel === i} onClick={() => setAiLevel(i)} className={`m-press flex-1 min-h-[44px] rounded-lg text-[12px] font-display font-bold border ${aiLevel === i ? 'bg-neon text-black border-neon' : 'bg-white/[.06] border-white/15 text-neutral-200'}`}>{n}</button>)}
              </div>
              <p className="text-[12px] text-neutral-300 px-0.5" data-testid="ai-reward">Victoria contra IA {AI_TIERS[aiLevel]}: <b className="text-amber-200 tabular-nums">+{AI_REWARD[aiLevel]} 🪙</b> · perder no paga</p>
            </Panel>}
            {step === 'online' && <Panel k="online">
              {back('choose')}
              <Big delay={0.04} icon="🔑" title="Partida por código" sub="Tú y un amigo escribís el mismo código de 4 caracteres." onClick={() => { setErr(null); setStep('code') }} />
              <Big delay={0.08} icon="⚡" title="Partida rápida" sub="Te emparejamos con el primer jugador que esté esperando rival." onClick={() => join(true)} />
              <Big delay={0.12} icon="🏆" title="Torneo" sub="Cuadros eliminatorios: casual, oficiales o privados con código." onClick={onTournament} />
              {err && <p role="alert" className="text-sm text-red-300 leading-snug text-center">{err}</p>}
            </Panel>}
            {step === 'searching' && <Panel k="searching"><div className="rounded-2xl border border-white/15 bg-black/50 p-6 text-center"><Spinner /><h2 className="font-display text-2xl font-bold mt-4">Buscando rival…</h2><p className="text-sm text-neutral-400 mt-1.5 leading-snug">En cuanto otro jugador pulse «Partida rápida», empieza sola.</p><MBtn kind="ghost" className="mt-5 w-full" onClick={() => cancel('online')}>Cancelar</MBtn></div></Panel>}
            {step === 'code' && <Panel k="code"><form onSubmit={(e) => { e.preventDefault(); join(false) }} className="rounded-2xl border border-white/15 bg-black/50 p-5 text-center">
              <h2 className="font-display text-2xl font-bold">Código de sala</h2>
              <p className="text-[13px] text-neutral-400 mt-1.5 leading-snug">Escribid el mismo código de 4 caracteres: quien entre primero crea la sala y el segundo se une.</p>
              <input autoFocus value={code} onChange={(e) => { setCode(normalizeCode(e.target.value)); setErr(null) }} maxLength={4} spellCheck={false} autoComplete="off" autoCapitalize="characters" aria-label="Código de 4 caracteres" placeholder="ABCD"
                className="mt-4 w-full text-center font-display text-[44px] font-bold tracking-[.3em] pl-[.3em] py-2 rounded-xl bg-white/[.06] border border-white/20 focus:border-neon outline-none placeholder:text-white/20" />
              {err && <p role="alert" className="mt-3 text-sm text-red-300 leading-snug">{err}</p>}
              <div className="grid grid-cols-2 gap-2.5 mt-4"><MBtn type="button" kind="ghost" onClick={() => { setStep('online'); setErr(null) }}>Volver</MBtn><MBtn type="submit" disabled={code.length < 4}>Conectar</MBtn></div>
            </form></Panel>}
            {step === 'waiting' && <Panel k="waiting"><div className="rounded-2xl border border-white/15 bg-black/50 p-6 text-center"><Spinner /><h2 className="font-display text-2xl font-bold mt-4">Esperando al rival…</h2><p className="text-sm text-neutral-400 mt-1.5">Dile que escriba este código:</p><div className="font-display text-[44px] font-bold tracking-[.3em] pl-[.3em] text-neon mt-1">{code}</div><MBtn kind="ghost" className="mt-4 w-full" onClick={() => cancel('code')}>Cancelar</MBtn></div></Panel>}
          </AnimatePresence>
          <p className="mt-8 text-[11px] text-neutral-500 tracking-wide">v{MOBILE_VERSION} · versión móvil</p>
        </div>
      </div>
      <AnimatePresence>{building && <MDeckBuilder key="builder" album={album} legendaries={profile?.legendaries} skins={profile?.state?.skins || {}} onSkin={(base, leg) => client.saveState('skins', { ...(profile?.state?.skins || {}), ...(leg ? { [base]: leg } : { [base]: undefined }) }).catch(() => {})} initial={deck.counts} onClose={() => setBuilding(false)} onSave={(counts) => { update(counts ? { counts, enabled: true } : { counts: null, enabled: false }); setBuilding(false) }} />}</AnimatePresence>
    </div>)
}
