# Card Battle
1. Copia tus PNG (mismos nombres de archivo, todas juntas) en `src/card_imgs/`. Comprueba nombres: `npm run check:cards`
2. `npm install && npm run dev`  (el relé online va incluido en el servidor de desarrollo) · Pruebas: `npm test` (necesita Node ≥ 22.5 por `node:sqlite`)

## Bloque 2 — Reloj de turno, auto-paso y fogonazo de eficacia

- **Reloj** (`engine/turn.js`, `hooks/useTurnTimer.js`, `ui/TurnTimer.jsx`; PC y móvil, IA y online): 30 s sin hacer nada → 10 s de cuenta atrás roja → pasa el turno (se pierden las acciones extra). Con una carta caída pendiente entra la del banquillo con más vida. Tiempos en `TURN`.
  - Reinician el reloj: clic/toque, tecla, rueda (también abrir el menú, inspeccionar o mirar paneles; no comprometen jugada). Mover el ratón no.
  - Se congela con el tutorial abierto, animaciones, cara o cruz, red caída o rival desconectado y, solo contra la IA, con la pestaña oculta.
- **Sin jugadas** (ni atacar/defender, ni cambiar, ni objeto): pasa solo a los 0,9 s.
- **Sin doble pase**: solo decide el cliente dueño del turno y la orden lleva `state.turnSeq`; una repetida o atrasada se ignora. Las órdenes `auto` no cuentan como actividad para el abandono de 60 s. El rival recibe la cuenta atrás por el relé (`{t:'clock'}`, informativo).
- **Fogonazo** (`ui/efficacyFlash.jsx`, colores en `data/efficacy.js`): amarillo = ventaja, azul = desventaja, en las dos cartas, al anunciar el enfrentamiento y en cada golpe. Dura 1,2 s y no captura clics.
- Pruebas: `turnclock.test.jsx`. En `MODE=test` el reloj está apagado salvo `session.clock`.
- **Al desplegar**: todos los jugadores deben recargar (un cliente antiguo no entiende `TIMEOUT`).

## Novedades v27 — Cara o cruz, reconexión sin cancelar, inactividad, tutorial del Rogue y base de sonido

- **Cara o cruz** (`ui/coin.js`, `ui/CoinToss.jsx`, `state.first`): antes de cada batalla (IA, Campaña, Rogue, online, torneo) una moneda decide quién abre. Tú eres CARA y el rival CRUZ. Lo sortea quien crea la partida (la IA: tu cliente; online: el anfitrión) y viaja en el estado inicial, así ambos ven la misma moneda. `initialState(decks, { first })`; `mirror` intercambia `first`. Se desactiva en pruebas (`MODE=test`); `session.coin` o la opción `coin` de `useGameEngine` lo fuerzan.
- **Reconexión: una desconexión ya no cancela la partida** (`server/relay.js`, `net/*`, `useGameEngine`). Pantalla apagada, navegador minimizado, red caída o **recarga**: el socket se cierra pero la sala sigue; el rival ve «se ha desconectado» (`peer_away`). Al volver a iniciar sesión el servidor te devuelve a tu partida (`rejoined`: mazos, rival, copia). Solo se cancela si alguien **se retira** (`leave`: «Rendirse») o por inactividad.
  - **Recuperar el estado**: el otro jugador es el respaldo. Tras reconectar, cada cliente manda `{t:'sync', seq}`; el que va por delante (o igual) contesta con `init`. Tras una **recarga** el cliente nace sin estado (`resume`) y pide `sync` con seq −1. Si los **dos** pierden el estado a la vez, tras 4 s se usa la copia que el anfitrión sube al servidor (`snap`) tras cada acción. **Límite conocido**: esa copia y las salas viven en memoria del servidor; si el servidor se reinicia, las partidas en curso se pierden (como antes).
- **Inactividad** (`PVP_IDLE` en `server/config.js`: 60 s, aviso los últimos 10 s; `net/usePresence.js`, `ui/PresenceBanner.jsx`): cuenta como actividad tocar/mover/teclear (el cliente avisa al servidor, máx. 1 vez cada 1,5 s) y también **esperar visible** a que el rival juegue (para que no pierdas porque el rival piense). Pantalla minimizada/suspendida sin tocar nada = inactivo. En los últimos 10 s los **dos** ven una cuenta atrás **en rojo** (con pitido); un toque la apaga. Si llega a 0, pierde el inactivo; si lo estaban los dos, no hay ganador. Pantalla final «Tu rival estaba inactivo» / «Perdiste por inactividad».
- **Tutorial del Rogue** (`[rogue]` en `tutoriales.txt`, id `rogue`): la pantalla de inicio ya no usa tarjetas con aspecto de botones de selección; ahora son título + botón y las reglas las cuentan Mario y Gonzalo la primera vez (PC y móvil).
- **Base de sonido** (`src/audio/`, ver `src/audio/LEEME.txt`): motor Web Audio (`audio.js`), listado (`sounds.js`), hook de combate (`useBattleAudio.js`, usado por PC y móvil) y ajustes por cuenta (`profile.state.audio`, deslizadores en Opciones; botón 🔊 en la cabecera de PC). Incluye **todo lo pedido**: música de pelea en bucle, música tensa con poca vida (se funden sin perder el compás), sonidos de cartas, ataque/golpe (también «muy eficaz»/«resistido»)/defensa/habilidades (genérica + una por tipo), curación y estados, muerte, victoria/derrota y **objetos por categoría** (`ITEM_SOUND`; un test falla si añades un objeto sin categoría). Los 34 `.wav` son **placeholders sintetizados** (`npm run sounds`, determinista): para usar uno real suelta un archivo con el mismo nombre (mp3 > ogg > wav) en `src/audio/files/`. Se suspende con la pestaña oculta.
- **v27.2 · Música experimental**: interruptor «🧪 Música experimental» en Opciones del combate (PC y móvil; se guarda en la cuenta). Con él activo suena `music_experimental.mp3` («High-Score Run») en lugar de la música de pelea y de la tensa; se puede cambiar en pleno combate y solo se descarga si está activa. Pruebas: `expmusic.ui.test.jsx` y el bloque «música experimental» de `audio.test.js`.
- Pruebas nuevas: `reconnect.test.jsx` (moneda, reconexión contra servidor real, inactividad) y `audio.test.js`. Los 3 fallos que ya tenía la suite (textos «Aún no implementado» y progreso de Campaña) siguen igual.

## Novedades v23 — Estado en la base de datos, torneos, legendarias y UI

