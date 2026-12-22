/**
 * Lock Lab engine. Pure logic, no text: the lab's data file words the log, errors and results.
 *
 * Three sessions (A, B, C) work on one table, accounts, with rows id 1 and 2.
 * - Table (heavyweight) locks use the 8 modes and the conflict table from the PG 19 docs
 *   (13.3.1, Table 13.2). Requests queue in arrival order: a request waits if it conflicts with a
 *   lock another session holds, or with an earlier request still waiting (that is why a SELECT can
 *   queue behind an ALTER TABLE). A session that already holds a lock conflicting with a waiter
 *   is put ahead of that waiter, as ProcSleep does.
 * - Row locks are not in the lock table: they live in the row's t_xmax (a multixact when several
 *   sessions share it). A waiter waits on the holder's transaction ID (ShareLock on transactionid)
 *   and holds the row's tuple lock, so it is first in line (Table 13.3 conflicts).
 * - The deadlock check runs when a session starts to wait (really after deadlock_timeout, 1 s);
 *   the session that closes the cycle gets the error.
 * - Any error aborts the transaction and releases its locks at once; the session must still ROLLBACK.
 * Not modelled: SERIALIZABLE, savepoints, advisory locks, fast-path locks, isolation other than READ COMMITTED.
 */

export const TABLE_MODES = [
  'AccessShareLock',
  'RowShareLock',
  'RowExclusiveLock',
  'ShareUpdateExclusiveLock',
  'ShareLock',
  'ShareRowExclusiveLock',
  'ExclusiveLock',
  'AccessExclusiveLock',
] as const
export type TableMode = (typeof TABLE_MODES)[number]

/** PG 19 docs, Table 13.2: requested mode → existing modes it conflicts with. */
export const TABLE_CONFLICTS: Record<TableMode, TableMode[]> = {
  AccessShareLock: ['AccessExclusiveLock'],
  RowShareLock: ['ExclusiveLock', 'AccessExclusiveLock'],
  RowExclusiveLock: ['ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock'],
  ShareUpdateExclusiveLock: ['ShareUpdateExclusiveLock', 'ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock'],
  ShareLock: ['RowExclusiveLock', 'ShareUpdateExclusiveLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock'],
  ShareRowExclusiveLock: ['RowExclusiveLock', 'ShareUpdateExclusiveLock', 'ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock'],
  ExclusiveLock: ['RowShareLock', 'RowExclusiveLock', 'ShareUpdateExclusiveLock', 'ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock'],
  AccessExclusiveLock: [...TABLE_MODES],
}
export const tableConflict = (requested: TableMode, held: TableMode) => TABLE_CONFLICTS[requested].includes(held)

export type RowMode = 'KeyShare' | 'Share' | 'NoKeyUpdate' | 'Update'
/** PG 19 docs, Table 13.3: requested row lock → existing row locks it conflicts with. */
export const ROW_CONFLICTS: Record<RowMode, RowMode[]> = {
  KeyShare: ['Update'],
  Share: ['NoKeyUpdate', 'Update'],
  NoKeyUpdate: ['Share', 'NoKeyUpdate', 'Update'],
  Update: ['KeyShare', 'Share', 'NoKeyUpdate', 'Update'],
}
/** The tuple lock a row-lock waiter takes (heapam's tupleLockExtraInfo). */
export const TUPLE_LOCK_MODE: Record<RowMode, TableMode> = {
  KeyShare: 'AccessShareLock',
  Share: 'RowShareLock',
  NoKeyUpdate: 'ExclusiveLock',
  Update: 'AccessExclusiveLock',
}

export type SessionId = 'A' | 'B' | 'C'
export const SESSIONS: SessionId[] = ['A', 'B', 'C']
export const PIDS: Record<SessionId, number> = { A: 4411, B: 4412, C: 4413 }

export type StatementId = 'select' | 'update1' | 'update2' | 'share1' | 'alter' | 'index' | 'lock' | 'commit' | 'rollback'

export interface Statement {
  id: StatementId
  /** Only for 'lock': the mode of LOCK TABLE ... IN ... MODE. */
  mode?: TableMode
}

interface Need {
  table?: TableMode
  row?: { id: 1 | 2; mode: RowMode }
  xid: boolean
}

