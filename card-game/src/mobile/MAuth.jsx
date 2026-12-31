import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { MBtn } from './ui/Sheet.jsx'
import { useServer } from '../net/useServer.js'
import { NAME_MIN, NAME_MAX, PASS_MIN, PASS_MAX, userKey, cleanName, passwordOk } from '../data/account.js'

// Acceso de la versión MÓVIL (gemela de components/AuthScreen.jsx, sin importarla): conectar · entrar · crear cuenta · migrar una cuenta antigua (usuario + contraseña).
const ERR = {
  name_invalid: `El usuario debe tener entre ${NAME_MIN} y ${NAME_MAX} caracteres: letras, números, espacios y «_ . -».`,
  pass_invalid: `La contraseña debe tener entre ${PASS_MIN} y ${PASS_MAX} caracteres.`,
  name_taken: 'Ese usuario ya está en uso. Prueba con otro.',
  bad_credentials: 'Usuario o contraseña incorrectos.',
  already: 'Esta cuenta ya tiene contraseña.',
  rate_limited: 'Demasiados intentos seguidos. Espera unos minutos.',
  network: 'No hay conexión con el servidor. Reintentando…',
}
const Shell = ({ children }) => (
  <div className="m-screen">
    <div className="m-floor opacity-40" style={{ inset: '35% 0 -20% 0' }} aria-hidden />
    <div className="relative z-10 flex-1 min-h-0 m-scroll px-5"><div className="min-h-full flex flex-col justify-center items-center py-6 max-w-[460px] mx-auto">
      <motion.h1 initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="font-display text-[36px] leading-none font-bold tracking-[.16em] text-center mb-7">CARD <span className="text-neon">BATTLE</span></motion.h1>
      {children}
    </div></div>
  </div>)

export function MConnecting({ offline }) {
  return <Shell><div role="status" className="text-center text-neutral-300"><motion.div className="mx-auto w-10 h-10 rounded-full border-4 border-white/15 border-t-neon" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} />
    <p className="mt-4 font-display text-xl">{offline ? 'Sin conexión con el servidor…' : 'Entrando…'}</p>{offline && <p className="text-sm text-neutral-400 mt-1">Reintentando automáticamente.</p>}</div></Shell>
}

const FIELD = 'w-full h-12 px-4 rounded-xl bg-white/[.06] border border-white/20 focus:border-neon outline-none font-display text-lg placeholder:text-white/25'

/** Formulario de cuenta. mode: 'login' | 'register' | 'claim' (cuenta antigua que elige usuario y contraseña). */
function AccountForm({ mode, initialName = '' }) {
  const { client, status } = useServer()
  const [name, setName] = useState(initialName), [pass, setPass] = useState(''), [pass2, setPass2] = useState(''), [show, setShow] = useState(false)
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const isNew = mode !== 'login', offline = status !== 'online'
  const shown = useMemo(() => cleanName(name), [name]), key = useMemo(() => userKey(name), [name])
  const mismatch = isNew && pass2 !== '' && pass !== pass2
  const valid = isNew ? !!shown && passwordOk(pass) && pass === pass2 : name.trim() !== '' && pass !== ''
  const submit = async (e) => {
    e?.preventDefault(); if (!valid || busy) return
    setErr(null); setBusy(true)
    try { await (mode === 'login' ? client.login(name, pass) : mode === 'register' ? client.register(name, pass) : client.claim(name, pass)) } catch (x) { setErr(ERR[x.message] || ERR.network) } finally { setBusy(false) }
  }
  const label = { login: ['Entrar', 'Entrando…'], register: ['Crear cuenta', 'Creando…'], claim: ['Guardar y entrar', 'Guardando…'] }[mode]
  return (
    <form onSubmit={submit} className="w-full rounded-2xl border border-white/15 bg-black/50 p-5" data-testid={`auth-${mode}`}>
      {mode === 'claim' && <>
        <h2 className="font-display text-xl font-bold">Actualiza tu cuenta</h2>
        <p className="text-[13px] text-neutral-400 mt-1.5 leading-snug">Ahora se entra con <b className="text-neutral-200">usuario y contraseña</b>. Elige los tuyos: conservas tus cartas, monedas y progreso.</p>
      </>}
      <label className="block mt-4 text-[13px] text-neutral-300">Usuario
        <input autoFocus value={name} onChange={(e) => { setName(e.target.value.slice(0, NAME_MAX + 6)); setErr(null) }} spellCheck={false} autoCapitalize="none" autoComplete="username" name="username" placeholder="Tu usuario" className={`mt-1 ${FIELD}`} />
      </label>
      {isNew && <p className="mt-1.5 min-h-[20px] text-[13px] text-neutral-400" aria-live="polite">{name.trim() ? (shown ? <>Te verán como: <b className="text-neon">{shown}</b></> : <span className="text-amber-300">{ERR.name_invalid}</span>) : ''}</p>}
      <label className="block mt-3 text-[13px] text-neutral-300">Contraseña
        <div className="relative mt-1">
          <input type={show ? 'text' : 'password'} value={pass} onChange={(e) => { setPass(e.target.value.slice(0, PASS_MAX)); setErr(null) }} autoComplete={isNew ? 'new-password' : 'current-password'} name="password" placeholder={isNew ? `Mínimo ${PASS_MIN} caracteres` : 'Tu contraseña'} className={`${FIELD} pr-[76px]`} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} className="m-press absolute right-1.5 top-1/2 -translate-y-1/2 h-9 px-3 rounded-lg bg-white/10 text-[13px] font-semibold">{show ? 'Ocultar' : 'Ver'}</button>
        </div>
      </label>
      {isNew && (
        <label className="block mt-3 text-[13px] text-neutral-300">Repite la contraseña
          <input type={show ? 'text' : 'password'} value={pass2} onChange={(e) => { setPass2(e.target.value.slice(0, PASS_MAX)); setErr(null) }} autoComplete="new-password" name="password2" placeholder="Otra vez" className={`mt-1 ${FIELD}`} />
        </label>)}
      <p className="mt-2 min-h-[20px] text-[13px] text-amber-300" aria-live="polite">{mismatch ? 'Las contraseñas no coinciden.' : isNew && pass && !passwordOk(pass) ? ERR.pass_invalid : ''}</p>
      {isNew && <p className="text-xs text-neutral-500 leading-snug">No hay recuperación por correo: apunta tu contraseña en un sitio seguro.</p>}
      {err && <p role="alert" className="mt-2 text-sm text-red-300 leading-snug">{err}</p>}
      <MBtn type="submit" className="mt-3 w-full" disabled={!valid || busy || offline}>{busy ? label[1] : label[0]}</MBtn>
      {offline && <p role="status" className="mt-3 text-sm text-amber-300 text-center">Sin conexión con el servidor. Reintentando…</p>}
    </form>)
}

export default function MAuthScreen() {
  const [mode, setMode] = useState('login')
  return (
    <Shell>
      <div role="tablist" className="flex gap-2 mb-4 p-1 rounded-xl bg-white/[.06] w-full">
        {[['login', 'Entrar'], ['register', 'Crear cuenta']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`m-press flex-1 min-h-[44px] rounded-lg font-display font-bold ${mode === k ? 'bg-neon text-black' : 'text-neutral-300'}`}>{l}</button>)}
      </div>
      <AccountForm key={mode} mode={mode} />
    </Shell>)
}

/** Cuentas antiguas (entraron con el código de 4 emojis): antes de seguir eligen usuario y contraseña. */
export function MClaimScreen({ name }) { return <Shell><AccountForm mode="claim" initialName={name || ''} /></Shell> }