- **Persistencia**: en `localStorage` **solo vive el token de sesión**. Mazo del constructor, progreso de Campaña, partida y mejor piso de Rogue y skins se guardan por cuenta en SQLite (tabla `user_state`, `store.setState`) y llegan en `profile.state`. El cliente escribe con `client.saveState(clave, valor)` (optimista, el servidor valida con `src/data/userState.js`; mensaje `state_set`). Claves: `deck`, `rogue_save`, `rogue_best`, `survival_progress`, `skins`. **Migración**: al entrar, `ServerClient` sube a la cuenta las claves antiguas del navegador (si la base aún no las tiene) y las borra. Un test (`tournament.test.js`) falla si otro archivo usa `localStorage`. (`sessionStorage` solo se usa para el forzado `?m=1`/`?pc=1` de la interfaz.)
- **Casino**: `FitStage` mide el contenido de la mesa y lo escala (nunca lo agranda, mínimo ×0,4) para que quepa SIEMPRE en el viewport sin scroll ni cortes; la raíz es `fixed inset-0`.
- **Tutoriales**: en las páginas con conversación (≥ 2 personajes distintos) se pintan los dos retratos, uno a cada lado (el primero en hablar a la izquierda, el segundo a la derecha; el que no habla se atenúa). Una sola voz mantiene el diseño anterior.
- **Legendarias**: `LegendaryReveal` reescrita para rendimiento (solo `transform`/`opacity`, bucles en CSS, una capa de rayos más pequeña sin máscara, sin `box-shadow`/`filter`/`mix-blend-mode` animados, menos partículas; las ilustraciones se precargan al abrir el sobre). **Apertura masiva**: la tienda permite «Abrir de golpe ×1/×5/×10» (`shop_buy` con `qty`, máx. `BULK_MAX`); a partir de `REVEAL.BULK_FROM` cartas el ritmo es rápido y una legendaria **interrumpe** el flujo con su animación completa (también con «Saltar») antes de seguir.
- **Skins**: en el constructor de mazos (PC y móvil) cada carta con legendaria poseída muestra «★ Usar skin»; se guarda en `state.skins` y la ilustración se aplica a tus cartas en combate (solo imagen).
- **Torneos** (`server/tournaments.js`, `src/data/tournament.js`, `src/tournament/Tournament.jsx`; botón «Torneo» en Online): cuadros eliminatorios con tamaño potencia de 2 (Fase 1 → … → Semifinales → Final), todo persistido (`tournaments`, `tournament_players`, `tournament_matches`; se recuperan al reiniciar).
  - **Casual**: sala pública de 8; arranca sola al llenarse (si no se llena, no empieza).
  - **Oficial (admin)**: el admin crea la sala; al pulsar «Empezar» se aleatorizan posiciones y los huecos hasta la siguiente potencia de 2 se rellenan con **bots de IA**. Admins: `ADMIN_SLUGS=ana,carlos npm start`.
  - **Privado con código**: genera un código de 4 caracteres (mismo formato que las partidas por código); el creador elige tamaño (4/8/16) y si se rellena con bots (opción configurable; sin bots hace falta nº de jugadores potencia de 2).
  - **Partidas**: humano vs humano → el servidor abre la sala cuando ambos pulsan «Jugar»; humano vs bot → juegas contra la IA (dificultad sube por fase) y el cliente informa (`tour_report`; mismo límite conocido que el PvE); bot vs bot → simulado en el servidor. Plazos en `TOURNAMENT` (90 s para pulsar «Jugar» o pierdes; 25 min máx. por partida). Premios finales: `TOURNAMENT.PRIZE`.
- Pruebas nuevas: `tournament.test.js` (estado, compra masiva, cuadros, casual/admin/privado, plazos, regla de `localStorage`) y `tournament.ws.test.js` (sala humano–humano por WebSocket). Los tests de interfaz usan `fakeClient({ state })`/`seed.state` en vez de `localStorage`.

## Novedades v20 — SQLite, tutoriales, Casino de Ian, legendarias

- **Base de datos SQLite** (`server/store.js`, módulo integrado `node:sqlite`, sin dependencias nativas). Archivo `data/game.sqlite` (`DATA_FILE` para cambiarlo), modo WAL, **cada cambio se guarda al instante** (`store.save(user)`). Tablas: `users, tokens, album, campaign, rogue_floors, tutorials, legendaries, casino_log, meta`. **Migración automática**: si junto al `.sqlite` existe el antiguo `data/db.json` y la base está vacía, se importa una vez (mismo secreto: los tokens siguen valiendo) y se renombra a `db.json.migrated`.
- **Revisión de hardcodeados**: el mínimo de personajes (`${8}` en el servidor y textos de los menús) sale ya de `MIN_CHARS`; los pisos/jefes del texto del Rogue salen de `FLOORS`/`BOSSES`; ruta de la BD y puerto por defecto en `server/config.js`; **bug corregido**: el regalo de bienvenida usaba `!c.alt` (campo inexistente) y podía repartir ilustraciones alternativas como «personajes distintos»; ahora `c.base === c.id`. Un fallo en un manejador del servidor ya no deja la petición colgada (responde `server_error`). Pendiente conocido: `ROGUE_FLOORS` (config) y `FLOORS` (data/rogue.js) siguen siendo dos constantes (rogue.js importa imágenes y no carga en Node puro); `server.test.js` vigila que coincidan.
- **Tutoriales** — **todo el texto vive en UN archivo editable: `src/tutorial/tutoriales.txt`** (formato y listas de páginas/puntos explicados en su cabecera; no hace falta programar). Sintaxis: `[pagina]` abre una pantalla y cada línea es `persona: lo que dice` o `persona: lo que dice -> punto` (el punto es la zona que se ilumina). Los personajes se definen en `[personajes]` (`clave | nombre | id de carta | emoji`). Un error de escritura no rompe el juego: esa línea se ignora, se avisa en consola y `npm test` lo señala con su nº de línea.
  - **Reparto**: menú y tienda → Iván (carta `09`) · constructor de mazos → Carlos (`27`) · **partida** → Gonzalo (`56-1`) y Mario (`57-1`), saltan la primera vez que entras en cualquier partida (PC y móvil) · casino y sus tres mesas → Ian (`19`). **Nadie hace preguntas.**
  - **Capa superficial**: el motor (`Tutorial.jsx`) pinta en un portal sobre `<body>` y solo **lee** la posición del elemento señalado: no hace scroll, no oscurece, no cambia estilos y no deforma la página. El punto se marca con un **borde que brilla** (pulsa; respeta «reducir movimiento»). Una capa transparente absorbe los clics (cada clic solo avanza el diálogo; clic mientras escribe = completa el texto; Esc/«Saltar tutorial» lo cierra). Si el punto está fuera de pantalla o no existe simplemente no se dibuja marcador.
  - Saltan la **primera vez** que se abre cada página (menú, constructor, partida, tienda, casino y mesas); el servidor guarda qué ha visto cada cuenta (`profile.tutorials`, `tutorial_seen`/`tutorial_reset`). Retratos: la imagen de la carta del personaje, o `src/tutorial_imgs/<clave>.png` si existe, o su emoji.
  - **Cambiar un texto / reasignar quién habla / apuntar a otro punto**: solo se edita `tutoriales.txt`. **Página nueva**: añade `[id]` en el txt **y** el id en `data/tutorialIds.js` **y** `<TutorialGate id="…" />` en la pantalla (una prueba vigila que txt e ids coincidan). **Punto nuevo**: `data-tut="nombre"` en el elemento y úsalo tras `->`. Puntos de partida: `game-turn`, `game-hint`, `game-rival`, `game-mine`, `game-hand`, `game-info`.
