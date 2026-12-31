import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './index.css'
import Opening from './opening/Opening.jsx'
import { isMobileDevice } from './mobile/device.js'
if (import.meta.env.DEV) import('./ui/devtools.js').then((m) => m.installDevTools())

// Dos interfaces independientes sobre el mismo motor: la elección se hace una vez al arrancar y cada una se carga en su propio trozo (chunk).
//   · móvil (táctil y pantalla pequeña, o ?m=1) → src/mobile/MobileApp.jsx · el resto (o ?pc=1) → src/App.jsx, sin cambios.
const load = isMobileDevice() ? import('./mobile/MobileApp.jsx') : import('./App.jsx')
ReactDOM.createRoot(document.getElementById('root')).render(<Opening load={load} />)