export function needsOf(st: Statement): Need {
  switch (st.id) {
    case 'select':
      return { table: 'AccessShareLock', xid: false }
    case 'update1':
      return { table: 'RowExclusiveLock', row: { id: 1, mode: 'NoKeyUpdate' }, xid: true }
    case 'update2':
      return { table: 'RowExclusiveLock', row: { id: 2, mode: 'NoKeyUpdate' }, xid: true }
    case 'share1':
      return { table: 'RowShareLock', row: { id: 1, mode: 'Share' }, xid: true }
    case 'alter':
      return { table: 'AccessExclusiveLock', xid: true }
    case 'index':
      return { table: 'ShareLock', xid: true }
    case 'lock':
      return { table: st.mode ?? 'AccessExclusiveLock', xid: false }
    default:
      return { xid: false }
  }
}

export type SessionStatus = 'idle' | 'inTx' | 'waiting' | 'aborted'

export interface Wait {
  kind: 'table' | 'row'
  stmt: Statement
  /** Arrival order in the lock queue. */
  seq: number
  /** For row waits: which row and which sessions hold it. */
  row?: 1 | 2
  /** For row waits: the transaction it waits on. */
  xid?: number
}

export interface Session {
  id: SessionId
  status: SessionStatus
  xid: number | null
  vxid: number
  tableLocks: TableMode[]
  wait: Wait | null
  lockTimeout: boolean
  /** Lines of output for this session's psql pane: { sql } or { out }. */
  transcript: { kind: 'sql' | 'out' | 'error' | 'notice'; code: string; arg?: Record<string, string | number> }[]
}

export interface Row {
  id: 1 | 2
  committed: number
  pending: { by: SessionId; value: number } | null
  lockers: { by: SessionId; mode: RowMode }[]
  /** Multixact id when more than one locker. */
  multi: number | null
}

export type LockFlag = 'rowWait' | 'readerNotBlocked' | 'multixact' | 'writeBlockedByShare' | 'queuedBehind' | 'lockTimeout' | 'deadlock'

export type LockEvent =
  | { kind: 'deadlock'; victim: SessionId; cycle: { s: SessionId; waitsFor: SessionId; what: 'transaction' | 'relation'; xid?: number; mode: TableMode | 'ShareLock' }[] }
  | { kind: 'lockWait'; s: SessionId; what: 'transaction' | 'relation'; mode: TableMode | 'ShareLock'; xid?: number }
  | { kind: 'acquired'; s: SessionId; what: 'transaction' | 'relation'; mode: TableMode | 'ShareLock'; xid?: number }

export interface LockState {
  sessions: Record<SessionId, Session>
  rows: Row[]
  hasNote: { committed: boolean; pendingBy: SessionId | null }
  nextXid: number
  nextMulti: number
  seq: number
  log: LockEvent[]
  flags: LockFlag[]
  /** The last table lock request, for highlighting the conflict table. */
  lastRequest: { s: SessionId; mode: TableMode } | null
}

export function initialLocks(): LockState {
  const sessions = {} as Record<SessionId, Session>
  SESSIONS.forEach((id, i) => {
    sessions[id] = { id, status: 'idle', xid: null, vxid: 3 + i, tableLocks: [], wait: null, lockTimeout: false, transcript: [] }
  })
  return {
    sessions,
    rows: [
      { id: 1, committed: 500, pending: null, lockers: [], multi: null },
      { id: 2, committed: 300, pending: null, lockers: [], multi: null },
    ],
    hasNote: { committed: false, pendingBy: null },
    nextXid: 811,
    nextMulti: 7,
    seq: 0,
    log: [],
    flags: [],
    lastRequest: null,
  }
}

const clone = (s: LockState): LockState => structuredClone(s)
function flag(s: LockState, f: LockFlag) {
  if (!s.flags.includes(f)) s.flags.push(f)
}
const out = (ss: Session, code: string, arg?: Record<string, string | number>) => ss.transcript.push({ kind: 'out', code, arg })
const err = (ss: Session, code: string, arg?: Record<string, string | number>) => ss.transcript.push({ kind: 'error', code, arg })

/** Sessions whose held table locks conflict with this request. */
function tableHolders(s: LockState, me: SessionId, mode: TableMode): SessionId[] {
  return SESSIONS.filter((o) => o !== me && s.sessions[o].tableLocks.some((h) => tableConflict(mode, h)))
}

