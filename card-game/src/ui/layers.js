// ─────────────────────────────────────────────────────────────────────────────
// ESCALA DE CAPAS (única fuente de verdad de z-index). Evita solapes y clics bloqueados.
// REGLAS:
//  1. Nunca escribas un z-index suelto: usa Z.<capa> (o la clase Tailwind z-<capa>, generada desde aquí).
//  2. Los contenedores de maquetación son «transparentes al ratón» (pointer-events:none) y solo lo recuperan
//     (pointer-events:auto) los elementos realmente interactivos.
//  3. Lo que flota sobre la pantalla (menús, paneles, diálogos) se pinta con createPortal en <body>, así ningún
//     contexto de apilamiento del tablero puede taparlo.
//  4. El espacio se reserva por maquetación (variables --cw/--hw en App.jsx), no por «a ver si cabe».
//  5. En desarrollo: F2 audita los clics (marca en rojo lo tapado por otra cosa) y F3 muestra los FPS (ui/devtools.js).
// ─────────────────────────────────────────────────────────────────────────────
export const Z = {
  floor: 0,      // suelo decorativo
  board: 10,     // cartas en el campo
  hud: 20,       // barra central (descartes, menús de información)
  hand: 40,      // mano en abanico (por encima del tablero)
  dim: 45,       // velo que atenúa el fondo con el menú de acciones abierto
  menu: 50,      // menú «araña» de acciones
  panel: 60,     // paneles de información (registro, tipos, opciones, descartes)
  preview: 70,   // zoom de carta al pasar el ratón (no captura clics)
  confirm: 80,   // diálogo de confirmación
  winner: 85,    // fin de partida
  toss: 86,      // cara o cruz inicial (antes de empezar la batalla)
  turnClock: 87, // cuenta atrás del turno y aviso de auto-paso (no captura clics)
  presence: 88,  // avisos de conexión e inactividad (cuenta atrás en rojo; no captura clics)
  toast: 90,     // avisos
  tutorial: 95,  // tutoriales (por encima de TODO: bloquean la pantalla salvo el hueco señalado)
}