- **El casino de Ian** (`src/casino/Casino.jsx`, un componente para PC y móvil; el menú solo muestra un botón 🎡 sin texto). El **servidor es la autoridad** (`server/casino.js`: descuenta, sortea con `crypto.randomInt`, paga y registra en `casino_log`); cifras en `src/data/casino.js`: apuesta 5–500 (1 500 por tirada de ruleta), fichas 5/10/25/100.
  - **Ruleta europea**: 37 casillas, rueda animada, tapete con plenos (35:1), docenas/columnas (2:1) y simples (1:1); varias apuestas por giro. Test: ventaja de la casa exacta 1/37 en todos los tipos.
  - **Apuestas**: dos personajes del catálogo, cada uno con una IA de estilo distinto (agresiva/equilibrada/cautelosa). El duelo (`data/duel.js`) se simula en el servidor; las **cuotas salen de simular 400 duelos** (con margen del 6 %, límites 1:1.05–1:25) y se descartan emparejamientos desequilibrados (<7 %/>93 %) para que la casa nunca pierda a largo plazo. El cliente reproduce el combate golpe a golpe.
  - **Blackjack**: 6 mazos (barajados cada mano), dealer se planta en 17, blackjack 3:2, doblar con 9–11, carta oculta del dealer **nunca enviada al cliente** hasta el final; si te desconectas la mano se resuelve plantándote. Sin dividir ni seguro.
  - Para no destripar resultados, el saldo mostrado se congela durante cada animación.
- **Legendarias** (`src/data/legendary.js`, sprites en `src/legendary_imgs/`, ver su `LEEME.txt`): un sprite único «camuflado» en una carta normal (`base`). Al salir esa carta en un sobre hay `LEGENDARY.CHANCE` (5 %) de que sea la legendaria → **evento** (`LegendaryReveal.jsx`: destello, rayos divinos giratorios, haz de luz, partículas y carta con brillo, todo CSS/framer-motion). En el álbum cuenta como la carta normal; la cuenta anota la legendaria (`legendaries`). Ejemplo incluido: `leg_01.svg` camuflada en la carta `01`.
- Pruebas nuevas: `casino.test.js` (servidor, SQLite, migración, legendarias, tutoriales) y `casino.ui.test.jsx`. **Nota**: sin los PNG de `card_imgs/` casi toda la suite de interfaz falla ya en la v19 (no hay personajes); pruébala con tus imágenes.


## Novedades v19 — Tienda, cola de acción, economía

- **Tienda** (`components/ProfileBar.jsx → ShopModal` en PC, `mobile/MProfile.jsx → MShop` en móvil; rejilla común `components/ShopGrid.jsx`). El botón de la barra ya no gasta monedas: abre una pantalla con los productos en **grid**, el **precio de cada uno** y un **hueco de imagen** reservado (hoy un emoji; basta con rellenar `image` en el producto de `src/data/shop.js`). Catálogo: 🃏 carta aleatoria (20) · 🎴 sobre (100) · 🧑‍🎤 sobre de personajes (100) · 🎒 sobre de objetos (100). Para un producto nuevo: una fila en `SHOP`. El servidor manda el catálogo en `profile.shop` y cobra por `id` (`shop_buy`); `buy_pack` sigue existiendo por compatibilidad.
- **Apertura con revelado progresivo** (`components/PackReveal.jsx`, compartida PC/móvil): las cartas se descubren **una a una** (ritmo en `REVEAL`, tocar la carta acelera) y un botón **«Saltar ⏭»** grande lleva directo al **resumen**, que agrupa duplicados con **`xN`** y marca las nuevas.
- **Cartas sin rarezas**: en los sobres cada carta del producto tiene exactamente la misma probabilidad (1/N, sorteo en el servidor, test χ²). Se eliminó `rarityOf` de las cartas y la «última carta siempre rara». (Las rarezas de **Forja y Santuario** del Rogue son otro sistema —ofertas, no cartas— y no se tocan.)
- **Bufos en combates normales** (`components/CombatStats.jsx`): el lenguaje visual del Rogue llega al combate. Bajo cada carta hay una **pastilla ⚔ de ataque REAL** (base + mejoras + estados, verde/rojo frente a la carta impresa, late y suelta un «+3 ⚔» flotante al cambiar); el **zoom de PC** y el **inspector móvil** muestran ATK/vida reales y una **lista de MEJORAS y ESTADOS** con icono, valor, nombre, explicación y turnos (el zoom reserva alto para que la lista nunca recorte la carta). Las insignias junto a la carta siguen igual.
- **Inspección por pulsación larga (móvil)** (`mobile/ui/hold.jsx`): mantener pulsada una carta —tuya, objeto, rival, guardián o de los paneles— la muestra a **pantalla completa hasta soltar**. Si el dedo se mueve o scrollea, se cancela; el «clic» posterior se traga; las cartas secretas del rival nunca se amplían. `HOLD_MS = 380`.
- **Cola / preselección de acción** (`engine/queue.js` + `useGameEngine`): fuera de tu momento (turno rival o animación en curso, p. ej. con 2 acciones seguidas) puedes pulsar tu carta y elegir; queda **«⏳ En cola»** (etiqueta sobre la carta y en el menú) y se **ejecuta sola** en cuanto el motor te da la mano. Si reabres el menú puedes **cambiarla o quitarla**. Antes de ejecutar se **revalida** (si el rival te aturdió, etc., se descarta con aviso). **Margen de bloqueo `QUEUE_LOCK_MS = 250 ms`**: en los últimos 250 ms antes de ejecutarse ya no se puede cambiar ni cancelar (🔒 FIJADA); guardar una acción cuando no había ninguna sigue permitido. Se eligió 250 ms porque un clic humano tarda ~100–200 ms en llegar y React 1–2 fotogramas, y online la instrucción viaja por la red al ejecutarse; es menor que la animación más corta (600 ms) para no recortar la sensación de poder corregirte. Se cambia en esa constante o con `useGameEngine({ lockMs })`. El menú del rival ya no se cierra cuando anima la IA/rival.
- **Recompensa fija contra la IA**: victoria = **10 / 20 / 30 / 40 / 50** monedas según Torpe / Básica / Normal / Lista / Maestra (`AI_REWARD`); perder no paga. Se ve en el selector de dificultad. El cliente envía `tier` en `fight_start` (el servidor lo valida).

### Economía (`npm run economy` imprime esta tabla desde `server/config.js`)
Referencia: catálogo de **80 cartas distintas**, **20 🪙 por carta aleatoria**, **100 🪙 por sobre de 5** (sin descuento). Completar N cartas al azar cuesta de media N·H(N) tiradas: **≈ 397 cartas ≈ 7 940 🪙** para N = 80. Objetivo: ~15 h de juego normal (≈ 8–10 🪙/min) más los premios únicos. *Nota:* el catálogo real tiene hoy **94 ids** (44 personajes + 14 ilustraciones alternativas + 36 objetos; las 80 «distintas» = sin alternativas), que costaría ≈ 9 640 🪙; todo se calcula desde `ALL_CARDS`, así que se ajusta solo.

