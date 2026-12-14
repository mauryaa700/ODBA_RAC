import { describe, expect, it } from 'vitest'
import { createMaaState, maaUsers, ordersAt, primarySite, replayMaa, type MaaState, type RecoveryPath } from '../simulation/maaOrchestrator'
import { resolveSteps, scenarioById } from './scenarios'
import { componentById } from './components'
import { quizzes } from './quizzes'
import type { SimulationOptions } from '../types'

const BASE: SimulationOptions = { cacheHit: false, softParse: false, archivelog: true, sharedServer: false, lockRelease: 'commit', dgMode: 'MaxAvailability', maaFsfo: false, maaPath: 'flashbackDrop', maaPurge: false }

/** Replays the MAA scenario the way the store does, returning the state after every step. */
function play(o: Partial<SimulationOptions> = {}) {
  const opts = { ...BASE, ...o }
  const sc = scenarioById['maa-which']
  let s = createMaaState({ protection: opts.dgMode === 'MaxPerformance' ? 'ASYNC' : 'SYNC', fsfo: opts.maaFsfo })
  const out: { id: string; s: MaaState }[] = []
  for (const st of resolveSteps(sc, opts)) {
    if (st.maa?.actions) s = replayMaa(s, st.maa.actions.map((a) => (a.type === 'dropTable' && a.purge === undefined ? { ...a, purge: opts.maaPurge } : a)))
    out.push({ id: st.id, s })
  }
  return out
}
const at = (r: ReturnType<typeof play>, id: string) => r.find((x) => x.id === id)!.s
const sc = scenarioById['maa-which']

describe('MAA scenario: Which technology saves you?', () => {
  it('every packet path and highlight uses a known component; 5 quiz questions with known hints', () => {
    for (const st of sc.steps) for (const id of [...st.packetPath, ...st.highlight]) expect(componentById[id], `${st.id}: ${id}`).toBeDefined()
    expect(quizzes['maa-which']).toHaveLength(5)
    for (const q of quizzes['maa-which']) expect(componentById[q.hint], q.id).toBeDefined()
  })

  it('every step has a title, 2–3 sentences, "Why this matters" and views/commands', () => {
    for (const st of sc.steps) {
      const n = st.explanation.replace(/\b(e\.g|i\.e|etc)\./g, '$1').split(/(?<=[.!?])\s+(?=[A-Z"'(])/).length
      expect(n, `${st.id}: ${n} sentences`).toBeGreaterThanOrEqual(2)
      expect(n, `${st.id}: ${n} sentences`).toBeLessThanOrEqual(3)
      expect(st.whyItMatters, st.id).toBeTruthy()
      expect(st.views?.length, st.id).toBeGreaterThan(0)
    }
  })

  it('chapter 1: saved by RAC, no Data Guard failover', () => {
    const s = at(play({ maaFsfo: true }), 'maa-c1-dg')
    expect(primarySite(s)).toBe('mum')
    expect(s.dg.lastFailover).toBeNull()
    expect(s.badges.map((b) => b.by)).toEqual(['RAC'])
    expect(maaUsers(s).every((u) => u.state !== 'lost')).toBe(true)
  })

  it('chapter 2: Data Guard failover; RPO 0 with SYNC, seconds with ASYNC; FSFO is faster', () => {
    const sync = at(play({ maaFsfo: true }), 'maa-c2-users')
    expect(primarySite(sync)).toBe('hyd')
    expect(sync.dg.lastFailover!.lostSec).toBe(0)
    expect(sync.badges.at(-1)!.by).toBe('Data Guard')
    const asyncManual = at(play({ dgMode: 'MaxPerformance' }), 'maa-c2-users')
    expect(primarySite(asyncManual)).toBe('hyd')
    expect(asyncManual.dg.lastFailover!.lostSec).toBeGreaterThan(1)
    expect(asyncManual.dg.lastFailover!.rtoSec!).toBeGreaterThan(sync.dg.lastFailover!.rtoSec!)
    expect(maaUsers(asyncManual).every((u) => u.site === 'hyd' && u.state === 'ok')).toBe(true)
  })

  it('chapter 3: Mumbai is primary again, the drop is copied, every path recovers', () => {
    for (const fsfo of [false, true]) {
      const r = play({ maaFsfo: fsfo })
      expect(primarySite(at(r, 'maa-c3-home')), `fsfo ${fsfo}`).toBe('mum')
      const copied = at(r, 'maa-c3-copied')
      expect(ordersAt(copied, 'mum')?.present).toBe(false)
      expect(ordersAt(copied, 'hyd')?.present).toBe(false)
      expect(ordersAt(copied, 'hyd2')?.present).toBe(true)
    }
    for (const path of ['flashbackDrop', 'flashbackDb', 'rman', 'delayed'] as RecoveryPath[]) {
      const s = at(play({ maaPath: path }), 'maa-c3-badge')
      expect(s.recovery?.ok, path).toBe(true)
      expect(ordersAt(s, 'mum')?.present, path).toBe(true)
      expect(ordersAt(s, 'hyd')?.present, path).toBe(true)
    }
    expect(at(play({ maaPath: 'flashbackDb' }), 'maa-c3-badge').recovery!.lostRows).toBe(485)
    const purged = at(play({ maaPurge: true }), 'maa-c3-badge')
    expect(purged.recovery?.error).toMatch(/ORA-38305/)
  })
})
