import { useEffect, useState } from 'react'
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion'
import Fighter from './Fighter.jsx'
import ActionMenu from './ActionMenu.jsx'
import { PlayerInfo } from './InfoHud.jsx'
import { ItemFlash } from './Effects.jsx'
import { getActive, getGuard } from '../engine/index.js'
import { Z } from '../ui/layers.js'

/**
 * Tablero 2.5D sin recortes. Maquetación por FRANJAS (sin solapes por construcción):
 *   [ campo rival ] [ tu campo ] + hueco inferior para la mano (Hand.jsx se superpone ahí). Sin barra en medio: el marcador de cada
 * jugador va en una esquina (InfoHud.jsx) y los menús de información en la cabecera (App.jsx).
 * El tamaño de carta (--cw) se calcula en App.jsx a partir del alto libre, así las dos filas siempre caben.
 * El contenedor de franjas NO captura el ratón; solo lo hacen las cartas clicables y la barra central.
 * El suelo (.floor) y el halo de turno son decorativos y baratos (solo opacidad / gradientes estáticos).
 */
/**
 * PROTECTOR de «No puede sin su novio»: segunda carta en el campo, a la izquierda de la defendida y algo más pequeña, que recibe todos los golpes.
 * Siempre montada (con `card` nula cuando no hay protector) para que Fighter anime su salida al descarte cuando cae. Sin bufos (se ven al pasar el ratón).
 */
function GuardSlot({ side, player, lastHit }) {
  const g = getGuard(player) ?? null
  return (
    <div className="absolute top-[6%] right-full pointer-events-none" style={{ '--cw': 'var(--gw)', marginRight: 'calc(var(--cw) * -0.12)', zIndex: 0 }} data-testid={`guard-${side}`}>
      <Fighter side={side} card={g} discard={player.discard} lastHit={lastHit} noBadges />
      {g && <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-sky-400 text-black text-[10px] font-display font-bold whitespace-nowrap shadow-[0_0_12px_#38bdf8]">🛡 PROTECTOR</span>}
    </div>)
}

export default function Board({ game, onPanel, dropHint }) {
  const { state, fx, canIssue, free, busy, menuOpen, openMenu, closeMenu } = game
  const p1 = state.players.p1, p2 = state.players.p2
  const shake = useAnimationControls()

  const [banner, setBanner] = useState(null) // avisos centrales (monedas, reflejos…)
  useEffect(() => {
    if (!state.banner) return
    const b = state.banner; setBanner(b)
    // sin `return () => clearTimeout`: si la siguiente acción borra el banner del estado, el temporizador debe seguir vivo para retirarlo (si no, el aviso se quedaba clavado)
    setTimeout(() => setBanner((cur) => (cur?.key === b.key ? null : cur)), 1500)
  }, [state.banner?.key])

  // Golpe súper eficaz: sacudida de pantalla + destello
  const [flash, setFlash] = useState(0)
  useEffect(() => {
    const h = state.lastHit
    if (!h || h.damage <= 0 || h.typeMod <= 0) return
    shake.start({ x: [0, -7, 7, -5, 5, 0], y: [0, 3, -3, 2, 0], transition: { duration: 0.45 } }); setFlash(h.key)
  }, [state.lastHit?.key])

  const mine = (state.pendingSwap ?? state.turn) === 'p1'
  // halo exagerado: núcleo intenso + resplandor amplio, con un pulso lento para que se note incluso con un vistazo rápido
  const ring = (c1, c2) => ({ background: `radial-gradient(ellipse at center, ${c1} 0%, ${c2} 45%, transparent 75%)` })
  return (
    <motion.div animate={shake} className="relative w-full h-full" style={{ willChange: 'transform' }}>
      <div className="floor" aria-hidden />
      {/* halo del turno: mucho más grande e intenso que antes (antes era casi imperceptible), con pulso para atraer el ojo */}
      <motion.div className="absolute left-1/2 -translate-x-1/2 w-[95%] h-64 pointer-events-none" style={{ top: '52%', ...ring('rgba(127,245,255,.55)', 'rgba(127,245,255,.28)') }}
        animate={{ opacity: mine ? [0.75, 1, 0.75] : 0 }} transition={mine ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.4 }} />
      <motion.div className="absolute left-1/2 -translate-x-1/2 w-[95%] h-64 pointer-events-none" style={{ top: '4%', ...ring('rgba(239,68,68,.5)', 'rgba(239,68,68,.25)') }}
        animate={{ opacity: mine ? 0 : [0.75, 1, 0.75] }} transition={!mine ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.4 }} />

      <div className="relative h-full flex flex-col pointer-events-none" style={{ zIndex: Z.board, paddingTop: 8, paddingBottom: 'calc(var(--hw) * 1.12)' }}>
        {/* rival: siempre intacto, nunca se le baja la saturación ni se toca su aspecto, le toque a quien le toque */}
        <div className="flex-1 min-h-0 grid place-items-center">
          <div className="relative"><Fighter side="p2" card={getActive(p2)} discard={p2.discard} fx={fx} lastHit={state.lastHit} revive={state.revive} /><GuardSlot side="p2" player={p2} lastHit={state.lastHit} /></div>
        </div>
        {/* tu carta: saturación ligeramente más baja cuando NO es tu turno (sin desenfoque), a tono real cuando te toca */}
        <motion.div className="flex-1 min-h-0 grid place-items-center" animate={{ filter: mine ? 'saturate(1)' : 'saturate(0.8)' }} transition={{ duration: 0.4 }}>
          <div className="relative">
          <GuardSlot side="p1" player={p1} lastHit={state.lastHit} />
          <Fighter side="p1" card={getActive(p1)} discard={p1.discard} fx={fx} lastHit={state.lastHit} revive={state.revive} clickable={canIssue} queued={game.queued} locked={game.queueLocked} planning={!free}
            onClick={() => (menuOpen ? closeMenu() : openMenu())} raised={menuOpen} dropHint={dropHint}
            menu={<AnimatePresence>{menuOpen && <ActionMenu key="menu" game={game} />}</AnimatePresence>} />
        </div></motion.div>
      </div>

      {/* Marcadores: esquina superior izquierda (rival) y justo encima de la mano, a la izquierda (tú) */}
      <PlayerInfo side="p2" label={game.rivalLabel.toUpperCase()} player={p2} secret onPanel={onPanel} className="absolute left-3 top-2" />
      <PlayerInfo side="p1" label="TÚ" player={p1} onPanel={onPanel} className="absolute left-3" style={{ bottom: 'calc(var(--hw) * 1.12 + 8px)' }} />

      <AnimatePresence>{flash > 0 && <motion.div key={flash} className="fixed inset-0 pointer-events-none bg-white" style={{ zIndex: Z.dim - 1 }} initial={{ opacity: 0.35 }} animate={{ opacity: 0 }} transition={{ duration: 0.4 }} />}</AnimatePresence>
      <div className="absolute inset-0 grid place-items-center pointer-events-none" style={{ zIndex: Z.hud + 5 }}>
        <AnimatePresence>
          {banner && (
            <motion.div key={banner.key} className="px-6 py-2.5 rounded-full bg-black border border-neon text-xl font-extrabold"
              initial={{ opacity: 0, scale: 0.6, rotate: -6 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 1.2 }}>{banner.text}</motion.div>)}
        </AnimatePresence>
      </div>
      <AnimatePresence>{fx?.kind === 'item' && fx.item && <ItemFlash key={fx.key} item={fx.item} side={fx.attacker} />}</AnimatePresence>
    </motion.div>
  )
}
