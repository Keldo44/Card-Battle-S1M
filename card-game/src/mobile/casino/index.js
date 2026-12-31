// Interior de las mesas del casino en MÓVIL: pantallas fijas (sin scroll). MobileApp las pasa a <Casino views={…}>.
// Las reglas y el estado viven en los hooks de casino/Casino.jsx, compartidos con PC.
import MRoulette from './MRoulette.jsx'
import MBlackjack from './MBlackjack.jsx'
import MFights from './MFights.jsx'

export const MOBILE_TABLES = { roulette: MRoulette, blackjack: MBlackjack, fights: MFights }
