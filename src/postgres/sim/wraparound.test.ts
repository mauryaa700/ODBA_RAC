import { describe, expect, it } from 'vitest'
import { datAge, initialWrap, manualVacuum, setHolder, setWrapSettings, tickWrap, vacuumDatabase, xidsLeft, STOP_LEFT } from './wraparound'

describe('XID wraparound lab engine', () => {
  it('starts an anti-wraparound vacuum once a table passes autovacuum_freeze_max_age, even with autovacuum off', () => {
    let s = setWrapSettings(initialWrap(), { autovacuum: false })
    s = tickWrap(s, 1)
    expect(s.running?.table).toBe('events')
    expect(s.running?.kind).toBe('anti-wraparound')
    expect(s.flags).toContain('forcedWhileOff')
    s = tickWrap(s, 24)
    expect(datAge(s)).toBeLessThan(250_000_000)
  })

  it('keeps relfrozenxid stuck while a prepared transaction is open, then stops at 3 million left', () => {
    let s = setHolder(setWrapSettings(initialWrap(), { xidsPerHour: 200_000_000 }), 'prepared')
    s = tickWrap(s, 24)
    expect(s.flags).toEqual(expect.arrayContaining(['heldBack', 'failsafe', 'warning', 'stopped']))
    expect(s.stopped).toBe(true)
    expect(xidsLeft(s)).toBeLessThan(STOP_LEFT)
    const before = datAge(s)
    s = tickWrap(vacuumDatabase(s), 12) // vacuuming without removing the cause changes nothing
    expect(s.stopped).toBe(true)
    expect(datAge(s)).toBe(before)
  })

  it('recovers once the holder is gone and the database is vacuumed', () => {
    let s = setHolder(setWrapSettings(initialWrap(), { xidsPerHour: 200_000_000 }), 'transaction')
    s = tickWrap(s, 24)
    s = tickWrap(vacuumDatabase(setHolder(s, null)), 6)
    expect(s.stopped).toBe(false)
    expect(s.flags).toContain('recovered')
  })

  it('VACUUM (FREEZE) on events before the limit counts as freezing early', () => {
    const s = tickWrap(manualVacuum(initialWrap(), 'events', true), 3)
    expect(s.flags).toContain('frozenEarly')
    expect(s.flags).not.toContain('antiWraparound')
  })
})
