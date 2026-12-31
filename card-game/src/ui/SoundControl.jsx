import { useAudioSettings, useSaveAudio } from '../audio/index.js'

/** Botón 🔊/🔇 (silenciar todo). `className` lo maqueta cada interfaz (PC / móvil). */
export function SoundButton({ className = '' }) {
  const s = useAudioSettings(), save = useSaveAudio()
  return <button type="button" data-hit="sound-toggle" aria-pressed={s.muted} aria-label={s.muted ? 'Activar sonido' : 'Silenciar'} title={s.muted ? 'Activar sonido' : 'Silenciar'} onClick={() => save({ muted: !s.muted })} className={className}><span aria-hidden>{s.muted ? '🔇' : '🔊'}</span></button>
}

/** Música y efectos con su volumen + silenciar (para el panel de opciones). */
export function SoundSliders({ compact = false }) {
  const s = useAudioSettings(), save = useSaveAudio()
  const row = (key, label, icon) => (
    <label className={`flex items-center gap-3 ${compact ? 'text-[14px]' : 'text-[15px]'} text-neutral-200`}>
      <span className="w-24 shrink-0"><span aria-hidden>{icon} </span>{label}</span>
      <input type="range" min="0" max="100" step="5" value={Math.round(s[key] * 100)} aria-label={`Volumen de ${label.toLowerCase()}`} disabled={s.muted}
        onChange={(e) => save({ [key]: Number(e.target.value) / 100 })} className="flex-1 accent-cyan-300 h-6 disabled:opacity-40" />
      <span className="w-9 text-right tabular-nums text-neutral-400 text-sm">{Math.round(s[key] * 100)}</span>
    </label>)
  return (
    <div className="space-y-2.5" data-testid="sound-settings">
      <label className="flex items-center gap-2.5 text-[15px] text-neutral-200 cursor-pointer"><input type="checkbox" className="accent-cyan-300 w-4 h-4" checked={s.muted} onChange={(e) => save({ muted: e.target.checked })} /> <span>🔇 Silenciar todo el sonido</span></label>
      {row('music', 'Música', '🎵')}{row('sfx', 'Efectos', '💥')}
    </div>)
}