| Modo | Fórmula | Monedas | Cobro |
|---|---|---|---|
| Online · victoria | 40 + 2/min (tope 10 min) | 42–60 | cada partida |
| Online · derrota | ⅓ de la victoria | 14–20 | cada partida |
| IA suelta | fijo por dificultad, solo ganando | 10 · 20 · 30 · 40 · 50 | cada victoria |
| Campaña (10) | 15 + 10·nivel; último 200 | 15…95, 200 (Σ 695) | 1 vez por nivel |
| Rogue (15) | 5 + 3·piso; jefes ×2 | 8…100 (Σ 540) | 1 vez por piso y run |

Equivalencias: 1 sobre ≈ 4 victorias vs IA Normal ≈ 2 online de 5 min · campaña completa = 7 sobres (35 cartas) · run completa = 5,4 sobres · tras campaña + 3 runs faltan ≈ 5 600 🪙 ≈ 155 partidas online de 5 min (≈ 13 h) para la colección de 80. Todo ajustable en `server/config.js`.

**Límites conocidos**: el motor corre en el cliente, así que `tier`/`won` de un combate contra la IA no se pueden comprobar (el servidor solo valida sesión, duración mínima y cobro único). Pruebas nuevas: `queue.test.jsx`, y ampliadas `server.test.js`, `accounts.ui.test.jsx`, `mobile.test.jsx`, `features.test.jsx`.

## Versión móvil 0.15m

Dos interfaces **independientes** sobre el mismo motor. `src/main.jsx` elige una sola vez al arrancar:

| | PC | Móvil |
|---|---|---|
| Se carga cuando… | escritorio, o `?pc=1` | pantalla táctil de ≤ 820 px, o `?m=1` |
| Código | `src/App.jsx` + `src/components/*` (sin cambios) | `src/mobile/*` |
| Comparten | `engine/`, `data/`, `rogue/`, `net/`, `hooks/useGameEngine.js` y efectos visuales sueltos (`Effects.jsx`, `Card.jsx`, `CardBack.jsx`, `TypeTriangle.jsx`) | |

`?m=1` / `?pc=1` se recuerdan en la pestaña (sessionStorage): úsalos para probar el móvil desde el ordenador (F12 → modo móvil) o forzar PC en una tablet. Un test (`mobile.test.jsx › aislamiento`) falla si un archivo móvil importa una pantalla de PC o al revés.

**Qué cambia en móvil (vertical, a una mano):**
- **Combate**: tocar *tu carta* despliega una hoja con las 4 acciones en rejilla (Atacar rojo) y la habilidad con forma hexagonal; tocar *cualquier carta* la abre en grande (lo que en PC es el hover; tocar la imagen = pantalla completa). La mano es una tira desplazable con cartas completas; tocar una abre el inspector con el botón «Usar» / «Cambiar a». En modo selección (Objeto/Cambiar) tocar una carta elegible la juega directamente: los objetos nunca piden confirmación.
- Bufos/estados: insignias a la derecha de la carta; tocar una explica; en el inspector se listan todas en columna.
- Marcadores de bajas/mazo/descartes en las columnas laterales de cada campo (sin barra superior); *Menú* (mazo rival, registro, tipos, descartes, opciones) y **Rendirse** siempre visibles en la cabecera.
- **Campaña**: camino vertical; las líneas se generan midiendo los nodos (`ui/mapPaths.js`); 2.º toque en un nivel = combatir.
- **Rogue**: opciones a todo el ancho, forja en 3 pasos, mazo en hoja inferior, botones de acción fijos abajo, rareza con su probabilidad.
- **Constructor de mazo**: cuadrícula de 3 columnas con «−» e «i» siempre visibles y carga perezosa de imágenes.
- Hojas inferiores que se cierran con el velo, ✕, arrastrando el asa hacia abajo o con el botón *Atrás* del móvil (sin salir de la web a mitad de partida).
- Sin perspectiva 3D en el suelo, sin precarga masiva de las ~90 imágenes y sin animaciones infinitas (batería y fluidez). Bloqueo a vertical: en horizontal se muestra «Gira el móvil».

No incluido en 0.15m (a propósito): arrastrar y soltar / reordenar la mano (sustituido por toques) y atajos de teclado.

**Móvil + cuentas (merge v17):** la versión móvil usa el mismo servidor y la misma cuenta que PC, con pantallas propias en `src/mobile/`: `MAuth.jsx` (entrar con 4 emojis · crear cuenta · código de bienvenida), `MProfile.jsx` (nombre, monedas, 🎴 sobre con cartas que se giran al tocar, ver mi código, cerrar sesión), álbum en el constructor (`MDeckBuilder`: «Tienes N», «NO CONSEGUIDA», filtros), partidas online por el servidor (`connect(client, …)` con mazo validado contra el álbum) y recompensas de monedas al acabar cada combate (`MGame`). `MobileApp` acepta `client` como `App` (las pruebas inyectan uno falso).


## Novedades v17 — Cuentas, álbum, monedas y sobres
- **Cuentas** (v26: usuario + contraseña): al abrir la web hay que entrar. **Crear cuenta** pide usuario y contraseña (6–64 caracteres, repetida). El usuario se **respeta en pantalla tal como se escribe** («José  Núñez» → «José Núñez», columna `users.display`) y por dentro se guarda como **clave** sin acentos, sin mayúsculas y con «_» en vez de espacios (`jose_nunez`, ver `userKey` en `src/data/account.js`); dos escrituras con la misma clave son la misma cuenta, y al entrar da igual cómo se escriba. La contraseña se guarda con **scrypt + sal por cuenta** (`users.pass`, nunca en claro) y se compara en tiempo constante; un usuario inexistente y una contraseña mala dan el mismo error. Al entrar, el servidor abre una **sesión** (token aleatorio de 48 hex, solo su HMAC en `tokens`) que el navegador guarda en `localStorage` y se invalida al cerrar sesión; los intentos fallidos se limitan por IP. **Cuentas antiguas** (código de 4 emojis, sin contraseña): siguen entrando con su código, pero `profile.legacy` las obliga a elegir usuario y contraseña (`claim`; renombra la clave en todas las tablas, conserva todo y anula el código viejo). Mensajes: `register`, `login`, `resume`, `claim`, `logout`.
- **Álbum**: cada cuenta tiene `{ idCarta: cantidad }` (lo que no aparece = 0). Cada cuenta nueva recibe de regalo 10 personajes y 4 objetos (`STARTER` en `server/config.js`) porque hacen falta ≥ 8 personajes para jugar. El **Constructor de mazo** solo deja añadir lo que tienes (con «Tienes N», siluetas «No conseguida» y filtros Conseguidas/Faltan) y el **mazo aleatorio** sale de tu álbum. **Rogue** y **Campaña (enemigos)** no usan el álbum. El mazo guardado se recuerda por cuenta en el navegador.
- **Monedas** (todo en `server/config.js`):
  - Online: ganador = minutos de partida (mín. 1, tope 30); perdedor = un tercio redondeado a la baja. Menos de 30 s = sin monedas. El servidor mide el tiempo y **cruza el resultado que informa cada cliente**; si no coinciden, nadie cobra. Quien se marcha en plena partida pierde.
  - Campaña: 100 por nivel, 300 el último, **solo la primera vez** que se supera cada nivel (`CAMPAIGN.REPEAT = true` para cobrar siempre).
  - Rogue: `10·piso + 10` (15 en el piso 1 → 160 en el 15), **jefes ×2**; cada piso de cada run se cobra una vez.
  - Combate suelto contra la IA: misma fórmula que online (minutos si ganas, un tercio si pierdes).
  - Las monedas aparecen bajo el título al terminar la partida.
