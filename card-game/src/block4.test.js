// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
vi.hoisted(() => { process.env.ADMIN_SLUGS = 'jefa' })
const { startServer, fastForward } = await import('./test/server.js')
const { wait } = await import('./test/helpers.js')
const { dayKey, msUntilNextDay } = await import('./data/dayKey.js')
const { activeSeasonId, levelsFor, SEASONS } = await import('./data/seasons.js')
const { initialState } = await import('./engine/index.js')

const TZ = 'Europe/Madrid'
describe('día calendario y seasons', () => {
  it('corta a medianoche de Madrid, también con cambio de hora', () => {
    expect(dayKey(Date.parse('2026-12-27T22:59:00Z'), TZ)).toBe('2026-12-27')
    expect(dayKey(Date.parse('2026-12-27T23:00:00Z'), TZ)).toBe('2026-12-28')
    expect(Math.round(msUntilNextDay(Date.parse('2027-03-27T23:00:00Z'), TZ) / 3600_000)).toBe(23)
  })
  it('las seasons vienen apagadas; las ventanas cruzan el año; forzar funciona', () => {
    expect(activeSeasonId('2026-12-27')).toBe(null)
    const on = SEASONS.map((s) => ({ ...s, enabled: true }))
    expect(activeSeasonId('2027-01-02', { list: on })).toBe('navidad')
    expect(activeSeasonId('2027-02-02', { list: on })).toBe(null)
    expect(levelsFor('navidad')[0].name).toBe('Elfo novato'); expect(levelsFor(null)[0].name).toBe('Novato')
  })
})

describe('servidor', () => {
  it('premio solo de admin, espectador filtrado por perspectiva y sobre diario', async () => {
    const s = await startServer()
    try {
      const admin = await s.client('jefa'), ana = await s.client('ana')
      await expect(ana.tourCreate({ kind: 'private', size: 4, prize: 500 })).rejects.toThrow('prize_not_admin')
      await expect(ana.tourWatch('x', 0, 0, 'a')).rejects.toThrow('not_admin')
      await expect(admin.tourCreate({ kind: 'admin', prize: -1 })).rejects.toThrow('bad_prize')

      // torneo normal: sin premio extra
      const normal = (await ana.tourCreate({ kind: 'private', size: 4 })).tournament
      expect(normal.prize).toEqual({ winner: 0, finalist: 0 })
      await ana.tourLeave(normal.id)

      const t = (await admin.tourCreate({ kind: 'admin', organizer: true, prize: 500, finalistPrize: 0 })).tournament
      expect(t.count).toBe(0)
      await ana.tourJoin({ id: t.id }); await admin.tourStart(t.id)
      const play = await ana.tourPlay(t.id)
      await ana.tourPlay(t.id) // repetir «Jugar» reinicia
      const view = (await admin.tourGet(t.id)).tournament, m = view.matches.find((x) => x.status === 'playing')
      const humanSide = view.players[m.a].bot ? 'b' : 'a', foeSide = humanSide === 'a' ? 'b' : 'a'
      ana.send({ t: 'tour_snap', tid: t.id, state: initialState(play.decks) }); await wait(150)

      for (const persp of [humanSide, foeSide]) {
        const { view: v } = await admin.tourWatch(t.id, m.round, m.idx, persp)
        const { p1, p2 } = v.state.players
        expect(p1.items.every((c) => !c.hidden)).toBe(true) // la perspectiva elegida ve lo suyo…
        expect(p2.items.every((c) => c.hidden)).toBe(true)  // …y no lo del rival
      }
      // un admin que sigue jugando no puede espectar
      const mine = (await admin.tourCreate({ kind: 'admin' })).tournament
      await expect(admin.tourWatch(mine.id, 0, 0, 'a')).rejects.toThrow('playing_in_it')

      // victoria: monedas normales de IA (+ premio solo al campeón)
      const clock = fastForward()
      const before = s.store.user('ana').coins
      s.wss.tournaments.map.get(t.id).matches[m.idx].startedAt -= 20_000
      expect((await ana.tourReport(t.id, true)).coins).toBeGreaterThan(0)
      expect(s.store.user('ana').coins).toBeGreaterThan(before)

      // sobre diario: uno por día, con independencia de la hora
      const user = s.store.user('ana'), acc = s.accounts, at = (iso) => Date.parse(iso)
      expect(acc.claimDaily(user, undefined, () => 1, at('2027-01-01T22:50:00Z')).ok).toBe(true)
      expect(acc.claimDaily(user, undefined, () => 1, at('2027-01-01T22:59:00Z')).reason).toBe('already_claimed')
      expect(acc.claimDaily(user, undefined, () => 1, at('2027-01-01T23:01:00Z')).ok).toBe(true) // 11 min después, día nuevo
      expect(acc.claimDaily(user, undefined, () => 1, at('2026-12-01T12:00:00Z')).reason).toBe('already_claimed') // reloj hacia atrás
      clock.restore()
    } finally { await s.close() }
  })
  it('un torneo guardado antes de esta versión conserva sus reglas', async () => {
    const s = await startServer()
    try {
      const T = s.wss.tournaments
      expect(T.prizeOf({ prize: null })).toEqual({ winner: 150, finalist: 60 })
    } finally { await s.close() }
  })
})
