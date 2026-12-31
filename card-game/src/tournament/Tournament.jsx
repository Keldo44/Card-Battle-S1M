import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useServer } from '../net/useServer.js'
import { attachRoom, normalizeCode, CODE_RE } from '../net/connection.js'
import Spectator from './Spectator.jsx'
import { TOURNAMENT as T, roundName, roundsFor } from '../data/tournament.js'

// ─────────────────────────────────────────────────────────────────────────────
// TORNEOS (PC y móvil: un único componente que se adapta, como el casino). El SERVIDOR lleva el cuadro (server/tournaments.js); aquí solo se pinta.
//   Lobby → casual (sala de 8, arranca sola) · privado con código (lo creas y lo comparten) · oficiales del admin · unirse por código.
//   Sala  → jugadores inscritos; el creador pulsa «Empezar» (admin: los huecos se rellenan con bots; privado: opcional).
//   Cuadro → fases hasta la Final; cuando te toca, «Jugar»: contra un bot juegas contra la IA; contra una persona, la sala se abre cuando ambos pulsáis.
// ─────────────────────────────────────────────────────────────────────────────
const ERR = { prize_not_admin: 'Solo un administrador puede poner premio.', bad_prize: 'Premio no válido.', busy: 'Ya estás en otro torneo.', full: 'La sala está llena.', bad_code: 'Código no válido.', not_found: 'Ese torneo ya no existe.', already_started: 'Ese torneo ya ha empezado.', already_in: 'Ya estás inscrito.',
  not_admin: 'Solo un administrador puede crear torneos oficiales.', need_pow2: 'Sin bots hace falta un nº de jugadores potencia de 2 (2, 4, 8…).', few_players: 'Faltan jugadores.', not_owner: 'Solo el creador puede hacerlo.',
  few_cards: 'Necesitas al menos 8 personajes distintos en tu álbum.', network: 'Sin conexión con el servidor.', eliminated: 'Has sido eliminado.', no_match: 'Ahora no tienes partida pendiente.', bad_size: 'Tamaño no válido.' }
const errText = (e) => ERR[e?.message] || 'Algo ha fallado. Inténtalo de nuevo.'
const KIND = { casual: 'Casual', admin: 'Oficial', private: 'Privado' }
const Btn = ({ children, kind = 'ghost', className = '', ...p }) => <button type="button" {...p} className={`min-h-[46px] px-5 rounded-xl font-display font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${kind === 'go' ? 'bg-neon text-black' : kind === 'gold' ? 'bg-amber-300 text-black' : kind === 'danger' ? 'bg-red-600 hover:bg-red-500' : 'bg-white/10 hover:bg-white/20 border border-white/15'} ${className}`}>{children}</button>
const Card = ({ children, className = '' }) => <div className={`rounded-2xl border border-white/15 bg-black/50 p-4 ${className}`}>{children}</div>

/** Cuadro eliminatorio: una columna por fase; el ganador de cada partida va resaltado. */
export function Bracket({ t }) {
  const rounds = roundsFor(t.size), name = (pid) => t.players[pid]
  return (
    <div className="overflow-x-auto pb-2" data-testid="bracket">
      <div className="flex gap-4 min-w-max">
        {Array.from({ length: rounds }, (_, r) => (
          <div key={r} className="flex flex-col justify-around gap-2 w-[168px]" data-round={r}>
            <p className="font-display text-xs tracking-widest text-cyan-200/80 text-center">{roundName(r, t.size).toUpperCase()}</p>
            {t.matches.filter((m) => m.round === r).map((m) => (
              <div key={m.idx} data-testid="bracket-match" className={`rounded-xl border p-1.5 text-[13px] ${m.status === 'playing' ? 'border-amber-300' : 'border-white/15'} bg-white/[.04]`}>
                {['a', 'b'].map((s) => { const pid = m[s], p = pid != null ? name(pid) : null, won = m.winner != null && m.winner === pid, lost = m.winner != null && !won
                  return <div key={s} className={`flex items-center gap-1.5 px-2 py-1 rounded-lg ${won ? 'bg-emerald-400/20 text-emerald-200 font-bold' : lost ? 'opacity-40 line-through' : ''} ${p?.you ? 'ring-1 ring-neon' : ''}`}>
                    <span aria-hidden>{p ? (p.bot ? '🤖' : '👤') : '·'}</span><span className="truncate">{p ? p.name : 'Por decidir'}</span></div> })}
              </div>))}
          </div>))}
      </div>
    </div>)
}