/** Earlier waiters on the table whose request conflicts with mine (skipped if I already hold a lock that conflicts with theirs). */
function tableQueueAhead(s: LockState, me: SessionId, mode: TableMode, seq: number): SessionId[] {
  const mine = s.sessions[me].tableLocks
  return SESSIONS.filter((o) => {
    const w = s.sessions[o].wait
    if (o === me || !w || w.kind !== 'table' || w.seq >= seq) return false
    const theirs = needsOf(w.stmt).table!
    if (mine.some((h) => tableConflict(theirs, h))) return false
    return tableConflict(mode, theirs) || tableConflict(theirs, mode)
  })
}

function rowHolders(s: LockState, me: SessionId, id: 1 | 2, mode: RowMode): SessionId[] {
  const row = s.rows.find((r) => r.id === id)!
  return row.lockers.filter((l) => l.by !== me && ROW_CONFLICTS[mode].includes(l.mode)).map((l) => l.by)
}

/** Who a waiting session is blocked by, as pg_blocking_pids() would list it. */
export function blockers(s: LockState, me: SessionId): SessionId[] {
  const w = s.sessions[me].wait
  if (!w) return []
  if (w.kind === 'row') return rowHolders(s, me, w.row!, needsOf(w.stmt).row!.mode)
  const mode = needsOf(w.stmt).table!
  return [...new Set([...tableHolders(s, me, mode), ...tableQueueAhead(s, me, mode, w.seq)])]
}

function findCycle(s: LockState, start: SessionId): SessionId[] | null {
  const path: SessionId[] = []
  const visit = (n: SessionId): SessionId[] | null => {
    if (path.includes(n)) return n === start ? [...path] : null
    path.push(n)
    for (const b of blockers(s, n)) {
      const c = visit(b)
      if (c) return c
    }
    path.pop()
    return null
  }
  return visit(start)
}

function assignXid(s: LockState, ss: Session) {
  if (ss.xid === null) ss.xid = s.nextXid++
}

function begin(ss: Session) {
  if (ss.status === 'idle') {
    ss.transcript.push({ kind: 'sql', code: 'begin' })
    out(ss, 'BEGIN')
    ss.status = 'inTx'
  }
}

function releaseAll(s: LockState, ss: Session, commit: boolean) {
  for (const r of s.rows) {
    if (r.pending?.by === ss.id) {
      if (commit) r.committed = r.pending.value
      r.pending = null
    }
    r.lockers = r.lockers.filter((l) => l.by !== ss.id)
    if (r.lockers.length < 2) r.multi = null
  }
  if (s.hasNote.pendingBy === ss.id) {
    if (commit) s.hasNote.committed = true
    s.hasNote.pendingBy = null
  }
  ss.tableLocks = []
  ss.wait = null
  ss.xid = null
}

/** The transaction fails: locks go at once, the session stays in an aborted block until ROLLBACK. */
function abort(s: LockState, ss: Session) {
  releaseAll(s, ss, false)
  ss.status = 'aborted'
}

/** Tries to run (or continue) a statement. Returns true when it finished or failed, false when it waits. */
function attempt(s: LockState, ss: Session, st: Statement, seq: number): boolean {
  const need = needsOf(st)
  // 1. table lock
  if (need.table && !(ss.wait?.kind === 'row')) {
    const mode = need.table
    const holders = tableHolders(s, ss.id, mode)
    const ahead = tableQueueAhead(s, ss.id, mode, seq)
    if (holders.length || ahead.length) {
      if (!ss.wait) {
        if (!holders.length) flag(s, 'queuedBehind')
        if (mode === 'RowExclusiveLock' && holders.some((h) => s.sessions[h].tableLocks.includes('ShareLock'))) flag(s, 'writeBlockedByShare')
      }
      return waitOrFail(s, ss, { kind: 'table', stmt: st, seq }, 'relation', mode)
    }
    if (!ss.tableLocks.includes(mode)) ss.tableLocks.push(mode)
    if (ss.wait?.kind === 'table') s.log.push({ kind: 'acquired', s: ss.id, what: 'relation', mode })
  }
  // 2. row lock
  if (need.row) {
    const { id, mode } = need.row
    const holders = rowHolders(s, ss.id, id, mode)
    if (holders.length) {
      flag(s, 'rowWait')
      const holderXid = s.sessions[holders[0]].xid!
      return waitOrFail(s, ss, { kind: 'row', stmt: st, seq, row: id, xid: holderXid }, 'transaction', 'ShareLock', holderXid)
    }
    if (ss.wait?.kind === 'row') s.log.push({ kind: 'acquired', s: ss.id, what: 'transaction', mode: 'ShareLock', xid: ss.wait.xid })
  }
  if (need.xid) assignXid(s, ss)
  ss.wait = null
  ss.status = 'inTx'
  finish(s, ss, st)
  return true
}