- **Sobres**: 100 monedas, botón «🎴 Sobre» en la barra de la pantalla principal → pop-up con 5 cartas que se giran (aura por rareza, sello «¡NUEVA!»). Las cartas se sortean **en el servidor**; la última es siempre un personaje raro o mejor. Rareza según el rango de la carta (`rarityOf` en `data/cardRows.js`) y probabilidades en `PACK`.
- **Arquitectura cliente-servidor**: una sola conexión WebSocket por pestaña (`net/server.js`, con reconexión y re-login automáticos). El servidor (`server/relay.js`) gestiona cuentas, salas y economía; **valida el mazo de cada jugador contra su álbum y reparte ambos mazos** al empezar (se acabó el intercambio de mazos entre clientes). Las partidas siguen siendo instrucciones entre clientes (motor determinista, cada cliente carga sus recursos). Las cuentas se guardan en `data/db.json` (`DATA_FILE` para cambiar la ruta); sustituir `server/store.js` por SQLite/Postgres es directo.
- **Límites conocidos**: el motor corre en los clientes, así que un cliente trucado podría mentir sobre el resultado de un combate contra la IA (el servidor solo comprueba sesión, duración mínima y cobro único). Online se cruzan los dos informes. Para blindarlo del todo habría que ejecutar el motor en el servidor. El token no se puede recuperar si se pierde.
- Archivos: `server/{config,store,accounts,packs,relay}.js`, `src/net/{server,connection,useServer}.js`, `src/data/{account,cardRows,deckRules}.js`, `components/{AuthScreen,ProfileBar}.jsx`. Pruebas nuevas: `server.test.js`, `accounts.ui.test.jsx` (más las reescritas de online/mazo).

## Novedades v16 — Online por instrucciones
- **Bug del invitado (pantalla de fondo sin tablero)**: no era la red. `App.jsx` tenía un hook (`useMemo`) DETRÁS del `return` de «Sincronizando partida…»; el invitado renderiza primero sin estado y, al llegar este, React reventaba («Rendered more hooks…»). El anfitrión nunca lo notaba porque nace ya sincronizado. Ahora todos los hooks van antes del `return`.
- **Arquitectura**: el servidor (`server/relay.js`) es un relé tonto de WebSockets. Cada cliente carga sus propios recursos (las imágenes salen de los ids de carta en local) y ejecuta el MISMO motor determinista (lockstep). Ya NO se mandan estados por red; solo instrucciones: `act {n, action:{type, uid, guardUid, rand[], key}}`, `flag`, `sum {n, h}` (huella para detectar desincronías), y un único `init` de reparto (host→invitado). Quien actúa pone las tiradas de azar (`rand`) para que ambos resuelvan igual. Si una huella no coincide, el invitado pide `resync` y el anfitrión reenvía el estado completo.
- Cada cliente tiene los datos de ambos mazos (la interfaz sigue ocultando mano y objetos del rival). Consecuencia: un cliente manipulado podría leerlos; si algún día importa, habría que pasar a un servidor autoritativo.
- Código: `hooks/useGameEngine.js` (protocolo), `engine/view.js` (`mirror`, `hashState`). Pruebas: `online.lockstep.test.jsx` (simetría del motor en 80 partidas y dos clientes reales por un relé real) y `net.integration.test.jsx` (dos aplicaciones completas por «Partida rápida»).

## Novedades v15
- **Rogue**: los hover ya no se cortan por arriba (más margen en el área desplazable y en la tira del mazo); el ✓ de selección va dentro de la carta; los botones principales deshabilitados ya no son grises ilegibles (fondo oscuro + texto claro).
- **Rarezas con probabilidad real** (`RARITY` en `data/rogue.js`): Común 50 % · Rara 30 % · Épica 15 % · Legendaria 5 %. La Forja y el Santuario sortean con esos pesos (`pickWeighted`) y cada opción muestra «Rara · 30 %».
- **No puede sin su novio** (rehecha): exige ≥ 1 personaje en la mano. Ese personaje sale al campo como **protector** (`player.guardUid`): recibe TODOS los golpes dirigidos a tu carta con **+3 de daño por golpe**, tú tienes **2 acciones por turno**, y si cae cuenta como baja para el rival y sigues con la defendida. Con varios personajes en la mano se elige cuál sale. Código: `engine/index.js → guardedStrike`, `items.js`.
- **Objetos sin confirmación** en cualquier combate (arrastrar o elegir de la mano los lanza directamente); el cambio de personaje sí confirma.
- **Mazo rival**: muestra todas las cartas de su mazo (personajes y objetos), sin decir cuáles están en mano o por robar; solo marca ACTIVA / CAÍDA / DESCARTADA / USADO. También en la presentación de cada piso de Rogue.
- **Campaña**: el marcador del rival pone solo «Nivel N» con las bajas dentro del recuadro; pulsar dos veces un nivel abre el combate.
- **Rendirse** visible en la cabecera del combate (con confirmación).
- **Segunda oportunidad**: arreglado el aviso que se quedaba clavado (el temporizador del banner se cancelaba al cambiar el estado) y el efecto dorado se retira solo a los ~2 s.