function useCountdown(deadline) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!deadline) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, [deadline])
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null
}

function Room({ t, onLeave, onCancel, onPlay, busy, err, client }) {
  const m = t.mine?.match, secs = useCountdown(m?.status === 'ready' ? m.deadline : null)
  const champ = t.champion != null ? t.players[t.champion] : null
  return (
    <div className="w-full flex flex-col gap-4" data-testid="tour-room">
      <Card>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div><h2 className="font-display text-2xl font-black">{t.name}</h2>
            <p className="text-sm text-neutral-300">{KIND[t.kind]} · {t.status === 'open' ? `Inscripción: ${t.count}/${t.maxPlayers}` : t.status === 'running' ? `${t.roundName} · cuadro de ${t.size}` : 'Terminado'}{t.ownerName ? ` · ${t.ownerName}` : ''}{t.prize?.winner > 0 ? ` · 🏆 ${t.prize.winner} 🪙` : ''}</p></div>
          {t.code && <div className="text-center"><p className="text-[11px] text-neutral-400">Código para invitar</p><p className="font-display text-4xl font-black tracking-[.3em] pl-[.3em] text-neon" data-testid="tour-code">{t.code}</p></div>}
        </div>
        {t.kind === 'casual' && t.status === 'open' && <p className="mt-2 text-sm text-amber-200">Empieza sola al llegar a {T.CASUAL_SIZE} jugadores. Si no se llena, no empieza.</p>}
        {t.kind === 'admin' && t.status === 'open' && <p className="mt-2 text-sm text-amber-200">Al pulsar «Empezar» se mezclan las posiciones y los huecos hasta la siguiente potencia de 2 se rellenan con bots.</p>}
      </Card>
      {t.status === 'open' && (
        <Card>
          <ul className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>{t.players.map((p) => <li key={p.pid} className={`px-3 py-2 rounded-lg bg-white/[.06] truncate ${p.you ? 'ring-1 ring-neon' : ''}`}>👤 {p.name}</li>)}</ul>
          <div className="flex gap-3 mt-4 flex-wrap">
            {t.canStart && <Btn kind="go" disabled={busy} onClick={() => onPlay('start')} data-hit="tour-start">Empezar</Btn>}
            <Btn kind="ghost" disabled={busy} onClick={onLeave} data-hit="tour-leave">{t.isOwner && t.kind !== 'casual' ? 'Cancelar torneo' : 'Salir'}</Btn>
          </div>
        </Card>)}
      {t.status !== 'open' && (
        <Card>
          {t.status === 'done' && <p className="text-center font-display text-2xl font-black text-amber-200 mb-3" data-testid="tour-champion">🏆 Campeón: {champ?.name}{champ?.you ? ' (¡tú!)' : ''}</p>}
          {t.mine?.eliminated && t.status === 'running' && <p className="mb-3 text-neutral-300">Has sido eliminado. Puedes seguir el torneo.</p>}
          {m && (
            <div className="mb-4 rounded-xl border border-amber-300/60 bg-amber-300/10 p-3 flex items-center justify-between gap-3 flex-wrap" data-testid="my-match">
              <div><p className="font-display font-bold">{m.roundName}: tú vs {m.foe.bot ? '🤖 ' : ''}{m.foe.name}</p>
                <p className="text-sm text-neutral-300">{m.foe.bot ? 'Juegas contra la IA.' : m.readyMe ? 'Esperando a tu rival…' : 'Tu rival es una persona: empieza cuando ambos pulséis Jugar.'}{secs != null && m.status === 'ready' ? ` · ${secs}s para pulsar` : ''}</p></div>
              <Btn kind="gold" disabled={busy || (m.readyMe && !m.foe.bot)} onClick={() => onPlay('play')} data-hit="tour-play">{m.readyMe && !m.foe.bot ? 'Esperando…' : '⚔️ Jugar'}</Btn>
            </div>)}
          <Bracket t={t} />
          <div className="mt-3 flex gap-3 flex-wrap">
            {(t.status === 'done' || t.mine?.eliminated) && <Btn onClick={onLeave} data-hit="tour-close">Volver</Btn>}
            {t.status === 'running' && t.isOwner && t.kind !== 'casual' && <Btn kind="danger" disabled={busy} onClick={onCancel} data-hit="tour-cancel">Cancelar torneo</Btn>}
          </div>
        </Card>)}
      {err && <p role="alert" className="text-center text-sm text-red-300">{err}</p>}
    </div>)
}

