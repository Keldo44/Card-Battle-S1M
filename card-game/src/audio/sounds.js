// ─────────────────────────────────────────────────────────────────────────────
// LISTADO DE SONIDOS (módulo puro, sin Vite ni Web Audio: lo leen el motor, el hook y las pruebas).
// Cada sonido es un id → src/audio/files/<id>.(mp3|ogg|wav). Los .wav actuales son PLACEHOLDERS generados con `npm run sounds`:
// para poner uno de verdad, suelta en esa carpeta un archivo con el MISMO NOMBRE (gana mp3 > ogg > wav). Sin tocar código.
//   kind  'sfx' | 'music' · vol  volumen relativo (0–1) · loop  solo música · jitter  variación aleatoria de tono (± fracción) para que no suene a «sample repetido»
// ─────────────────────────────────────────────────────────────────────────────
export const SOUNDS = {
  // ── Música ──
  music_tension: { kind: 'music', loop: true, vol: 0.9, desc: 'Música tensa cuando te queda poca vida (bucle; mismo tempo que la de pelea para fundirse sin perder el compás).' },
  // ── Cartas al moverse ──
  card_move:     { kind: 'sfx', vol: 0.8, jitter: 0.04, desc: 'Una carta cambia de sitio (cambio de personaje, reemplazo de una caída).' },
  card_draw:     { kind: 'sfx', vol: 0.7, jitter: 0.05, desc: 'Se roba o se consigue una carta.' },
  card_pick:     { kind: 'sfx', vol: 0.6, jitter: 0.05, desc: 'Coges / tocas una carta de la mano.' },
  card_drop:     { kind: 'sfx', vol: 0.6, jitter: 0.05, desc: 'Sueltas la carta.' },
  card_shuffle:  { kind: 'sfx', vol: 0.7, desc: 'Se reparten las cartas al empezar la batalla.' },
  // ── Ataques y habilidades ──
  attack:        { kind: 'sfx', vol: 0.9, jitter: 0.05, desc: 'Ataque: el golpe «se lanza».' },
  hit:           { kind: 'sfx', vol: 1.0, jitter: 0.06, desc: 'El golpe conecta.' },
  hit_strong:    { kind: 'sfx', vol: 1.0, desc: 'Golpe MUY eficaz (ventaja de tipo).' },
  hit_weak:      { kind: 'sfx', vol: 0.8, desc: 'Golpe resistido (desventaja de tipo).' },
  defend:        { kind: 'sfx', vol: 0.9, desc: 'Defender.' },
  ability:       { kind: 'sfx', vol: 0.9, desc: 'Habilidad (genérica: la usan las cartas sin sonido propio de tipo).' },
  ability_A:     { kind: 'sfx', vol: 0.9, desc: 'Habilidad de una carta de tipo Autista.' },
  ability_V:     { kind: 'sfx', vol: 0.9, desc: 'Habilidad de una carta de tipo Víbora.' },
  ability_F:     { kind: 'sfx', vol: 0.9, desc: 'Habilidad de una carta de tipo FFF.' },
  heal:          { kind: 'sfx', vol: 0.8, desc: 'Una carta recupera vida.' },
  status_good:   { kind: 'sfx', vol: 0.7, desc: 'Ganas un estado/mejora (bufo).' },
  status_bad:    { kind: 'sfx', vol: 0.7, desc: 'Te ponen un estado negativo (o se lo pones al rival).' },
  // ── Muerte y final ──
  death:         { kind: 'sfx', vol: 1.0, desc: 'Una carta cae (baja).' },
  win:           { kind: 'sfx', vol: 1.0, desc: 'Ganas la partida.' },
  lose:          { kind: 'sfx', vol: 1.0, desc: 'Pierdes la partida.' },
  // ── Objetos (una categoría por tipo de efecto; qué objeto usa cuál está en ITEM_SOUND) ──
  item_use:      { kind: 'sfx', vol: 0.8, desc: 'Sacas un objeto de la mano (siempre suena al usarlo).' },
  item_heal:     { kind: 'sfx', vol: 0.9, desc: 'Objeto de curación (bebidas, comida…).' },
  item_damage:   { kind: 'sfx', vol: 0.95, desc: 'Objeto que hace daño.' },
  item_buff:     { kind: 'sfx', vol: 0.85, desc: 'Objeto que mejora (escudo, ATK extra, suerte).' },
  item_debuff:   { kind: 'sfx', vol: 0.85, desc: 'Objeto que perjudica al rival (congelar, cambiar tipo, expulsar).' },
  item_draw:     { kind: 'sfx', vol: 0.85, desc: 'Objeto que roba cartas.' },
  item_special:  { kind: 'sfx', vol: 0.85, desc: 'Objeto especial / sin categoría.' },
  // ── Turnos, moneda y avisos ──
  turn_start:    { kind: 'sfx', vol: 0.5, desc: 'Empieza TU turno.' },
  coin_flip:     { kind: 'sfx', vol: 0.8, desc: 'La moneda del cara o cruz sale volando.' },
  coin_land:     { kind: 'sfx', vol: 0.9, desc: 'La moneda cae.' },
  countdown:     { kind: 'sfx', vol: 0.7, desc: 'Cada segundo de la cuenta atrás por inactividad.' },
  warning:       { kind: 'sfx', vol: 0.8, desc: 'Empieza la cuenta atrás por inactividad.' },
}
export const SOUND_IDS = Object.keys(SOUNDS)

