// Panel del ADMIN sobre un torneo (PC, móvil y pantalla grande): empezar/cancelar, elegir partida en curso y verla desde la
// perspectiva de uno de los dos. Es de solo lectura y tiene su propio tablero (no usa el motor ni los tableros de juego).
import { useCallback, useEffect, useState } from 'react'
import { useServer } from '../net/useServer.js'
import Card from '../components/Card.jsx'
import { Bracket } from './Tournament.jsx'

const btn = 'min-h-[44px] px-4 rounded-xl font-display font-bold border border-white/15 '
const off = 'bg-white/10 hover:bg-white/20', on = 'bg-neon text-black'
const W = 'clamp(84px, 19vmin, 260px)', SMALL = 'clamp(36px, 8vmin, 110px)'

function Side({ p, name, own, turn }) {
  const active = p.team.find((c) => c.uid === p.activeUid)
  const rest = [...p.team.filter((c) => c.uid !== p.activeUid && !c.fainted), ...p.items]
  const field = (
    <div className="flex items-center justify-center gap-4">
      <div style={{ width: W }}>{active && !active.fainted ? <Card card={active} /> : <p className="text-center text-neutral-400">—</p>}</div>
      <div className="min-w-0" style={{ fontSize: 'clamp(14px, 2.4vmin, 32px)' }}>
        <p className={`font-display font-black truncate ${turn ? 'text-neon' : ''}`}>{turn ? '▶ ' : ''}{name}</p>
        {active && <p>❤️ {active.hp}/{active.maxHp} · ⚔️ {active.attack}</p>}
        <p className="text-neutral-400">Caídas: {p.team.filter((c) => c.fainted).length} · Mazo: {p.deck.length}</p>
      </div>
    </div>)
  const hand = <div className="flex justify-center gap-1.5 flex-wrap" data-testid={own ? 'spec-own-hand' : 'spec-foe-hand'}>{rest.map((c) => <div key={c.uid} style={{ width: SMALL }}><Card card={c} faceDown={!!c.hidden} glow={false} /></div>)}</div>
  return <section className="flex flex-col gap-2">{own ? <>{field}{hand}</> : <>{hand}{field}</>}</section>
}

export default function Spectator({ tid, onBack }) {
  const { client, spectate, status } = useServer()
  const [t, setT] = useState(null), [sel, setSel] = useState(null), [persp, setPersp] = useState('a'), [err, setErr] = useState(null)
  const load = useCallback(async () => { try { setT((await client.tourGet(tid)).tournament) } catch { /* se reintenta */ } }, [client, tid])
  useEffect(() => { load(); const i = setInterval(load, 3000); return () => clearInterval(i) }, [load])
  useEffect(() => { // (se repite al reconectar)
    if (!sel || status !== 'online') return
    const go = () => client.tourWatch(tid, sel.round, sel.idx, persp).then(() => setErr(null)).catch((e) => setErr(e.message === 'playing_in_it' ? 'Sigues compitiendo en este torneo: no puedes espectar.' : 'No se puede ver esa partida.'))
    go(); const i = setInterval(go, 5000); return () => clearInterval(i)
  }, [client, tid, sel, persp, status])
  useEffect(() => () => client.tourUnwatch(), [client])
  const act = (fn) => fn().then(load).catch(() => setErr('No se pudo completar (¿eres el creador?, ¿hay jugadores?).'))
  const v = sel && spectate && spectate.tid === tid && spectate.round === sel.round && spectate.idx === sel.idx ? spectate : null
  const live = t?.matches.filter((m) => m.status === 'playing') || []
  const names = v?.names || []
  return (
    <div className="fixed inset-0 overflow-y-auto text-white" style={{ background: '#07080f', padding: 'max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom))' }} data-testid="spectator">
      <header className="flex gap-2 flex-wrap items-center">
        <button type="button" className={btn + off} onClick={() => (sel ? (client.tourUnwatch(), setSel(null), setErr(null)) : onBack())}>← Volver</button>
        <h1 className="flex-1 font-display font-black text-xl truncate">{t?.name}</h1>
        {sel && ['a', 'b'].map((k, i) => <button key={k} type="button" aria-pressed={persp === k} data-testid={`persp-${k}`} className={btn + (persp === k ? on : off)} onClick={() => setPersp(k)}>👁 {names[i] || (i + 1)}</button>)}
        <button type="button" className={btn + off} onClick={() => (document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.())}>⛶</button>
      </header>
      {err && <p role="alert" className="mt-2 text-red-300">{err}</p>}
      {!sel && t && (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex gap-2 flex-wrap">
            {t.canStart && <button type="button" className={btn + on} onClick={() => act(() => client.tourStart(tid))}>Empezar ({t.count} inscritos)</button>}
            {t.status !== 'done' && t.isOwner && <button type="button" className={btn + 'bg-red-600'} onClick={() => act(() => client.tourCancel(tid)).then(onBack)}>Cancelar torneo</button>}
          </div>
          {live.map((m) => <button key={`${m.round}-${m.idx}`} type="button" data-testid="watch-match" className={btn + off} onClick={() => setSel({ round: m.round, idx: m.idx })}>▶ {t.players[m.a].name} vs {t.players[m.b].name}</button>)}
          {t.status === 'running' && !live.length && <p className="text-neutral-400">No hay partidas en juego ahora mismo.</p>}
          {t.status !== 'open' && <Bracket t={t} />}
        </div>)}
      {v?.winner && <p className="mt-3 text-center font-display text-3xl font-black text-amber-200">🏆 Gana {names[v.winner === 'a' ? 0 : 1]}</p>}
      {v && !v.state && !v.winner && <p className="mt-10 text-center text-neutral-400">Esperando el estado de la partida…</p>}
      {v?.state && (
        <div className="mt-3 flex flex-col gap-[3vmin]">
          <Side p={v.state.players.p2} name={names[persp === 'a' ? 1 : 0]} turn={v.state.turn === 'p2'} />
          <Side p={v.state.players.p1} name={names[persp === 'a' ? 0 : 1]} turn={v.state.turn === 'p1'} own />
        </div>)}
    </div>)
}
