import { Z } from './src/ui/layers.js'
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {
    colors: { ink: '#0f101a', neon: '#7ff5ff' },
    zIndex: Object.fromEntries(Object.entries(Z).map(([k, v]) => [k, String(v)])), // z-hand, z-menu, z-panel…
    fontFamily: { sans: ['"Inter Variable"', 'system-ui', 'sans-serif'], display: ['"Chakra Petch"', '"Inter Variable"', 'sans-serif'] },
  } },
  plugins: [],
}
