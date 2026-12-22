import { describe, expect, it } from 'vitest'
import { initialState, promptFor, run, type MvccState, type SessionId } from './mvcc'

const rows = [
  { id: 1, owner: 'Alice', balance: 100 },
  { id: 2, owner: 'Bob', balance: 50 },
]
const last = (st: MvccState, id: SessionId) => st.sessions[id].console.at(-1)!.output
const balances = (st: MvccState, id: SessionId) => {
  const o = last(st, id).find((x) => x.kind === 'rows')
  return o && o.kind === 'rows' ? o.rows.map((r) => r.balance) : null
}

describe('MVCC lab: READ COMMITTED', () => {
  it('a reader sees the old version; a second writer waits, then re-checks the newest version (EvalPlanQual)', () => {
    let s = initialState(rows)
    s = run(s, 'A', { kind: 'begin', iso: 'read committed' })
    s = run(s, 'A', { kind: 'update', rowId: 1, delta: 10 })
    s = run(s, 'B', { kind: 'select' })
    expect(balances(s, 'B')).toEqual([100, 50])
    s = run(s, 'B', { kind: 'begin', iso: 'read committed' })
    s = run(s, 'B', { kind: 'update', rowId: 1, delta: 10 })
    expect(s.sessions.B.waitingFor).toBe(s.sessions.A.xid)
    s = run(s, 'A', { kind: 'commit' })
    expect(s.sessions.B.waitingFor).toBeNull()
    expect(last(s, 'B')).toContainEqual({ kind: 'tag', tag: 'UPDATE 1' })
    s = run(s, 'B', { kind: 'commit' })
    s = run(s, 'A', { kind: 'select' })
    expect(balances(s, 'A')).toEqual([120, 50])
    expect(s.flags).toEqual(expect.arrayContaining(['readerNotBlocked', 'writerWaited', 'epq']))
  })

  it('a rolled-back writer lets the waiting session change the original version', () => {
    let s = initialState(rows)
    s = run(s, 'A', { kind: 'begin', iso: 'read committed' })
    s = run(s, 'A', { kind: 'delete', rowId: 2 })
    s = run(s, 'B', { kind: 'update', rowId: 2, delta: 1 })
    s = run(s, 'A', { kind: 'rollback' })
    expect(s.sessions.B.inTx).toBe(false)
    s = run(s, 'A', { kind: 'select' })
    expect(balances(s, 'A')).toEqual([100, 51])
  })
})

describe('MVCC lab: REPEATABLE READ', () => {
  it('keeps its snapshot, then fails with a serialization error and an aborted transaction block', () => {
    let s = initialState(rows)
    s = run(s, 'B', { kind: 'begin', iso: 'repeatable read' })
    s = run(s, 'B', { kind: 'select' })
    s = run(s, 'A', { kind: 'update', rowId: 1, delta: 10 })
    s = run(s, 'B', { kind: 'select' })
    expect(balances(s, 'B')).toEqual([100, 50])
    s = run(s, 'B', { kind: 'update', rowId: 1, delta: 5 })
    expect(last(s, 'B')).toContainEqual({ kind: 'error', code: 'serialization' })
    s = run(s, 'B', { kind: 'select' })
    expect(last(s, 'B')).toContainEqual({ kind: 'error', code: 'aborted-tx' })
    expect(promptFor(s.sessions.B)).toBe('appdb=!#')
    s = run(s, 'B', { kind: 'commit' })
    expect(last(s, 'B')).toContainEqual({ kind: 'tag', tag: 'ROLLBACK' })
    expect(s.flags).toEqual(expect.arrayContaining(['repeatableReadStable', 'serializationFailure']))
  })
})
