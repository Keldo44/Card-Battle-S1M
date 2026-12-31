import { createContext, useContext } from 'react'
import { motion } from 'framer-motion'
import Card from './Card.jsx'
import { Badge, badgeList } from './StatusBadges.jsx'
import { usePreview } from './CardPreview.jsx'
import { TYPES } from '../data/types.js'
import { CATALOG } from '../data/deck.js'

// Registro de cartas mostradas: el zoom de CardPreview las busca por uid (RogueRun.jsx lo provee).
export const RegCtx = createContext((c) => c)
export const useReg = () => useContext(RegCtx)

const RADIUS = '8% / 5.8%'
const GOLD = '#fbbf24'

/**
 * Feedback de SELECCIÓN (compartido por miniaturas y opciones): al montarse (= justo al elegir) lanza un anillo que se expande, 8 destellos que salen
 * disparados y el sello ✓ que «cae» con rebote. Solo transform + opacity (compositor, sin filtros): barato aunque se repita.
 */
export function SelectFx({ color = '#7ff5ff', round = '10px', seal = true, sealAt = 'right-2' }) {
  return (
    <>
      <motion.span aria-hidden className="absolute -inset-1.5 pointer-events-none" style={{ border: `3px solid ${color}`, borderRadius: round }}
        initial={{ opacity: 0.95, scale: 1 }} animate={{ opacity: 0, scale: 1.22 }} transition={{ duration: 0.65, ease: 'easeOut' }} />
      {Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; return (
        <motion.span key={i} aria-hidden className="absolute left-1/2 top-1/2 text-base leading-none pointer-events-none" style={{ color, marginLeft: -6, marginTop: -8 }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }} animate={{ x: Math.cos(a) * 92, y: Math.sin(a) * 78, opacity: 0, scale: 1.25, rotate: 160 }} transition={{ duration: 0.7, ease: 'easeOut' }}>✦</motion.span>) })}
      {seal && (
        <motion.span aria-hidden className={`absolute top-2 ${sealAt} w-9 h-9 grid place-items-center rounded-full font-black text-lg text-black pointer-events-none`} style={{ background: color, boxShadow: `0 0 18px ${color}` }}
          initial={{ scale: 0, rotate: -90 }} animate={{ scale: [0, 1.35, 1], rotate: 0 }} transition={{ duration: 0.45, times: [0, 0.6, 1] }}>✓</motion.span>)}
    </>)
}

/** Pastillas de ataque y vida REALES de la carta (con la Forja y el Santuario ya aplicados) junto a las de la carta base: la imagen siempre enseña las base. */
function StatPills({ card }) {
  const t = CATALOG.get(card.id)
  if (card.kind === 'item' || !t) return null
  const dA = card.attack - t.attack, dH = (card.maxHp ?? card.hp) - t.hp
  const tone = (d) => (d > 0 ? 'text-emerald-300' : d < 0 ? 'text-red-300' : 'text-white')
  return (
    <div className="flex items-center justify-center gap-2 font-display text-[13px] font-bold leading-none tabular-nums" aria-label={`Ataque ${card.attack}, vida ${card.maxHp ?? card.hp}`}>
      <span className="px-2 py-1 rounded-md bg-black/55 border border-white/10">⚔ <span className={tone(dA)}>{card.attack}</span>{dA !== 0 && <span className={`ml-1 text-[10px] ${tone(dA)}`}>{dA > 0 ? `+${dA}` : dA}</span>}</span>
      <span className="px-2 py-1 rounded-md bg-black/55 border border-white/10">❤ <span className={tone(dH)}>{card.maxHp ?? card.hp}</span>{dH !== 0 && <span className={`ml-1 text-[10px] ${tone(dH)}`}>{dH > 0 ? `+${dH}` : dH}</span>}</span>
    </div>)
}

/** Mejoras permanentes de la carta (Forja, Santuario, poderes) como rejilla de insignias con globo explicativo. Se parte en filas solas si son muchas. */
export function BoonGrid({ card, size = 28 }) {
  const list = badgeList(card).filter((b) => b.turns == null && b.key !== 'type')
  if (!list.length) return null
  return <div className="flex flex-wrap justify-center gap-2 max-w-full pt-0.5" aria-label="Mejoras de la carta">{list.map((b) => <Badge key={b.key} b={b} size={size} />)}</div>
}