## Novedades v14
- **Menús**: inicio → **Modo individual** (Campaña · Rogue · Combate contra la IA con selector de dificultad) y **Online** (Partida por código · **Partida rápida** · Torneo «Aún no implementado»). Al volver de una partida se reabre el submenú en el que estabas.
- **Partida rápida**: el relé (`server/relay.js`) mantiene una cola; el 2.º jugador que pulsa «Partida rápida» se empareja con el 1.º (que es anfitrión) en una sala con código generado. Cancelar saca de la cola. Mensajes nuevos: `quick`, `queued`, `cancel`.
- **Campaña — líneas procedurales**: ya no hay coordenadas del SVG a mano. `SurvivalMap` mide el centro y radio reales de cada nivel (`offsetLeft/Top`, sin verse afectado por animaciones) y `ui/mapPaths.js → buildPaths` une cada nivel i con el i+1 por el borde de los círculos; se recalcula con `resize`/`ResizeObserver`, así que el zoom del navegador no las desalinea.
- **Mazo rival**: botón «👁 Mazo rival» en combate (Campaña/Rogue: plantilla completa de personajes; IA suelta/online: solo lo público; los objetos sin usar siempre secretos) y en la presentación de cada piso de Rogue.
- **Zoom máximo en combate**: `PreviewProvider size="max"` → la carta ocupa todo el alto libre de la pantalla.
- **Bufos permanentes + cuadrícula**: Forja y Santuario dejan bufos visibles en la carta (`card.boons`, `data/rogue.js`). `StatusBadges` los coloca en una rejilla CSS automática que abre columna nueva al llegar al alto de la carta.
- **Rogue rediseñado**: miniaturas con luz de tipo, pastillas de ATK/HP reales (verde/rojo vs. la carta base), mejoras en rejilla con tooltip, tira de mazo compacta; opciones con medallón y marco dorado para legendarias. **Selección animada**: elevación con rebote, anillo expansivo, destellos y sello ✓; las demás opciones se apagan.
- **Forjas nuevas**: Temple (+4 ATK −3 HP), Muralla (+10 HP −1 ATK), Maestría (+3/+6); poderes Sanguijuela, Espinas, Rabia, Impulso y ✨ Segunda oportunidad (legendaria, oferta rara desde el piso 6).
- **Reliquias nuevas (Santuario)**: Relevo fresco, Colmillos, Zarzas, Revancha, Fénix, y solo para ti Ojo de reclutador (4 opciones) y Yunque doble (2 mejoras por Forja).
- **Forja rival**: tras un combate, la Forja tiene una pestaña «Cartas del rival» (las que acabas de vencer): la que forjes se une a tu mazo con la mejora.
- **Enemigos que escalan**: reparten mejoras de Forja entre sus cartas según el piso (`ENEMY_FORGES` en `rogue/run.js`: 0 en pisos 1–2, hasta 11 en el 15), cartas de más rango y un «as» en los jefes; ✨ solo desde el piso 10. Se ven en su presentación y como bufos en combate. Siguen llevando UNA mejora de run anunciada.
- **✨ Segunda oportunidad (rediseñada)**: la primera vez que la carta fuese a caer **no es baja** (no suma al contador): renace con toda su vida y **+2 ATK** y vuelve a la **mano** (o a la **baraja** si hay más de 5 vivas en el banquillo); su dueño elige quién sale sin gastar turno. Si no hay nadie más, se queda en el campo curada. Animación propia (columna de luz dorada) y bufo dorado «Renacida». Código: `engine/combat.js → takeHit` y `engine/index.js → settleHit`.
- Pruebas nuevas en `src/features.test.jsx` (96 pruebas en total).

## Reglas
1 vs 1: una carta en el campo; tu **mano** son tus personajes vivos del banquillo (5 al empezar) y tienes **objetos** (3) aparte; el mazo mezcla personajes y objetos.
**Habilidad** (1 vez por carta): efecto que se activa ANTES de tu acción; no gasta turno. Algunas potencian tu próximo ataque, otras dan acciones extra.
En tu turno haces **1 acción**:
- **Atacar** — daño = ATK + bonos ± 2 por tipo (mín. 0).
- **Defender** — el próximo turno rival recibes la mitad del daño, redondeada a la baja.
- **Objeto** — usa uno de tus objetos (gasta la acción).
- **Cambiar** — solo si tu carta tiene **más de la mitad de vida**; la carta que sale se **descarta**. (Me voy al gym lo permite sin restricciones.)
Ventaja de tipo en triángulo: A vence a V, V vence a F, F vence a A → **+2** de daño si vences, **−2** si resistes.
Gana quien deje fuera de combate a 3 cartas rivales. Si te quedas sin personajes en la mano, sale otro del mazo automáticamente.

## Rogue (v1.0)
- **Menú**: ahora hay tres modalidades: **Campaña** (el antiguo Survival: 10 enemigos prefijados), **Rogue** y **Online**. Rogue tiene su propio mazo, no usa el del constructor.
- **Una run = 15 combates** (jefes en los pisos 5, 10 y 15). Empiezas eligiendo **1 de 3 personajes** (uno de cada tipo) y 2 objetos. El **piso 1 es un enemigo de UNA sola carta**, el 2 de una, luego 2, 3… hasta 10 en el último; la IA sube de grado (Torpe → Maestra). Los pisos 1–2 nunca te ponen un enemigo con ventaja de tipo sobre tu personaje inicial.
- **Tras cada combate eliges 1 de 3 estancias**: 🃏 Reclutamiento (1 de 3 personajes) · 🎁 Botín (1 de 3 objetos) · 🔨 Forja (+2 ATK, +6 HP, +1/+3, o un **poder**: Piel dura, Gafas de sol, Segunda oportunidad, Regeneración, Primer golpe; máx. 2 por carta) · 👯 Gemelos (duplica un personaje con sus mejoras) · 🔥 Purga (elimina una carta u objeto; nunca tu último personaje) · 🔄 Trueque (cambia un personaje por 1 de 3 de nivel parecido o superior) · ⛩️ Santuario (1 de 3 **mejoras de run**). Los primeros pisos siempre te ofrecen Reclutamiento. Todas piden confirmación y puedes salir sin elegir.
- **Mejoras de run** (`data/rogue.js → PERKS`): Filo (+1 ATK a todas) · Coraza (+3 HP) · Bruto (+2 ATK) · Blindaje (+5 HP) · Armadura (todas reciben −1 de daño) · Gafas de sol (todas amortiguan el primer golpe) · **Manos rápidas** (usar 2 objetos seguidos: el primero de cada turno no gasta la acción) · Cambio libre (cambiar sin el requisito de vida) · Estratega (la ventaja de tipo pasa a +3) · Trébol (primera moneda siempre cara) · Mochila (un objeto más en la mano).
- **Enemigos con mejora**: desde el piso 3 cada enemigo lleva **UNA** mejora (como máximo), más fuerte con el piso (tier 1 → 3; los jefes, un escalón más). Se **anuncia en la pantalla previa al combate** (recuadro ámbar) y se recuerda en *Opciones → Mejoras de este combate* y con su icono junto al nombre del rival.
- **Determinista**: el enemigo y las ofertas de cada piso salen de la semilla de la run (mismo piso = mismo enemigo; recargar no cambia las ofertas). La run se guarda tras cada decisión; si recargas en pleno combate, vuelves a su presentación.
- **Una vida**: si pierdes (o abandonas) la run termina. Se guarda tu mejor piso.
- Para ampliar: nuevo poder → `POWERS` · nueva mejora → `PERKS` (las de tipo `card` se aplican en `engine/team.js`; las de motor, en `engine/index.js`) · nueva estancia → `ROOMS` + pantalla en `components/RogueRooms.jsx` + función en `rogue/run.js` · dificultad por piso → tablas `ENEMY_CHARS / ENEMY_ITEMS / ENEMY_AI` en `rogue/run.js`.
- La IA de grado alto ya no se defiende en bucle cuando el rival le hace 0 de daño (freno anti-bucle).

