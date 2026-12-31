import { useState } from 'react'
import TutorialGate from '../../tutorial/Tutorial.jsx'
import { useRoulette, Wheel, Chips, CoinShower, Btn, Msg, TILE } from '../../casino/Casino.jsx'
import { BET, colorOf } from '../../data/casino.js'
import RadialBet from './RadialBet.jsx'
import NumberSheet from './NumberSheet.jsx'

const MAX_SPOTS = 40 // límite del servidor (server/casino.js)
const NAMES = { red: 'Rojo', black: 'Negro', even: 'Par', odd: 'Impar', low: '1–18', high: '19–36' }
const nameOf = (b) => (b.type === 'straight' ? `Nº ${b.value}` : b.type === 'dozen' ? `Docena ${b.value}` : b.type === 'column' ? `Columna ${b.value}` : NAMES[b.type])

/** Ruleta móvil en una sola pantalla: la rueda ocupa el alto sobrante; apuesta, fichas y botones quedan fijos abajo. */
export default function MRoulette({ client, coins, hold }) {
  const table = useRoulette({ client, coins, hold })
  const { chip, setChip, stack, angle, busy, res, err, hist, ball, spinId, shower, list, total, undo, clear, doubleAll, allIn, spin } = table
  const [sheet, setSheet] = useState(false)
  const problem = total > coins ? 'No tienes monedas suficientes para esa apuesta.' : total > BET.MAX_PER_SPIN ? `Máximo ${BET.MAX_PER_SPIN} 🪙 por tirada.` : list.length > MAX_SPOTS ? `Máximo ${MAX_SPOTS} casillas por tirada.` : null
  const pick = (id) => (id === 'number' ? setSheet(true) : allIn(id))
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 px-3 pt-2 pb-3">
      <TutorialGate id="casino_roulette" />
      <div className="h-7 shrink-0 flex items-center justify-center gap-1.5 overflow-hidden" role="list" aria-label="Últimos números">
        {hist.length === 0 && <span className="text-xs text-neutral-500">Aún no ha salido ningún número</span>}
        {hist.slice(0, 9).map((n, i) => <span key={`${hist.length}-${i}`} role="listitem" className={`shrink-0 w-7 h-7 rounded-full grid place-items-center text-xs font-display font-bold border ${i === 0 ? 'border-amber-300' : 'border-white/20 opacity-70'}`} style={{ background: TILE[colorOf(n)] }}>{n}</span>)}
      </div>
      <div className="flex-1 min-h-0 relative grid place-items-center" style={{ containerType: 'size' }}>
        <Wheel angle={angle} ball={ball} spinId={spinId} size="min(82cqw, 86cqh, 320px)" />
        {res && !busy && <div className="absolute inset-x-0 bottom-0 flex justify-center" role="status" data-testid="roulette-result">
          <p className="px-4 py-1.5 rounded-full bg-black/90 border border-amber-300 font-display font-bold text-base">
            <span className="inline-grid place-items-center min-w-[28px] h-7 mr-2 px-1 rounded-full" style={{ background: TILE[colorOf(res.n)] }}>{res.n}</span>
            {res.payout > res.bet ? <span className="text-emerald-300">¡Ganas +{res.net} 🪙!</span> : res.payout > 0 ? <span className="text-amber-200">Recuperas {res.payout} 🪙</span> : <span className="text-red-300">Pierdes {res.bet} 🪙</span>}
          </p></div>}
      </div>
      <div className="shrink-0 flex items-center gap-2 rounded-xl bg-white/[.06] border border-white/10 px-3 h-[52px]">
        <div className="min-w-0 flex-1 leading-tight">
          <p className="font-display font-black text-lg text-amber-200 tabular-nums"><b data-testid="roulette-total">{total}</b> 🪙</p>
          <p className="text-[11px] text-neutral-400 truncate">{list.length ? list.map((b) => `${nameOf(b)}: ${b.amount}`).join(', ') : 'Sin apuestas'}</p>
        </div>
        <Btn onClick={undo} disabled={busy || !stack.length} aria-label="Deshacer la última ficha" className="!px-3 !min-h-[44px]">↶</Btn>
        <Btn onClick={doubleAll} disabled={busy || !total || total * 2 > Math.min(coins, BET.MAX_PER_SPIN)} aria-label="Duplicar todas las apuestas" className="!px-3 !min-h-[44px]">×2</Btn>
      </div>
      <div className="shrink-0"><Chips value={chip} onChange={setChip} disabled={busy} size={46} /></div>
      <div className="h-4 shrink-0 text-center leading-4"><Msg>{err || problem}</Msg></div>
      <div className="shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Btn onClick={clear} disabled={busy || !total} className="!px-1 !min-h-[52px] text-sm leading-tight">Quitar apuestas</Btn>
        <RadialBet disabled={busy} onPick={pick} />
        <Btn onClick={spin} disabled={busy || !total || !!problem} data-tut="roulette-spin" variant="gold" className="!px-1 !min-h-[52px] text-lg">{busy ? 'Girando…' : 'Girar'}</Btn>
      </div>
      <NumberSheet open={sheet} onClose={() => setSheet(false)} table={table} />
      {shower ? <CoinShower key={shower} /> : null}
    </div>)
}