/**
 * MINIATURA de carta seleccionable (clic) con zoom al pasar el ratón.
 *  · marco con luz del color de su tipo · pastillas de ATK/HP reales (verde si la mejora sube, rojo si baja) · nombre · mejoras en rejilla
 *  · selected → elevación con rebote + anillo, destellos y sello ✓ · dimmed → se apaga y retrocede (hay otra elegida) · compact → versión de la tira del mazo
 * `sub` = elemento extra bajo la carta (p. ej. «SALE PRIMERA»).
 */
export function CardOption({ card, selected, noSeal, dimmed, disabled, onClick, sub, width = 'var(--cw)', dim, compact, label = true }) {
  const { bind } = usePreview(), reg = useReg()
  reg(card)
  const color = card.kind === 'item' ? GOLD : TYPES[card.type]?.color ?? '#9ca3af'
  const nBoons = compact ? badgeList(card).filter((b) => b.turns == null && b.key !== 'type').length : 0
  const state = disabled ? { y: 0, scale: 1, opacity: 0.38 } : selected ? { y: -14, scale: 1.07, opacity: 1 } : dimmed ? { y: 0, scale: 0.94, opacity: 0.55 } : dim ? { y: 0, scale: 1, opacity: 0.8 } : { y: 0, scale: 1, opacity: 1 }
  return (
    <div className="flex flex-col items-center gap-2 shrink-0" style={{ width }} {...bind(card)}>
      <motion.button type="button" disabled={disabled} onClick={onClick} data-hit="rogue-card" aria-pressed={!!selected} aria-label={card.name}
        animate={state} transition={{ type: 'spring', stiffness: 380, damping: 18 }}
        whileHover={disabled ? undefined : { y: selected ? -18 : -8, scale: selected ? 1.09 : 1.05 }} whileTap={disabled ? undefined : { scale: 0.97 }}
        className={`group relative w-full ${disabled ? 'cursor-not-allowed' : ''}`} style={{ borderRadius: RADIUS }}>
        {/* luz del tipo bajo la carta (sombra estática) y marco que se enciende al elegir */}
        <span aria-hidden className="absolute inset-x-[6%] -bottom-2 h-4 rounded-[50%] pointer-events-none" style={{ background: `radial-gradient(ellipse at center, ${color}88, transparent 70%)`, opacity: selected ? 1 : 0.55 }} />
        <span className="relative block" style={{ borderRadius: RADIUS, boxShadow: selected ? `0 0 0 3px ${color}, 0 0 30px ${color}aa, 0 14px 20px -6px rgba(0,0,0,.7)` : `0 0 0 1.5px ${color}55, 0 10px 16px -6px rgba(0,0,0,.7)` }}>
          <Card card={card} glow={false} />
          {/* destello de «foil» al pasar el ratón: capa estática que solo cambia de opacidad */}
          <span aria-hidden className="absolute inset-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200" style={{ borderRadius: RADIUS, background: 'linear-gradient(115deg, transparent 30%, rgba(255,255,255,.22) 48%, transparent 66%)' }} />
          {nBoons > 0 && <span className="absolute -top-2 -left-2 px-1.5 h-6 min-w-[24px] grid place-items-center rounded-full bg-[#0b0c18] border-2 border-emerald-400 text-[11px] font-bold font-display text-emerald-300" title={`${nBoons} mejora${nBoons === 1 ? '' : 's'}`}>✦{nBoons}</span>}
          {selected && <SelectFx color={color} seal={!noSeal} />}
        </span>
      </motion.button>
      {!compact && <StatPills card={card} />}
      {!compact && label && <span className="text-center text-[13px] font-semibold leading-tight max-w-full break-words">{card.name}</span>}
      {sub}
      {!compact && <BoonGrid card={card} />}
    </div>)
}

/**
 * Opción de texto grande (estancias, mejoras, poderes): medallón con icono, nombre, descripción y etiqueta. `rarity:'legendary'` → marco dorado con destello.
 * selected → elevación con rebote + anillo/destellos/sello · dimmed → se apaga (hay otra elegida).
 */
