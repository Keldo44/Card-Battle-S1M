# Bloque 3: casino móvil y saldo → Tienda

## Qué cambia
- **Móvil, dentro de cada mesa** (ruleta, combates, blackjack): pantalla fija con apuestas y acciones abajo. El menú de mesas y PC se ven igual que antes.
- **Ruleta móvil:** botón «Apostar» con menú radial (Todo al rojo / Todo al negro / Número libre). «Número libre» abre una tabla vertical (6 columnas si el alto es ≤ 600 px); la pestaña «Otras apuestas» conserva par/impar, mitades, docenas y columnas.
- **«Todo al…»** sustituye las apuestas puestas por todo el saldo en ese color. No gira solo; ↶ recupera lo anterior.
- **Saldo del casino → Tienda** (móvil y PC), por encima de la mesa. Bloqueado durante las animaciones para no destripar el resultado.

## Arquitectura
`Casino.jsx` expone `useRoulette`, `useBlackjack` y `useFights`: PC y móvil comparten reglas y estado. `MobileApp` pasa las vistas (`views`) y la Tienda (`renderShop`), así que Casino no importa nada de `src/mobile`.
Sin cambios en servidor, pagos, economía, torneos ni formato de guardado.

## Archivos
Modificados: `src/casino/Casino.jsx`, `src/App.jsx`, `src/components/ProfileBar.jsx`, `src/mobile/MobileApp.jsx`, `src/mobile/MProfile.jsx`, `src/tutorial/tutoriales.txt`.
Nuevos: `src/mobile/casino/{index.js,MRoulette.jsx,RadialBet.jsx,NumberSheet.jsx,MBlackjack.jsx,MFights.jsx}`, `src/mobile/casino.mobile.test.jsx`, `BLOQUE3.md`.

## Botón de dinero: revisión
| Lugar | ¿Tenía botón de Tienda? | Resultado |
|---|---|---|
| Casino (cabecera) | No | El saldo abre la Tienda |
| Menú principal PC y móvil | Sí | Sin cambios |
| Dentro de la Tienda | Ya está en ella | Sin cambios |
| «+N monedas» al acabar una partida | No (es un aviso de premio, no un botón) | Sin cambios |

## Checklist manual
`[x]` = comprobado en Chromium emulado (360×560, 360×640, 390×844, 1366×768) o con pruebas automáticas.

### Móvil
- [x] Las tres mesas sin scroll de página ni controles tapados.
- [x] Menú radial y «Número libre».
- [x] «Todo al rojo/negro» usa el saldo entero; con menos de 5 avisa; ↶ recupera.
- [x] La tabla de números no desliza en 360×560 con saldo.
- [ ] iPhone con muesca y Android con barra de gestos (Safari y Chrome reales).
- [ ] «Atrás» de Android cierra el radial y las hojas.
- [ ] Manos largas de blackjack (5 o más cartas).
- [ ] Ganar en ruleta, combates y blackjack: lluvia de monedas y saldo correcto.
- [ ] Recargar o minimizar a mitad de giro: no se duplica ni se pierde saldo.
- [ ] Tutoriales de las mesas con una cuenta nueva.

### PC
- [x] La mesa de ruleta se ve como antes.
- [x] Pruebas automáticas de las tres mesas.
- [ ] Una jugada a mano en cada mesa (pagos y límites).

### Saldo → Tienda
- [x] Abre la Tienda desde el casino (móvil y PC).
- [x] La apuesta se conserva; bloqueado durante el giro.
- [ ] Comprar desde el casino y volver: saldo actualizado y mano de blackjack intacta.
- [ ] En el menú principal, el botón Tienda funciona como antes.
