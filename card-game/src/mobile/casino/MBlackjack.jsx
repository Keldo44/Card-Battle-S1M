import TutorialGate from '../../tutorial/Tutorial.jsx'
import { useBlackjack, BJ_OUT, Hand, TotalBadge, Chips, CoinShower, Btn, Msg, FELT } from '../../casino/Casino.jsx'
import { BET, BJ } from '../../data/casino.js'

/** Blackjack móvil: el tapete ocupa el alto sobrante y las acciones quedan fijas abajo, al alcance del pulgar. */
export default function MBlackjack({ client, coins, hold }) {
  const { bet, add, undo, clear, g, busy, err, skip, shower, playing, shownBet, run } = useBlackjack({ client, coins, hold })
  const done = g?.state === 'done'
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 px-3 pt-2 pb-3">
      <TutorialGate id="casino_blackjack" />
      <div className="flex-1 min-h-0 overflow-hidden rounded-2xl border border-white/15 flex flex-col items-center justify-evenly py-1" style={{ background: FELT, containerType: 'size' }} data-tut="bj-table" data-testid="bj-table">
        {/* --card-w se calcula DENTRO del contenedor para que las unidades cq se refieran al tapete */}
        <div className="contents" style={{ '--card-w': 'min(19cqw, calc((100cqh - 116px) / 2.8), 84px)' }}>
          <div className="flex flex-col items-center gap-1"><Hand cards={g ? g.dealer : []} seat="dealer" skip={skip.d} /><TotalBadge n={g ? g.dealerTotal : null} /></div>
          <div className="h-7 text-center font-display font-black text-lg" role="status">
            {done ? <span className={BJ_OUT[g.outcome][1]} data-testid="bj-outcome">{BJ_OUT[g.outcome][0]}{g.net > 0 ? ` +${g.net} 🪙` : g.net < 0 ? ` ${g.net} 🪙` : ''}</span>
              : <span className="text-[11px] font-normal text-cyan-100/60">Paga {BJ.BLACKJACK_PAYS * 2}:2. El dealer se planta con {BJ.DEALER_STANDS}.</span>}
          </div>
          <div className="flex flex-col items-center gap-1"><TotalBadge n={g ? g.playerTotal : null} testid="bj-total" /><Hand cards={g ? g.player : []} seat="player" skip={skip.p} /></div>
        </div>
      </div>
      <p className="shrink-0 text-center font-display font-bold text-amber-200 tabular-nums">{playing ? 'En juego' : 'Tu apuesta'}: {playing ? shownBet : bet} 🪙</p>
      <div className="h-4 shrink-0 text-center leading-4"><Msg>{err || (!playing && bet > coins ? 'No tienes monedas suficientes.' : null)}</Msg></div>
      <div className="shrink-0 h-[176px] flex flex-col justify-end gap-2" data-tut="bj-actions">
        {playing ? (<>
          <Btn onClick={() => run(() => client.bjAct('double'))} disabled={busy || !g.canDouble || coins < g.bet} variant="danger" className="w-full">Doblar ×2</Btn>
          <div className="grid grid-cols-2 gap-2.5">
            <Btn onClick={() => run(() => client.bjAct('hit'))} disabled={busy} variant="go" className="!min-h-[60px] text-lg">Pedir</Btn>
            <Btn onClick={() => run(() => client.bjAct('stand'))} disabled={busy} variant="gold" className="!min-h-[60px] text-lg">Plantarme</Btn>
          </div>
        </>) : (<>
          <Chips mode="add" onChange={add} limit={coins - bet} disabled={busy} size={48} />
          <div className="grid grid-cols-[auto_auto_1fr] gap-2">
            <Btn onClick={undo} disabled={busy || !bet} aria-label="Quitar la última ficha" className="!px-4">↶</Btn>
            <Btn onClick={clear} disabled={busy || !bet} className="!px-3 text-sm">Limpiar</Btn>
            <Btn onClick={() => run(() => client.bjDeal(bet))} disabled={busy || bet < BET.MIN || coins < bet} variant="gold" className="!min-h-[56px] !px-2 text-lg">Repartir · {bet} 🪙</Btn>
          </div>
        </>)}
      </div>
      {shower ? <CoinShower key={shower} /> : null}
    </div>)
}