export function BigOption({ icon, title, desc, tag, tagColor = '#7ff5ff', selected, dimmed, disabled, onClick, delay = 0, rarity, small, row, foot }) {
  const gold = rarity === 'legendary', accent = gold ? GOLD : tagColor
  if (row) return ( // variante HORIZONTAL compacta (columna de mejoras de la Forja): icono · [etiqueta, título, descripción]
    <motion.button type="button" disabled={disabled} onClick={onClick} data-hit="rogue-option" aria-pressed={!!selected}
      initial={{ opacity: 0, x: -20 }} animate={{ opacity: disabled ? 0.45 : dimmed ? 0.55 : 1, x: selected ? 8 : 0, scale: selected ? 1.03 : dimmed ? 0.97 : 1 }}
      transition={{ delay: selected || dimmed ? 0 : delay, type: 'spring', stiffness: 300, damping: 20 }} whileHover={disabled ? undefined : { x: selected ? 10 : 6 }} whileTap={disabled ? undefined : { scale: 0.98 }}
      className={`relative w-[min(340px,30vw)] rounded-2xl px-4 py-3 flex items-center gap-3.5 text-left ${disabled ? 'cursor-not-allowed' : ''}`}
      style={{ background: gold ? 'linear-gradient(160deg, #3b2a08, #17120a 60%)' : 'linear-gradient(160deg, rgba(255,255,255,.09), rgba(255,255,255,.03) 60%)',
        border: `2px solid ${selected ? accent : gold ? '#fbbf2499' : 'rgba(255,255,255,.16)'}`, boxShadow: selected ? `0 0 28px ${accent}77` : gold ? '0 0 18px #fbbf2433' : 'none' }}>
      <span className="shrink-0 grid place-items-center rounded-full w-12 h-12 text-2xl" aria-hidden style={{ background: `radial-gradient(circle at 35% 30%, ${accent}55, ${accent}11 70%)`, border: `2px solid ${accent}88` }}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="font-display font-bold text-base leading-tight">{title}</span>
          {tag && <span className="text-[10px] font-bold font-display px-2 py-0.5 rounded-full text-black whitespace-nowrap" style={{ background: accent }}>{tag}</span>}
        </span>
        <span className="block text-[13px] leading-snug text-neutral-300 mt-0.5">{desc}</span>
        {foot && <span className="block text-[10px] font-display tracking-[.12em] text-neutral-500 mt-1">{foot}</span>}
      </span>
      {selected && <SelectFx color={accent} round="18px" sealAt="right-3" />}
    </motion.button>)
  return (
    <motion.button type="button" disabled={disabled} onClick={onClick} data-hit="rogue-option" aria-pressed={!!selected}
      initial={{ opacity: 0, y: 28, scale: 0.94 }} animate={{ opacity: disabled ? 0.45 : dimmed ? 0.55 : 1, y: selected ? -12 : 0, scale: selected ? 1.05 : dimmed ? 0.95 : 1 }}
      transition={{ delay: selected || dimmed ? 0 : delay, type: 'spring', stiffness: 300, damping: 19 }}
      whileHover={disabled ? undefined : { y: selected ? -16 : -7, scale: selected ? 1.07 : 1.04 }} whileTap={disabled ? undefined : { scale: 0.97 }}
      className={`group relative rounded-2xl px-5 ${small ? 'py-3 w-[min(230px,20vw)] min-h-[150px]' : 'py-6 w-[min(300px,27vw)] min-h-[230px]'} flex flex-col items-center text-center gap-2 ${disabled ? 'cursor-not-allowed' : ''}`}
      style={{ background: gold ? 'linear-gradient(160deg, #3b2a08, #17120a 60%)' : 'linear-gradient(160deg, rgba(255,255,255,.09), rgba(255,255,255,.03) 60%)',
        border: `2px solid ${selected ? accent : gold ? '#fbbf2499' : 'rgba(255,255,255,.16)'}`, boxShadow: selected ? `0 0 34px ${accent}77, 0 16px 24px -10px rgba(0,0,0,.8)` : gold ? '0 0 22px #fbbf2433' : '0 10px 20px -10px rgba(0,0,0,.7)' }}>
      {gold && <span aria-hidden className="absolute inset-0 pointer-events-none opacity-60 rounded-2xl" style={{ background: 'linear-gradient(115deg, transparent 35%, rgba(253,224,71,.28) 50%, transparent 65%)' }} />}
      {tag && <span className="absolute top-3 right-3 text-[11px] font-bold font-display px-2 py-0.5 rounded-full text-black" style={{ background: accent }}>{tag}</span>}
      <span className={`relative grid place-items-center rounded-full ${small ? 'w-12 h-12 text-2xl' : 'w-[72px] h-[72px] text-4xl'}`} aria-hidden style={{ background: `radial-gradient(circle at 35% 30%, ${accent}55, ${accent}11 70%)`, border: `2px solid ${accent}88`, boxShadow: `0 0 20px ${accent}44` }}>{icon}</span>
      <span className={`font-display font-bold leading-tight ${small ? 'text-lg' : 'text-xl'}`}>{title}</span>
      <span className={`leading-snug text-neutral-300 ${small ? 'text-[13px]' : 'text-[15px]'}`}>{desc}</span>
      {foot && <span className="mt-auto text-[11px] font-display tracking-[.12em] text-neutral-500">{foot}</span>}
      {selected && <SelectFx color={accent} round="18px" sealAt="left-3" />}
    </motion.button>)
}

