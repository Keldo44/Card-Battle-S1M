// Única excepción a «en localStorage solo vive el token»: preferencias de ESTE dispositivo (volumen, mute, última canción). Nada de progreso.
const KEY = 'cardbattle.audio'
export function readPrefs() { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
export function writePrefs(patch) { try { localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...patch })) } catch { /* sin almacenamiento */ } }
