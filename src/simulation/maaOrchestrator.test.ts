import { describe, expect, it } from 'vitest'
import {
  challengeAnswer,
  challengeOrder,
  challengeWorld,
  createMaaState,
  maaUsers,
  MAA_FAILURES,
  MAA_MATRIX,
  MAA_TECHS,
  ordersAt,
  primarySite,
  replayMaa,
  type MaaAction,
} from './maaOrchestrator'

const busy = (): MaaAction[] => [
  { type: 'tick', seconds: 2 },
  { type: 'createRestorePoint', name: 'before_release' },
  { type: 'dml', table: 'PAYMENTS', rows: 340, note: 'INSERT INTO payments' },
  { type: 'dml', table: 'ORDERS', rows: 120, note: 'INSERT INTO orders' },
  { type: 'tick', seconds: 2 },
]

describe('MAA orchestrator', () => {
  it('a node crash is handled by RAC: no Data Guard failover, users keep working', () => {
    let s = createMaaState({ protection: 'SYNC', fsfo: true })
    s = replayMaa(s, [{ type: 'tick', seconds: 2 }, { type: 'crashNode', site: 'mum', node: 1 }, { type: 'tick', seconds: 120 }])
    expect(primarySite(s)).toBe('mum')
    expect(s.dg.lastFailover).toBeNull()
    expect(s.dg.observer.countdown).toBeNull()
    // node2 recovered node1 using redo thread 1
    expect(s.rac.mum.recoveries[0]).toMatchObject({ failed: 1, by: 2, thread: 1 })
    expect(maaUsers(s).every((u) => u.state !== 'lost')).toBe(true)
    expect(s.badges.map((b) => b.by)).toEqual(['RAC'])
    // the standby kept applying redo
    expect(s.dg.appliedScn).toBeGreaterThan(createMaaState().dg.appliedScn)
  })

  it('losing the whole site triggers a Data Guard failover (FSFO) and users move to the standby site', () => {
    let s = createMaaState({ protection: 'SYNC', fsfo: true })
    s = replayMaa(s, [{ type: 'tick', seconds: 5 }, { type: 'siteDisaster', site: 'mum' }, { type: 'tick', seconds: 40 }])
    expect(primarySite(s)).toBe('hyd')
    expect(s.dg.lastFailover?.lostSec).toBe(0)
    expect(maaUsers(s).every((u) => u.site === 'hyd' && u.state === 'ok')).toBe(true)
    expect(s.badges.map((b) => b.by)).toEqual(['Data Guard'])
  })

  it('ASYNC loses a few seconds of commits on a site loss; a manual failover takes minutes', () => {
    let s = createMaaState({ protection: 'ASYNC' })
    s = replayMaa(s, [{ type: 'tick', seconds: 10 }, { type: 'siteDisaster', site: 'mum' }, { type: 'tick', seconds: 240 }])
    expect(primarySite(s)).toBe('mum') // nobody failed over yet (no FSFO)
    s = replayMaa(s, [{ type: 'failover', to: 'hyd' }])
    expect(primarySite(s)).toBe('hyd')
    expect(s.dg.lastFailover!.lostSec).toBeGreaterThan(1)
    expect(s.dg.lastFailover!.lostSec).toBeLessThan(10)
    expect(s.dg.lastFailover!.rtoSec).toBeGreaterThanOrEqual(240)
  })

  it('a DROP TABLE is replicated: the standby applies it too, RAC sees it on both instances', () => {
    let s = replayMaa(createMaaState({ protection: 'SYNC' }), [...busy(), { type: 'dropTable', table: 'orders' }, { type: 'tick', seconds: 3 }])
    expect(ordersAt(s, 'mum')?.present).toBe(false)
    expect(ordersAt(s, 'hyd')?.present).toBe(false)
    // ASYNC too, once the redo arrives
    s = replayMaa(createMaaState({ protection: 'ASYNC' }), [...busy(), { type: 'dropTable', table: 'orders' }, { type: 'tick', seconds: 1 }])
    expect(ordersAt(s, 'hyd')?.present).toBe(true) // redo still in flight
    s = replayMaa(s, [{ type: 'tick', seconds: 6 }])
    expect(ordersAt(s, 'hyd')?.present).toBe(false)
  })

  it('the delayed standby (DelayMins) still has the table and can give it back', () => {
    let s = replayMaa(createMaaState({ delayMins: 60 }), [...busy(), { type: 'dropTable', table: 'orders' }, { type: 'tick', seconds: 5 }])
    expect(ordersAt(s, 'hyd2')).toEqual({ present: true, rows: 125_400 })
    s = replayMaa(s, [{ type: 'recover', path: 'delayed' }, { type: 'tick', seconds: 2 }])
    expect(s.recovery?.ok).toBe(true)
    expect(s.recovery?.lostRows).toBe(120) // orders entered within the delay window are missing
    expect(ordersAt(s, 'mum')?.present).toBe(true)
    expect(ordersAt(s, 'hyd')?.present).toBe(true)
  })

  it('Flashback Drop restores the table, but fails with ORA-38305 after DROP ... PURGE', () => {
    let s = replayMaa(createMaaState(), [...busy(), { type: 'dropTable', table: 'orders' }, { type: 'tick', seconds: 2 }, { type: 'recover', path: 'flashbackDrop' }])
    expect(s.recovery?.ok).toBe(true)
    expect(ordersAt(s, 'mum')).toEqual({ present: true, rows: 125_520 })
    s = replayMaa(createMaaState(), [...busy(), { type: 'dropTable', table: 'orders', purge: true }, { type: 'tick', seconds: 2 }, { type: 'recover', path: 'flashbackDrop' }])
    expect(s.recovery?.ok).toBe(false)
    expect(s.recovery?.error).toMatch(/ORA-38305/)
    expect(ordersAt(s, 'mum')?.present).toBe(false)
  })

  it('Flashback Database rewinds everything after the restore point; it needs flashback logging', () => {
    const after: MaaAction[] = [{ type: 'dropTable', table: 'orders' }, { type: 'dml', table: 'CUSTOMERS', rows: 25, note: 'INSERT INTO customers' }, { type: 'tick', seconds: 2 }]
    let s = replayMaa(createMaaState(), [...busy(), ...after, { type: 'recover', path: 'flashbackDb' }, { type: 'tick', seconds: 2 }])
    expect(s.recovery?.ok).toBe(true)
    expect(s.recovery?.lostRows).toBe(340 + 120 + 25)
    expect(ordersAt(s, 'mum')).toEqual({ present: true, rows: 125_400 })
    expect(ordersAt(s, 'hyd')?.present).toBe(true)
    s = replayMaa(createMaaState({ flashbackLogging: false }), [...busy(), ...after, { type: 'recover', path: 'flashbackDb' }])
    expect(s.recovery?.error).toMatch(/ORA-38726/)
  })

  it('RMAN RECOVER TABLE needs valid backups', () => {
    let s = replayMaa(createMaaState(), [...busy(), { type: 'dropTable', table: 'orders' }, { type: 'recover', path: 'rman' }])
    expect(s.recovery?.ok).toBe(true)
    expect(ordersAt(s, 'mum')).toEqual({ present: true, rows: 125_520 })
    s = replayMaa(createMaaState({ backupsValid: false }), [...busy(), { type: 'dropTable', table: 'orders' }, { type: 'recover', path: 'rman' }])
    expect(s.recovery?.error).toMatch(/RMAN-06023/)
  })

  it('challenge: right technology recovers, wrong one explains why it will not help', () => {
    expect(new Set(challengeOrder(() => 0.3))).toEqual(new Set(MAA_FAILURES))
    for (const f of MAA_FAILURES) {
      expect(MAA_TECHS.some((t) => MAA_MATRIX[f][t].verdict === 'yes')).toBe(true)
      const w = challengeWorld(f)
      const wrong = challengeAnswer(w, f, 'RAC')
      if (f === 'instance' || f === 'maintenance') expect(wrong.right).toBe(true)
      else expect(wrong.reason).toMatch(/won't help/)
    }
    const site = challengeAnswer(challengeWorld('site'), 'site', 'Data Guard')
    expect(site.right).toBe(true)
    expect(primarySite(site.world)).toBe('hyd')
    const human = challengeAnswer(challengeWorld('human'), 'human', 'Flashback')
    expect(ordersAt(human.world, 'mum')?.present).toBe(true)
  })
})