export default function Tournament({ onExit, onStart }) {
  const { client, profile, tournament: pushed } = useServer()
  const [lobby, setLobby] = useState({ list: [], mine: null }), [view, setView] = useState('lobby') // lobby | create | code | official
  const [manage, setManage] = useState(null) // id del torneo que el admin está gestionando / espectando
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null), [code, setCode] = useState('')
  const [form, setForm] = useState({ kind: 'private', name: '', size: 8, fillBots: true, prize: String(T.PRIZE.WINNER), finalistPrize: String(T.PRIZE.FINALIST), organizer: true })
  const link = useRef(null), live = useRef(true)
  useEffect(() => () => { live.current = false }, [])
  const refresh = useCallback(async () => { try { const r = await client.tourLobby(); if (live.current) setLobby({ list: r.list, mine: r.mine }) } catch { /* sin conexión */ } }, [client])
  useEffect(() => { refresh(); const i = setInterval(refresh, 4000); return () => clearInterval(i) }, [refresh])
  const dismissed = useRef(new Set()), cand = pushed !== undefined ? pushed : lobby.mine // el servidor empuja cada cambio; el sondeo es la red de seguridad
  const mine = cand && !dismissed.current.has(cand.id) ? cand : null
  const run = async (fn) => { setBusy(true); setErr(null); try { const r = await fn(); await refresh(); return r } catch (e) { setErr(errText(e)) } finally { if (live.current) setBusy(false) } }

  const play = (what) => run(async () => {
    if (what === 'start') return client.tourStart(mine.id)
    const r = await client.tourPlay(mine.id)
    if (r.mode === 'bot') return onStart({ mode: 'ai', net: null, decks: r.decks, aiLevel: r.aiLevel, rivalName: `${r.round} · ${r.rivalName}`, tournament: { tid: mine.id } })
    link.current?.close()
    let role = null, room = null // el servidor abre la sala cuando el rival también pulse «Jugar»
    link.current = attachRoom(client, {
      onRole: (ro, c) => { role = ro; room = c },
      onReady: (info) => { const l = link.current; if (role === 'host') onStart({ mode: 'host', net: l, code: room, decks: { p1: info.decks.host, p2: info.decks.guest }, rivalName: info.rival?.name, tournament: { tid: mine.id } }); else onStart({ mode: 'guest', net: l, code: room, decks: {}, rivalName: info.rival?.name, tournament: { tid: mine.id } }) },
      onClose: () => {}, onError: () => {},
    })
  })
  // «Volver»/«Salir»: si el torneo ya ha terminado, el servidor lo marca como cerrado para esta cuenta (de forma definitiva:
  // sobrevive a recargar la página) para que no se pueda volver a entrar en él.
  const leave = () => run(async () => { link.current?.close(); link.current = null; if (mine.status !== 'running') await client.tourLeave(mine.id); dismissed.current.add(mine.id); client._set({ tournament: undefined }); setLobby((l) => ({ ...l, mine: null })) })
  const cancelRunning = () => run(async () => { link.current?.close(); link.current = null; await client.tourCancel(mine.id); dismissed.current.add(mine.id); client._set({ tournament: undefined }); setLobby((l) => ({ ...l, mine: null })) })

  const admin = !!profile?.isAdmin
  const prizes = () => (admin ? { prize: Number(form.prize || 0), finalistPrize: Number(form.finalistPrize || 0) } : {}) // un usuario normal no envía premio
  const createPrivate = () => client.tourCreate({ kind: 'private', name: form.name, size: form.size, fillBots: form.fillBots, ...prizes() })
  const createOfficial = async () => { const r = await client.tourCreate({ kind: 'admin', name: form.name, organizer: form.organizer, ...prizes() }); setView('lobby'); if (form.organizer) setManage(r.tournament.id) }
  const prizeFields = admin && (
    <div className="mt-3 grid grid-cols-2 gap-2" data-testid="prize-fields">{[['prize', 'Premio campeón (🪙)'], ['finalistPrize', 'Premio finalista (🪙)']].map(([k, label]) => (
      <label key={k} className="text-sm text-neutral-300">{label}<input inputMode="numeric" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value.replace(/\D/g, '').slice(0, 5) })} className="mt-1 w-full px-3 py-2 rounded-lg bg-white/[.06] border border-white/20 outline-none focus:border-neon" /></label>))}</div>)

  if (admin && manage) return <Spectator tid={manage} onBack={() => setManage(null)} />
  return (
    <div className="fixed inset-0 flex flex-col text-white" style={{ background: 'radial-gradient(ellipse at 50% -10%, #1a1b3a 0%, #0a0a16 55%, #05050a 100%)', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }} data-testid="tournament">
      <header className="shrink-0 h-16 px-4 flex items-center gap-3 border-b border-white/10 bg-black/40">
        <button type="button" onClick={() => (!mine && view !== 'lobby' ? setView('lobby') : onExit())} data-hit="tour-back" className="px-4 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 font-display font-bold">← Volver</button>
        <h1 className="flex-1 text-center font-display text-xl font-black tracking-[.2em]">🏆 TORNEOS</h1><span className="w-[88px]" />
      </header>
      <main className="flex-1 min-h-0 overflow-y-auto"><div className="max-w-[920px] mx-auto px-3 py-4 flex flex-col gap-4">
        {mine ? <Room t={mine} client={client} busy={busy} err={err} onLeave={leave} onCancel={cancelRunning} onPlay={play} />
        : view === 'lobby' ? (<>
          <div className="grid gap-3 sm:grid-cols-3">
            <Btn kind="go" disabled={busy} onClick={() => run(() => client.tourCasual())} data-hit="tour-casual" className="h-auto py-4"><span className="block text-xl">🎲 Casual</span><span className="block text-xs font-normal opacity-80">Sala de {T.CASUAL_SIZE}; empieza al llenarse</span></Btn>
            <Btn disabled={busy} onClick={() => { setErr(null); setView('create') }} data-hit="tour-create" className="h-auto py-4"><span className="block text-xl">🔑 Crear privado</span><span className="block text-xs font-normal opacity-80">Genera un código para invitar</span></Btn>
            <Btn disabled={busy} onClick={() => { setErr(null); setView('code') }} data-hit="tour-code" className="h-auto py-4"><span className="block text-xl">⌨️ Unirme con código</span><span className="block text-xs font-normal opacity-80">Torneo privado de un amigo</span></Btn>
          </div>
          {profile?.isAdmin && <Btn kind="gold" disabled={busy} onClick={() => { setErr(null); setView('official') }} data-hit="tour-admin-create">👑 Crear torneo oficial (admin)</Btn>}
          <Card><h2 className="font-display font-bold mb-2">Torneos públicos</h2>
            {lobby.list.length === 0 ? <p className="text-neutral-400 text-sm">No hay ninguno ahora mismo. Pulsa «Casual» para abrir una sala.</p> : (
              <ul className="flex flex-col gap-2">{lobby.list.map((x) => (
                <li key={x.id} className="flex items-center gap-3 rounded-xl bg-white/[.05] px-3 py-2" data-testid="tour-item">
                  <span className="flex-1 min-w-0"><span className="block font-bold truncate">{x.name}</span><span className="block text-xs text-neutral-400">{KIND[x.kind]} · {x.status === 'open' ? `${x.count}/${x.maxPlayers} jugadores` : `en marcha · cuadro de ${x.size}`}</span></span>
                  {admin && <Btn onClick={() => setManage(x.id)} data-hit="tour-manage" className="min-h-[40px] px-3">👑 Abrir</Btn>}
                  {x.status === 'open' && <Btn disabled={busy} onClick={() => run(() => client.tourJoin({ id: x.id }))} className="min-h-[40px] px-4">Unirme</Btn>}
                </li>))}</ul>)}
          </Card>
          {err && <p role="alert" className="text-center text-sm text-red-300">{err}</p>}
        </>) : view === 'official' ? (
          <Card className="max-w-[520px] mx-auto w-full">
            <h2 className="font-display text-2xl font-bold mb-3">Torneo oficial</h2>
            <label className="block text-sm text-neutral-300">Nombre<input value={form.name} maxLength={T.NAME_MAX} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Torneo oficial" className="mt-1 w-full px-3 py-2 rounded-lg bg-white/[.06] border border-white/20 outline-none focus:border-neon" /></label>
            {prizeFields}
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-cyan-300" checked={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.checked })} /> Solo organizo (no juego; puedo espectar)</label>
            {err && <p role="alert" className="mt-3 text-sm text-red-300">{err}</p>}
            <Btn kind="gold" className="mt-4 w-full" disabled={busy} onClick={() => run(createOfficial)} data-hit="tour-official-ok">Crear</Btn>
          </Card>
        ) : view === 'code' ? (
          <Card className="max-w-[460px] mx-auto w-full text-center">
            <h2 className="font-display text-2xl font-bold">Código del torneo</h2>
            <input autoFocus value={code} onChange={(e) => { setCode(normalizeCode(e.target.value)); setErr(null) }} maxLength={4} spellCheck={false} aria-label="Código de 4 caracteres" placeholder="ABCD" className="mt-4 w-full text-center font-display text-5xl font-bold tracking-[.4em] pl-[.4em] py-3 rounded-xl bg-white/[.06] border border-white/20 focus:border-neon outline-none placeholder:text-white/20" />
            {err && <p role="alert" className="mt-3 text-sm text-red-300">{err}</p>}
            <Btn kind="go" className="mt-4 w-full" disabled={busy || !CODE_RE.test(code)} onClick={() => run(() => client.tourJoin({ code }))}>Entrar</Btn>
          </Card>
        ) : (
          <Card className="max-w-[520px] mx-auto w-full">
            <h2 className="font-display text-2xl font-bold mb-3">Torneo privado</h2>
            <label className="block text-sm text-neutral-300">Nombre<input value={form.name} maxLength={T.NAME_MAX} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Opcional" className="mt-1 w-full px-3 py-2 rounded-lg bg-white/[.06] border border-white/20 outline-none focus:border-neon" /></label>
            <p className="mt-3 text-sm text-neutral-300">Jugadores máximos</p>
            <div className="flex gap-2 mt-1">{T.PRIVATE_SIZES.map((n) => <Btn key={n} kind={form.size === n ? 'go' : 'ghost'} onClick={() => setForm({ ...form, size: n })} className="flex-1">{n}</Btn>)}</div>
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-cyan-300" checked={form.fillBots} onChange={(e) => setForm({ ...form, fillBots: e.target.checked })} /> Rellenar los huecos con bots de IA al empezar</label>
            {prizeFields}
            {err && <p role="alert" className="mt-3 text-sm text-red-300">{err}</p>}
            <Btn kind="go" className="mt-4 w-full" disabled={busy} onClick={() => run(createPrivate)}>Crear y obtener código</Btn>
          </Card>)}
      </div></main>
    </div>)
}
