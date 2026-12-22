import { describe, expect, it } from 'vitest'
import { crashAndRecover, initialWal, lsnText, pgWalBytes, setSlot, setWalSettings, tickWal, walFileName, walStatus, MB } from './wal'

describe('WAL lab engine', () => {
  it('prints LSNs and WAL file names the PG 19 way', () => {
    expect(lsnText(0x2_1a00_2b40)).toBe('2/1A002B40')
    expect(lsnText(0x3000148)).toBe('0/03000148')
    expect(walFileName(0x2_1a00_2b40)).toBe('00000001000000020000001A')
  })

  it('writes most WAL as full-page images right after a checkpoint, and checkpoints by time when light', () => {
    const s = tickWal(initialWal(), 600)
    expect(s.stats.timed).toBe(2)
    expect(s.stats.requested).toBe(0)
    expect(s.history[1].fpi).toBeGreaterThan(s.history[1].records * 10)
    expect(s.flags).toContain('fpiSpike')
  })

  it('warns about too-frequent checkpoints with a small max_wal_size, and stops once it is raised', () => {
    let s = tickWal(setWalSettings(initialWal(), { workload: 'busy', maxWalSize: 256 * MB }), 60)
    expect(s.flags).toContain('tooFrequent')
    s = tickWal(setWalSettings(s, { maxWalSize: 16384 * MB }), 600)
    expect(s.flags).toContain('timedWhileBusy')
  })

  it('lets an inactive slot fill the disk, unless max_slot_wal_keep_size invalidates it', () => {
    let s = setWalSettings(setSlot(initialWal(), 'inactive'), { workload: 'busy' })
    s = tickWal(s, 600)
    expect(walStatus(s)).toBe('extended')
    for (let i = 0; i < 6; i++) s = tickWal(s, 600)
    expect(s.down).toBe('diskFull')
    s = setSlot(s, 'none')
    expect(s.down).toBe(false)
    let t = setWalSettings(setSlot(initialWal(), 'inactive'), { workload: 'busy', maxSlotKeep: 2048 * MB })
    t = tickWal(t, 600)
    expect(walStatus(t)).toBe('lost')
    expect(pgWalBytes(t)).toBeLessThan(3 * 1024 * MB)
  })

  it('replays from the REDO point after a crash', () => {
    const s = crashAndRecover(tickWal(initialWal(), 240))
    const rec = s.log.find((e) => e.kind === 'recovery')
    expect(rec && rec.kind === 'recovery' && rec.seconds).toBeGreaterThan(5)
    expect(s.flags).toContain('recovered')
  })
})
