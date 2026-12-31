# Bloque 4 · Torneos (premio admin, espectador), sobre diario y seasons

## Configuración
| Variable / ajuste | Uso | Por defecto |
|---|---|---|
| `ADMIN_SLUGS=ana,carlos_m` | Cuentas admin (usa el slug, con `_`). **Regístralas antes de publicar**: quien registre ese nombre es admin | vacío |
| `DAILY_TZ` | Zona IANA del corte de día | `Europe/Madrid` |
| `SEASON_FORCE=navidad` | Forzar una season (pruebas) | — |
| `src/data/seasons.js` | Fechas, `enabled`, tema y rotación de Campaña | todas apagadas |
| `TOURNAMENT.PRIZE` / `PRIZE_MAX` | Premio por defecto y tope (admin) | 150 + 60 / 10000 |

## Reglas
- Premio extra solo si el creador es admin (validado en servidor). Torneos casual y de usuarios: sin premio (**cambio**: antes daban 150/60).
- Los torneos nuevos pagan monedas normales por partida (PvP o IA); el premio de admin es adicional. Los torneos ya guardados conservan las reglas antiguas.
- Espectador: solo admin, y no mientras siga compitiendo en ese torneo. Vista filtrada en el servidor. No se ven partidas bot contra bot (son instantáneas). El registro no se envía.
- Sobre diario: uno por día calendario, reloj del servidor, tabla `daily_claims`.
- Vista combinada futura: nueva entrada en `PERSPECTIVES` (`server/spectate.js`) y su disposición en `Spectator.jsx`.

## Límites conocidos
- El estado que ve el espectador lo publica el cliente del jugador: sirve para mostrar, no para validar. El resultado contra bots lo sigue informando el cliente (ya era así).
- Un admin podría espectar con una segunda cuenta mientras juega: usa la opción «Solo organizo».

## Checklist manual (repetir en PC `?pc=1` y móvil `?m=1`)
**Admin frente a usuario normal**
- [ ] Usuario normal: no ve campos de premio ni «Crear torneo oficial».
- [ ] Admin: crea torneo oficial con premio 500 y «Solo organizo»; el premio aparece en la sala.
- [ ] Torneo normal con bots: cada victoria paga monedas de IA y ganar la final no da extra.
- [ ] Torneo normal PvP (partida > 30 s): paga ganador y perdedor.
- [ ] Torneo de admin: el campeón recibe además el premio, una sola vez.

**Espectador**
- [ ] «👑 Abrir» → Empezar → aparecen las partidas en juego.
- [ ] Ver partida humano contra bot y humano contra humano; se actualiza tras cada acción.
- [ ] Cambiar de perspectiva: se ve la mano del elegido y el rival boca abajo.
- [ ] Pantalla completa en monitor o proyector, y vertical en móvil.
- [ ] Recargar el espectador y el jugador a media partida: la vista se recupera con la siguiente acción.
- [ ] Admin que compite: se le deniega.

**Sobre diario**
- [ ] Reclamar → animación → botón «Vuelve mañana», también tras recargar y en otro dispositivo.
- [ ] Cambiar el reloj del dispositivo no lo reactiva.
- [ ] Con la app abierta al pasar la medianoche, el botón se reactiva.

**Season y regresión**
- [ ] `SEASON_FORCE=navidad`: decoración solo en el menú, color de acento y nivel 1 renombrado; sin la variable todo vuelve a lo normal.
- [ ] Guardado y progreso previos intactos; timer de combate y Casino sin cambios.