## Ajustes de interfaz (v0.9)
- **Zoom de carta**: en partida sale SIEMPRE a la derecha (`PreviewProvider side="right"`). El constructor de mazo y el mapa usan `side="auto"` (al lado contrario de la carta). El panel ya no usa `AnimatePresence`: siempre pinta la carta actual y solo cambia su opacidad, así que al pasar rápido de una carta a otra no puede quedarse con el color/tipo de la anterior.
- **Reordenar la mano**: arrastra una carta y suéltala sobre otra posición de la mano (una barra azul marca dónde caerá). El orden se conserva; las cartas nuevas se añaden al final. Soltarla por encima de la mano sigue siendo jugarla en el campo.
- **Bufos y debufos**: iconos junto a la carta (verde = beneficio, rojo = penalización, azul = otro efecto) con el valor o los turnos que quedan; al pasar el ratón, globo con la explicación. Los datos viven en `STATUS_REGISTRY` (`engine/statusEffects.js`: `icon`, `kind`, `desc`, `tag`); al crear un estado nuevo rellena esos campos. El cambio de tipo también aparece como icono.
- **Aviso de objeto**: el nombre se muestra completo, más ancho que la carta y con salto de línea si es largo.

## Campaña (antes «Survival», v0.8)
- **Menú de inicio**: dos modalidades, **Survival** y **Online** (más el constructor de mazo). Ya no hay «partida rápida contra la IA»: Survival la sustituye.
- **Mapa de progresión**: 10 niveles en un camino. Superado ✓ · siguiente (late) · bloqueado 🔒. Puedes seleccionar cualquier nivel para ver a su enemigo (personajes con zoom al pasar el ratón, nº de objetos, dificultad de la IA) y repetir los ya superados. El progreso se guarda en el navegador («Reiniciar progreso» lo borra).
- **Enemigos prefijados**: el enemigo del nivel N es SIEMPRE el mismo (mismos personajes, mismo orden —sale primero el primero de la lista—, mismos objetos). Se define en `src/data/survival.js` (`LEVELS`: `team`, `items`, `deck`, `ai`).
- **Primeros niveles reducidos**: el nivel 1 tiene 1 personaje y el 2 tiene 2; un enemigo que no puede reponer su carta caída pierde, así que **basta con derrotar a 1 o 2 cartas**. Desde el nivel 4 tienen 3 o más y hacen falta 3 bajas.
- **IA por grados** (`engine/ai.js`, `TIERS`): 0 Torpe (se equivoca a menudo, relevo al azar) · 1 Básica · 2 Normal (la IA original) · 3 Lista (remata si puede, se cubre antes de un golpe letal, relevo por tipo y fuerza) · 4 Maestra (usa todo y cambia por ventaja de tipo casi siempre).
- Tu mazo en Survival es el del constructor (o aleatorio si no tienes). Al ganar: «Siguiente nivel» / «Volver al mapa»; al perder: «Reintentar». Dentro de un nivel, *Opciones → Abandonar nivel*.
- Para añadir un nivel: una fila más en `LEVELS` (ids = nombre de archivo sin `.png`). El mapa se recoloca solo.

## Constructor de mazo (v0.7)
- En el menú de inicio, debajo de los dos botones: **Constructor de mazo** → pop-up a pantalla completa. **Arriba**, las cartas que has elegido (clic = quitar una unidad); **debajo**, la colección con filtros (Todas · Personajes · Objetos · tipo · búsqueda). **Clic en una carta = añadir una unidad**; clics repetidos = más copias. Hover = zoom y descripción.
- Límites (`src/data/deck.js`): **mín. 8 personajes**, **máx. 40 cartas**, **máx. 3 unidades** por carta. Cada diseño alternativo («-1») cuenta como carta distinta.
- Reparto: se mezcla tu mazo; 5 personajes al banquillo y 3 objetos a la mano; el resto, al mazo. Con mazo propio **sí puede repetirse** un personaje (el mazo aleatorio sigue sin repetirlos).
- «Guardar y usar» lo guarda en el navegador (localStorage). Mazo vacío + guardar = volver al aleatorio. En el menú puedes alternar «Usar aleatorio / Usar el mío». Esc con cambios pide confirmación.
- **Online**: el invitado envía su mazo al conectar; el anfitrión (que ejecuta la partida) lo **valida** (ids conocidos, ≤3 copias, límites) y, si no es válido o no llega en 4 s, el rival juega con mazo aleatorio. En Survival el enemigo usa su mazo prefijado.

## Interfaz
- **Hover** sobre una carta visible → zoom + descripción, vida actual y estados. La mano y los objetos del rival son **secretos** (reverso, sin zoom); sus objetos se revelan al usarlos.
- Al caer, una carta se da la vuelta, queda tumbada y torcida en el campo, y al sacar la siguiente vuela a la **pila de descartes**. Los objetos usados también van a descartes.

## Dónde tocar
- `src/data/cards.js`        catálogo POR NOMBRE DE ARCHIVO: personajes (`ROWS`), variantes de diseño (`ALT_ROWS`) y objetos (`ITEM_ROWS`)
- `src/data/abilityInfo.js`  nombre y descripción de cada habilidad (panel de hover)
- `src/data/groups.js`       lista de personajes "de Zaidín" (**RELLENAR** para que funcione Zaidín power)
- `src/engine/abilities.js`  efectos de TODAS las habilidades (activas y pasivas)
- `src/engine/items.js`      efectos de TODOS los objetos (+ `equipment.js` para equipamiento acoplable)
- `src/engine/statusEffects.js` estados · `src/engine/combat.js` daño/pasivas · `src/engine/index.js` reglas del turno · `src/engine/ai.js` IA rival

## Interpretaciones (cámbialas en engine/)
- Habilidades de golpe (Furia rumana, Zaidín power, Como te la devuelva, Esta seguro que sube) ahora potencian tu **próximo ataque**. Modo seductor y Matecito terminan el turno al activarse («pierdes este turno»).
- Objetos: gastan una acción. Daño de objeto = fijo (ignora tipo, respeta invulnerable/reducciones). Estados «aturdido» permiten objetos; «sin acciones» no.
- Bomba de humo: invulnerable 1 turno + 2 acciones que solo pueden ser objetos. Multitasking: objeto + acción este turno y luego queda aturdido 1 turno.
- No puede sin su novio: protector con 6 HP (`PROTECTOR_HP`), +3 ATK y +1 acción/turno mientras viva.
- Chicos, que chapamos: el rival debe sacar otra carta (si no tiene, roba un personaje); «Hoy no puedo» no lo anula.
- Trébol de la suerte: fuerza **cara** en la siguiente moneda. Chupitos: el 3.º (6.º…) hace triple. Bocadillo: sin objetos el turno siguiente.
- Pañoleta del Pilar: interruptor «🧣» de la cabecera. Mojito de Iván: aturde a cualquier Iván activo (tuyo o rival).
- Alessandra «Me has dejado con palabras»: curación de +7 HP. Jorge «Esta seguro que sube»: 3 monedas, 3 caras = tu próximo ataque inflige 10 fijos; si no, −5 HP.
- Álvaro (brasa): interruptor «Llevo mechero». Alba (pilares): +5 ATK el 12 de octubre real. Hoy no puedo: solo lo comprueban los efectos que fuerzan salir del campo.
- Pérdidas de HP por habilidad (Paleta, Botella, Jorge) nunca dejan la carta en 0.