export const Btn = ({ kind = 'primary', children, ...p }) => (
  <motion.button type="button" whileHover={p.disabled ? undefined : { scale: 1.04, y: -1 }} whileTap={p.disabled ? undefined : { scale: 0.95 }} data-hit="rogue-btn" {...p}
    // Relleno cian y texto negro también EN LÍNEA (además de las clases): si algo (extensión de modo oscuro, modo oscuro forzado del navegador) anula el degradado, el botón sigue siendo cian legible
    style={kind === 'primary' && !p.disabled ? { backgroundColor: '#7ff5ff', color: '#05060d', ...p.style } : p.style}
    className={`px-8 py-3 rounded-xl font-display font-bold text-lg disabled:cursor-not-allowed disabled:shadow-none ${kind === 'primary' ? 'text-black bg-gradient-to-b from-[#a5faff] to-[#4fd8e6] shadow-[0_0_24px_#7ff5ff55,0_6px_0_#1b8f9c] disabled:bg-none disabled:bg-[#33385c] disabled:text-neutral-300 disabled:border disabled:border-white/20' : kind === 'danger' ? 'bg-red-600 hover:bg-red-500 shadow-[0_6px_0_#7f1d1d] disabled:bg-[#4a2630] disabled:text-red-200/70 disabled:border disabled:border-red-300/20' : 'bg-white/10 hover:bg-white/20 border border-white/15 disabled:text-neutral-400'}`}>{children}</motion.button>)

/**
 * Marco de una pantalla de la run: rótulo con paso, título, subtítulo, contenido que se desplaza y fila de acciones siempre visible.
 * `kicker` = pequeña etiqueta sobre el título (p. ej. «ESTANCIA»).
 */
export function Frame({ title, sub, kicker, children, actions }) {
  return (
    <motion.div key={title} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="h-full min-h-0 flex flex-col">
      <div className="shrink-0 text-center pt-1 pb-3">
        {kicker && <p className="font-display text-[11px] tracking-[.32em] text-neon/80 mb-0.5">{kicker}</p>}
        <h2 className="font-display text-3xl font-bold tracking-wide">{title}</h2>
        <div aria-hidden className="mx-auto mt-1.5 h-[2px] w-40 rounded-full" style={{ background: 'linear-gradient(90deg, transparent, #7ff5ff, transparent)' }} />
        {sub && <p className="text-neutral-300 mt-2 text-[15px]">{sub}</p>}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-10 pt-12 pb-6"><div className="min-h-full flex"><div className="m-auto max-w-full">{children}</div></div></div>
      {actions && <div className="shrink-0 py-3 flex items-center justify-center gap-4 border-t border-white/10 bg-black/25">{actions}</div>}
    </motion.div>)
}
