import TutorialGate from '../../tutorial/Tutorial.jsx'
import { useFights, Fighter, Chips, CoinShower, Btn, Msg } from '../../casino/Casino.jsx'
import { BET } from '../../data/casino.js'

// Ancho de cada luchador: limitado por el ancho y por el alto libre (carta 41:57 + vida, nombre y cuota ≈ 150 px).
const WIDTH = 'min(43cqw, calc((100cqh - 150px) * 0.7), 180px)'

/** Apuestas a combates en móvil: arena flexible arriba, apuesta fija abajo. */
export default function MFights({ client, coins, hold }) {
  const { m, side, setSide, bet, add, undo, clear, busy, err, hp, res, fx, shower, load, fight, over, stateOf, favSide } = useFights({ client, coins, hold })
  if (!m) return (
    <div className="flex-1 grid place-items-center text-neutral-300 p-6 text-center" role="status">
      <div className="flex flex-col items-center gap-3"><p>{err || 'Buscando combate…'}</p>{err && <Btn onClick={load} disabled={busy} variant="go">Reintentar</Btn>}</div>
    </div>)
  const fighter = (s) => <Fighter f={m[s]} side={s} width={WIDTH} hp={hp[s]} pick={side === s} onPick={() => setSide(s)} state={stateOf(s)} floating={fx?.who === s ? fx : null} disabled={busy || over} fav={favSide === s} />
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 px-3 pt-2 pb-3">
      <TutorialGate id="casino_fights" />
      <div className="flex-1 min-h-0 flex items-center justify-center gap-3" style={{ containerType: 'size' }} data-testid="fight-arena">
        {fighter('a')}<span className="font-display font-black italic text-xl" aria-hidden>VS</span>{fighter('b')}
      </div>
      <p className="shrink-0 h-5 text-center text-sm text-neutral-300">{!over && side ? <>Si gana recibes <b className="text-amber-200">{Math.floor(bet * m[side].odds)} 🪙</b></> : null}</p>
      <div className="h-4 shrink-0 text-center leading-4"><Msg>{err || (!over && bet > coins ? 'No tienes monedas suficientes.' : null)}</Msg></div>
      <div className="shrink-0 h-[132px] flex flex-col justify-end gap-2" data-tut="fight-bet">
        {!over ? (<>
          <Chips mode="add" onChange={add} limit={coins - bet} disabled={busy} size={48} />
          <div className="grid grid-cols-[auto_auto_1fr] gap-2">
            <Btn onClick={undo} disabled={busy || !bet} aria-label="Quitar la última ficha" className="!px-4">↶</Btn>
            <Btn onClick={clear} disabled={busy || !bet} className="!px-3 text-sm">Limpiar</Btn>
            <Btn onClick={fight} disabled={busy || !side || bet < BET.MIN || coins < bet} variant="gold" className="!min-h-[56px] !px-2 leading-tight min-w-0 overflow-hidden">{side ? `Apostar ${bet} 🪙` : 'Elige a tu favorito'}</Btn>
          </div>
        </>) : (
          <div className="flex flex-col gap-3 text-center" role="status" data-testid="fight-result">
            <p className="font-display text-2xl font-black">{res.won ? <span className="text-emerald-300">¡Aciertas! +{res.net} 🪙</span> : <span className="text-red-300">Pierdes {res.bet} 🪙</span>}</p>
            <Btn onClick={load} disabled={busy} variant="go" className="w-full !min-h-[56px] text-lg">Otro combate</Btn>
          </div>)}
      </div>
      {shower ? <CoinShower key={shower} /> : null}
    </div>)
}