function waitOrFail(s: LockState, ss: Session, w: Wait, what: 'transaction' | 'relation', mode: TableMode | 'ShareLock', xid?: number): boolean {
  if (ss.lockTimeout) {
    err(ss, 'lockTimeout')
    flag(s, 'lockTimeout')
    abort(s, ss)
    return true
  }
  const already = ss.wait !== null
  ss.wait = w
  ss.status = 'waiting'
  if (!already) s.log.push({ kind: 'lockWait', s: ss.id, what, mode, xid })
  const cycle = findCycle(s, ss.id)
  if (cycle) {
    const steps = cycle.map((n, i) => {
      const next = cycle[(i + 1) % cycle.length]
      const nw = s.sessions[n].wait!
      return nw.kind === 'row'
        ? { s: n, waitsFor: next, what: 'transaction' as const, xid: s.sessions[next].xid ?? undefined, mode: 'ShareLock' as const }
        : { s: n, waitsFor: next, what: 'relation' as const, mode: needsOf(nw.stmt).table! }
    })
    s.log.push({ kind: 'deadlock', victim: ss.id, cycle: steps })
    err(ss, 'deadlock', { victim: ss.id })
    flag(s, 'deadlock')
    abort(s, ss)
    return true
  }
  return false
}

function visibleBalance(me: SessionId, r: Row) {
  return r.pending?.by === me ? r.pending.value : r.committed
}

function finish(s: LockState, ss: Session, st: Statement) {
  switch (st.id) {
    case 'select': {
      const note = s.hasNote.committed || s.hasNote.pendingBy === ss.id
      if (s.rows.some((r) => r.lockers.some((l) => l.by !== ss.id && l.mode === 'NoKeyUpdate'))) flag(s, 'readerNotBlocked')
      out(ss, 'rows', { rows: s.rows.map((r) => `${r.id}|${visibleBalance(ss.id, r)}${note ? '|' : ''}`).join(';'), note: note ? 1 : 0 })
      break
    }
    case 'update1':
    case 'update2': {
      const r = s.rows.find((x) => x.id === (st.id === 'update1' ? 1 : 2))!
      const base = r.pending?.by === ss.id ? r.pending.value : r.committed
      r.pending = { by: ss.id, value: base - 10 }
      addLocker(s, r, ss.id, 'NoKeyUpdate')
      out(ss, 'update')
      break
    }
    case 'share1': {
      const r = s.rows.find((x) => x.id === 1)!
      addLocker(s, r, ss.id, 'Share')
      if (r.lockers.length > 1) flag(s, 'multixact')
      out(ss, 'rowsOne', { id: 1, balance: visibleBalance(ss.id, r) })
      break
    }
    case 'alter':
      s.hasNote.pendingBy = ss.id
      out(ss, 'alter')
      break
    case 'index':
      out(ss, 'index')
      break
    case 'lock':
      out(ss, 'lock')
      break
  }
}

function addLocker(s: LockState, r: Row, by: SessionId, mode: RowMode) {
  const mine = r.lockers.find((l) => l.by === by)
  if (mine) {
    // A stronger lock replaces the weaker one held by the same transaction.
    const order: RowMode[] = ['KeyShare', 'Share', 'NoKeyUpdate', 'Update']
    if (order.indexOf(mode) > order.indexOf(mine.mode)) mine.mode = mode
  } else r.lockers.push({ by, mode })
  if (r.lockers.length > 1 && r.multi === null) r.multi = s.nextMulti++
}