## Interfaz (v0.6)
- **Inicio**: dos botones (IA · online). Online pide un código de 4 caracteres: quien lo escribe primero crea la sala; el segundo entra.
- **Campo**: sin barras ni nada en medio; las dos cartas en juego ocupan todo el alto libre. El marcador de cada jugador (bajas, mazo, **descartes**; del rival solo recuentos) es una tarjeta pequeña en una esquina, y **Registro · Tipos · Opciones** están en la cabecera y abren su información en un panel (Esc cierra).
- **Mano en abanico** (personajes + objetos, cartas grandes). Hover: sube, se agranda y muestra la descripción.
- **Arrastrar y soltar**: arrastra una carta de la mano al campo (por encima de la mano). Objeto → se usa; personaje → cambia (se descarta el actual). Pide **confirmación** (Enter/Esc) salvo en el reemplazo forzado tras una baja. Mientras arrastras, tu carta muestra la zona de soltar; si no se puede (no es tu turno, estás lleno…) se ve el motivo en rojo.
- **Menú de acciones**: pulsa tu carta → 4 «patas de araña» (**Atacar en rojo** · Defender · Objeto · Cambiar) + hexágono de habilidad. El fondo se oscurece con un velo; pulsar el velo o Esc cierra. Atajos: A · D · O · C · H.

## Rendimiento (qué se hizo y cómo mantenerlo)
- Sin `filter`/`drop-shadow`/`backdrop-blur`/`blur` en nada que se anime: sombras con `box-shadow` estático, destellos como capas que solo cambian de opacidad, halo del turno con gradientes estáticos, confeti en CSS puro.
- El zoom de hover vive en una tienda externa: pasar el ratón ya no re-renderiza todas las cartas. Cartas de la mano y `Card` con `memo`.
- **Precocinado**: `ui/preload.js` decodifica todas las imágenes en el menú de inicio.
- **Reduce tus PNG**: `npm run optimize:cards` los baja a 560 px de ancho (copia de seguridad en `card_imgs_original/`). Si las tuyas son grandes, es lo que más notarás.
- Diagnóstico en desarrollo: **F3** muestra FPS y fotogramas lentos; **F2** audita los clics.

## Capas y clics (anti-solapes)
`src/ui/layers.js` es la única escala de z-index (clases `z-hand`, `z-menu`…). Reglas: los contenedores de maquetación no capturan el ratón; lo flotante (menú, paneles, diálogos) va con `createPortal` en `<body>`; el tamaño de las cartas se calcula con el alto libre para que nada se pise. **F2** (solo dev) marca en rojo cualquier elemento `[data-hit]` tapado por otro: al crear botones nuevos, añádeles `data-hit`.

## Online
- `src/net/connection.js` (cliente) · `server/relay.js` (relé de salas, no conoce las reglas) · `src/engine/view.js` (vista espejada y con lo secreto oculto del invitado).
- El **anfitrión** (primero en entrar) ejecuta el motor; el **invitado** pide acciones y pinta el estado que recibe. Misma red local: abre `http://<IP-del-anfitrión>:5173`.
- **Abierto a Internet (0.0.0.0)**: `npm run dev` (5173), `npm run preview` (4173) y `npm start` (8080) escuchan en **todas las interfaces**. `npm start` imprime las URLs de red al arrancar. Variables: `PORT=9000 npm start`, y `HOST=127.0.0.1 npm start` para volver a solo-local.
- Producción: `npm run build && npm start` (sirve `dist/` y el relé en el mismo puerto); detrás de HTTPS el cliente usa `wss://` solo.
- Para que entren desde fuera de tu casa: reenvía el puerto TCP en el router hacia tu PC y permite el puerto en el firewall (Windows: «Permitir una aplicación» a Node; Linux: `ufw allow 8080/tcp`); comparte `http://<tu-IP-pública>:8080`. Sin abrir puertos, un túnel (cloudflared, ngrok) también sirve. El relé limita los mensajes a 256 KB, pero **no tiene autenticación**: cualquiera con la URL puede crear salas.
- Limitaciones: sin reconexión (si alguien sale, la partida termina) y sin revancha online (vuelve al menú). El anfitrión, técnicamente, podría inspeccionar el estado completo en su navegador.

## v25 · Mejoras de sobres y casino

- **Responsive del casino**: `FitStage` ya no encoge con `scale` en móvil (< 768 px): la mesa mantiene su tamaño real y se desplaza en vertical; en pantallas anchas solo se reduce en alto. El tapete de la ruleta hace scroll horizontal dentro de su panel; luchadores y manos de blackjack caben desde 320 px.
- **Legendarias primero** (`PackReveal.jsx`): al abrir se detectan todas las legendarias (`events`) y sus animaciones se reproducen en orden ANTES de presentar las cartas, tanto en apertura individual como masiva («Legendaria 1 de N»). Después las cartas salen con normalidad, con su sello, sin repetir el evento.
- **Elección de sobre** (`PackSelect.jsx`): PC → carrusel circular pseudo-3D arrastrable (`variant="3d"`); móvil → pila 2D que se desliza/lanza (`variant="2d"`). Los sobres son idénticos: elegir es solo un gesto.
- **Caché LRU de imágenes** (`ui/imageCache.js`, `ui/preload.js`): precarga al arrancar en PC y móvil (lo que posees primero, el resto en ratos libres), límite de memoria por dispositivo, expulsión LRU, imágenes fijables, concurrencia adaptada a la conexión y respeto del «ahorro de datos».


## v26 · Apertura de sobres, tutorial y acceso
- **Bloqueo de pantalla en móvil (corregido)**: al cerrar la apertión de un sobre quedaba una capa invisible a pantalla completa que nunca se desmontaba (`AnimatePresence` esperaba una salida que no terminaba) y se comía todos los toques. `PackReveal` ya no va dentro de `AnimatePresence` ni lleva `exit`.
- **«Otro igual»**: cada compra lleva un `id` único como `key` de `PackReveal` (antes se reutilizaba la instancia anterior, que ya estaba en su resumen, y la apertura se saltaba entera). `useShop` recuerda si la apertura anterior se **saltó** (`skipPref`): si se saltó, la siguiente va directa al resumen (sin elegir sobre); si se vio entera, vuelve a ser carta por carta. Las legendarias **siempre** se reproducen. La preferencia se borra al salir de la tienda.
- **Tutorial**: el personaje va **junto** al bocadillo (antes, en móvil, quedaba detrás): el 1.º a la izquierda y el 2.º a la derecha con `justify-start`/`justify-end` del contenedor padre; un solo personaje en móvil → a la izquierda. En móvil la carta mide `40vw`.