/** Qué sonido de objeto usa cada efecto (ids de engine/items.js → ITEM_REGISTRY). Lo que no aparezca suena como `item_special`; una prueba vigila que no falte ninguno. */
export const ITEM_SOUND = {
  alborto: 'item_special', vaquilla: 'item_draw', se_ha_ido_la_luz: 'item_damage', gafas_de_sol: 'item_buff', chiste_malo: 'item_debuff', chicos_que_chapamos: 'item_debuff',
  sin_su_novio: 'item_buff', chapa_de_botella: 'item_damage', cubata: 'item_heal', mojito_de_ivan: 'item_heal', cerveza_botella: 'item_heal', cerveza_cana: 'item_heal',
  botella_de_agua: 'item_heal', panoleta: 'item_heal', bocadillo: 'item_heal', puntero_laser: 'item_damage', pito: 'item_heal', zapato_de_cristal: 'item_damage',
  chupito: 'item_buff', picadura_cobra: 'item_debuff', requisitos_apocalipsis: 'item_debuff', paquete_tabaco: 'item_debuff', carton_bingo: 'item_draw', maestria_tiro: 'item_draw',
  burro_gripado: 'item_damage', gin_tonic: 'item_heal', trebol: 'item_buff', tirando_prohibidos: 'item_damage',
}
export const itemSound = (effect) => ITEM_SOUND[effect] || 'item_special'
/** Habilidad: sonido propio de su TIPO si existe (A/V/F); si no, el genérico. */
export const abilitySound = (type) => (SOUNDS[`ability_${type}`] ? `ability_${type}` : 'ability')

/** Ajustes de audio y de «poca vida». Todo configurable aquí. */
export const AUDIO = {
  DEFAULTS: { music: 0.5, sfx: 0.8, muted: false },   // volúmenes 0–1 (se guardan por cuenta: profile.state.audio)
  FADE_MS: 700,           // fundido al parar/arrancar la música
  CROSSFADE_MS: 1400,     // fundido entre música de pelea y música tensa
  MIN_GAP_MS: 45,         // el mismo efecto no suena dos veces en menos de esto (evita sumas que saturan)
  LOW: { hpFrac: 0.3, exitFrac: 0.45, lastKo: true }, // poca vida: la carta del campo ≤ 30 % (sale al pasar del 45 %), o te queda UNA baja para perder
  DEATH_DELAY_MS: 220,    // la «caída» suena un poco después del golpe
}