/** After locks are released, wake waiters in queue order until nothing changes. */
function wake(s: LockState) {
  let progress = true
  while (progress) {
    progress = false
    const waiting = SESSIONS.map((id) => s.sessions[id])
      .filter((x) => x.wait)
      .sort((a, b) => a.wait!.seq - b.wait!.seq)
    for (const ss of waiting) {
      const w = ss.wait!
      const before = JSON.stringify(ss.wait)
      const done = attempt(s, ss, w.stmt, w.seq)
      if (done || JSON.stringify(ss.wait) !== before) {
        progress = true
        break
      }
    }
  }
}

export function run(prev: LockState, id: SessionId, st: Statement): LockState {
  const s = clone(prev)
  const ss = s.sessions[id]
  if (ss.status === 'waiting') return prev
  if (st.id === 'commit' || st.id === 'rollback') {
    ss.transcript.push({ kind: 'sql', code: st.id })
    if (ss.status === 'idle') {
      ss.transcript.push({ kind: 'notice', code: 'noTx' })
      out(ss, st.id === 'commit' ? 'COMMIT' : 'ROLLBACK')
      return s
    }
    const commit = st.id === 'commit' && ss.status === 'inTx'
    out(ss, commit ? 'COMMIT' : 'ROLLBACK')
    releaseAll(s, ss, commit)
    ss.status = 'idle'
    wake(s)
    return s
  }
  begin(ss)
  ss.transcript.push({ kind: 'sql', code: st.id, arg: st.mode ? { mode: st.mode } : undefined })
  if (ss.status === 'aborted') {
    err(ss, 'aborted')
    return s
  }
  const need = needsOf(st)
  if (need.table) s.lastRequest = { s: id, mode: need.table }
  attempt(s, ss, st, s.seq++)
  wake(s)
  return s
}

/** Ctrl+C in a waiting session: the statement is cancelled and the transaction aborted. */
export function cancel(prev: LockState, id: SessionId): LockState {
  const s = clone(prev)
  const ss = s.sessions[id]
  if (ss.status !== 'waiting') return prev
  err(ss, 'cancel')
  abort(s, ss)
  wake(s)
  return s
}

export function setLockTimeout(prev: LockState, id: SessionId, on: boolean): LockState {
  const s = clone(prev)
  const ss = s.sessions[id]
  if (ss.status === 'waiting') return prev
  ss.lockTimeout = on
  ss.transcript.push({ kind: 'sql', code: on ? 'setTimeout' : 'resetTimeout' })
  if (ss.status === 'aborted') err(ss, 'aborted')
  else out(ss, 'SET')
  return s
}

/** pg_locks rows: [session, locktype, target, mode, granted]. */
export function pgLocks(s: LockState): { s: SessionId; locktype: 'relation' | 'virtualxid' | 'transactionid' | 'tuple'; target: string; mode: TableMode | 'ShareLock'; granted: boolean }[] {
  const rows: ReturnType<typeof pgLocks> = []
  for (const id of SESSIONS) {
    const ss = s.sessions[id]
    if (ss.status === 'idle') continue
    for (const m of ss.tableLocks) rows.push({ s: id, locktype: 'relation', target: 'accounts', mode: m, granted: true })
    rows.push({ s: id, locktype: 'virtualxid', target: `${ss.vxid}/${id === 'A' ? 21 : id === 'B' ? 34 : 9}`, mode: 'ExclusiveLock', granted: true })
    if (ss.xid !== null) rows.push({ s: id, locktype: 'transactionid', target: String(ss.xid), mode: 'ExclusiveLock', granted: true })
    const w = ss.wait
    if (w?.kind === 'table') rows.push({ s: id, locktype: 'relation', target: 'accounts', mode: needsOf(w.stmt).table!, granted: false })
    if (w?.kind === 'row') {
      const need = needsOf(w.stmt)
      rows.push({ s: id, locktype: 'relation', target: 'accounts', mode: need.table!, granted: true })
      rows.push({ s: id, locktype: 'tuple', target: `accounts (0,${w.row})`, mode: TUPLE_LOCK_MODE[need.row!.mode], granted: true })
      const h = blockers(s, id)[0]
      rows.push({ s: id, locktype: 'transactionid', target: String(h ? s.sessions[h].xid : '?'), mode: 'ShareLock', granted: false })
    }
  }
  // tableLocks already contains the granted relation lock for row waits; drop duplicates
  return rows.filter((r, i) => rows.findIndex((x) => x.s === r.s && x.locktype === r.locktype && x.target === r.target && x.mode === r.mode && x.granted === r.granted) === i)
}
