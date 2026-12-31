import { useState } from 'react'
import { Sheet, MBtn } from '../ui/Sheet.jsx'
import { Chips, TILE, keyOf, short } from '../../casino/Casino.jsx'
import { colorOf } from '../../data/casino.js'
import { Z } from '../../ui/layers.js'

const NUMBERS = Array.from({ length: 36 }, (_, i) => i + 1)
// El resto del paño (mismas apuestas que en PC).
const OUTSIDE = [
  ['red', undefined, 'Rojo'], ['black', undefined, 'Negro'], ['even', undefined, 'Par'], ['odd', undefined, 'Impar'], ['low', undefined, '1–18'], ['high', undefined, '19–36'],
  ['dozen', 1, '1–12'], ['dozen', 2, '13–24'], ['dozen', 3, '25–36'], ['column', 1, 'Columna 1'], ['column', 2, 'Columna 2'], ['column', 3, 'Columna 3'],
]

/** Tabla vertical de apuestas. Cada toque añade una ficha; las fichas y el total quedan fijos abajo. */
export default function NumberSheet({ open, onClose, table }) {
  const { chip, setChip, bets, total, put, undo, stack, busy } = table
  const [tab, setTab] = useState('numbers')
  const cell = (type, value, label, bg, className = '') => {
    const amount = bets[keyOf(type, value)]
    return (
      <button key={keyOf(type, value)} type="button" disabled={busy} onClick={() => put(type, value)} aria-label={`Apostar a ${label}`} style={{ background: bg }}
        className={`m-press relative min-h-[30px] rounded-lg border font-display font-bold text-[15px] ${amount ? 'border-amber-300 ring-2 ring-amber-300' : 'border-white/15'} ${className}`}>
        {label}
        {amount ? <span className="absolute top-0 right-0 px-1 rounded-bl-md rounded-tr-md bg-amber-300 text-black text-[10px] leading-[14px] tabular-nums">{short(amount)}</span> : null}
      </button>)
  }
  const tabBtn = (id, label) => <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-[40px] rounded-lg font-display font-bold text-sm ${tab === id ? 'bg-neon text-black' : 'bg-white/10'}`}>{label}</button>
  return (
    <Sheet open={open} onClose={onClose} full title="Número libre" z={Z.panel}
      footer={<div className="flex flex-col gap-2 text-white">
        <Chips value={chip} onChange={setChip} disabled={busy} size={44} />
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <MBtn kind="ghost" onClick={undo} disabled={busy || !stack.length} aria-label="Deshacer la última ficha">↶</MBtn>
          <MBtn onClick={onClose}>Listo · {total} 🪙</MBtn>
        </div>
      </div>}>
      <div className="h-full flex flex-col gap-2 text-white">
        <div className="grid grid-cols-2 gap-2 shrink-0" role="tablist">{tabBtn('numbers', 'Números')}{tabBtn('outside', 'Otras apuestas')}</div>
        {tab === 'numbers'
          ? <div className="flex-1 grid grid-cols-4 [@media(max-height:600px)]:grid-cols-6 gap-1 auto-rows-fr" data-testid="number-table">{cell('straight', 0, '0', TILE.green, 'col-span-4 [@media(max-height:600px)]:col-span-6')}{NUMBERS.map((n) => cell('straight', n, String(n), TILE[colorOf(n)]))}</div>
          : <div className="flex-1 grid grid-cols-2 gap-1.5 auto-rows-fr" data-testid="outside-table">{OUTSIDE.map(([t, v, label]) => cell(t, v, label, TILE[t] || 'rgba(255,255,255,.08)'))}</div>}
      </div>
    </Sheet>)
}
