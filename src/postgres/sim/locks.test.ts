import { describe, expect, it } from 'vitest'
import { blockers, cancel, initialLocks, pgLocks, run, setLockTimeout, tableConflict, TABLE_MODES } from './locks'

describe('Lock Lab engine', () => {
  it('stores the Table 13.2 conflicts symmetrically', () => {
    for (const a of TABLE_MODES) for (const b of TABLE_MODES) expect(tableConflict(a, b)).toBe(tableConflict(b, a))
    expect(tableConflict('AccessShareLock', 'RowExclusiveLock')).toBe(false)
    expect(tableConflict('ShareLock', 'ShareLock')).toBe(false)
    expect(tableConflict('ShareUpdateExclusiveLock', 'ShareUpdateExclusiveLock')).toBe(true)
  })

  it('makes a second UPDATE of the same row wait on the first transaction, and readers never wait', () => {
    let s = run(initialLocks(), 'A', { id: 'update1' })
    s = run(s, 'B', { id: 'update1' })
    expect(s.sessions.B.status).toBe('waiting')
    expect(blockers(s, 'B')).toEqual(['A'])
    expect(pgLocks(s).find((l) => l.s === 'B' && !l.granted)).toMatchObject({ locktype: 'transactionid', target: '811', mode: 'ShareLock' })
    s = run(s, 'C', { id: 'select' })
    expect(s.sessions.C.status).toBe('inTx')
    expect(s.flags).toEqual(expect.arrayContaining(['rowWait', 'readerNotBlocked']))
    s = run(s, 'A', { id: 'commit' })
    expect(s.sessions.B.status).toBe('inTx')
    s = run(s, 'B', { id: 'commit' })
    expect(s.rows[0].committed).toBe(480)
  })

  it('queues a SELECT behind a waiting ALTER TABLE, and lock_timeout makes the ALTER give up', () => {
    let s = run(initialLocks(), 'A', { id: 'select' })
    s = run(s, 'B', { id: 'alter' })
    s = run(s, 'C', { id: 'select' })
    expect(s.sessions.B.status).toBe('waiting')
    expect(s.sessions.C.status).toBe('waiting')
    expect(blockers(s, 'C')).toEqual(['B'])
    expect(s.flags).toContain('queuedBehind')
    s = cancel(s, 'B')
    expect(s.sessions.C.status).toBe('inTx')
    s = run(s, 'B', { id: 'rollback' })
    s = setLockTimeout(s, 'B', true)
    s = run(s, 'B', { id: 'alter' })
    expect(s.sessions.B.status).toBe('aborted')
    expect(s.flags).toContain('lockTimeout')
  })

  it('detects a deadlock and aborts the session that closed the cycle', () => {
    let s = run(initialLocks(), 'A', { id: 'update1' })
    s = run(s, 'B', { id: 'update2' })
    s = run(s, 'A', { id: 'update2' })
    expect(s.sessions.A.status).toBe('waiting')
    s = run(s, 'B', { id: 'update1' })
    expect(s.sessions.B.status).toBe('aborted')
    expect(s.sessions.A.status).toBe('inTx')
    expect(s.flags).toContain('deadlock')
  })

  it('shares a row between two FOR SHARE lockers with a multixact; CREATE INDEX blocks writers', () => {
    let s = run(initialLocks(), 'A', { id: 'share1' })
    s = run(s, 'B', { id: 'share1' })
    expect(s.rows[0].multi).toBe(7)
    s = run(s, 'C', { id: 'update1' })
    expect(s.sessions.C.status).toBe('waiting')
    let t = run(initialLocks(), 'A', { id: 'index' })
    t = run(t, 'B', { id: 'update2' })
    expect(t.sessions.B.status).toBe('waiting')
    expect(t.flags).toContain('writeBlockedByShare')
  })
})
