import { describe, expect, it } from 'vitest'
import { autovacuumThreshold, bloatRatio, dead, initialBloat, rewrite, setHold, setSettings, tick } from './bloat'

describe('Bloat lab', () => {
  it('uses threshold + scale_factor × reltuples, capped at the max threshold', () => {
    const s = initialBloat()
    expect(autovacuumThreshold(s)).toBe(50 + 0.2 * 100_000)
    expect(autovacuumThreshold(setSettings(s, { maxThreshold: 1000 }))).toBe(1000)
  })

  it('with the default scale factor the table grows about 20% before autovacuum catches up', () => {
    const s = tick(initialBloat(), 10)
    expect(s.autovacuumCount).toBeGreaterThan(0)
    expect(bloatRatio(s)).toBeCloseTo(0.2, 1)
  })

  it('a low scale factor keeps bloat under 10%', () => {
    const s = tick(setSettings(initialBloat(), { scaleFactor: 0.02 }), 10)
    expect(bloatRatio(s)).toBeLessThan(0.1)
    expect(s.flags).toEqual(expect.arrayContaining(['autovacuumRan', 'tunedAndRan', 'lowBloat']))
  })

  it('an old open transaction keeps dead rows; ending it and repacking shrinks the file', () => {
    let s = tick(setHold(initialBloat(), true), 6)
    expect(dead(s)).toBe(30_000)
    expect(s.flags).toContain('heldBack')
    const grown = s.pages
    s = rewrite(tick(setHold(s, false), 1), 'repack')
    expect(s.pages).toBeLessThan(grown)
    expect(s.pages).toBe(1250)
    expect(s.flags).toContain('shrunk')
  })
})
