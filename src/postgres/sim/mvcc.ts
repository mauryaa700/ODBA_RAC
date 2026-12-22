/**
 * MVCC Lab engine: two sessions, one small table, real PostgreSQL visibility rules.
 *
 * Pure logic, no user-facing text: results carry codes and numbers, and the lab's
 * data file (modules/postgres/data/labs/mvcc.ts) turns them into words.
 *
 * What it models (READ COMMITTED and REPEATABLE READ):
 * - XIDs assigned at the first write; snapshots (xmin, xmax, xip) per statement or per transaction.
 * - The heap visibility check against a snapshot (HeapTupleSatisfiesMVCC, simplified:
 *   no command IDs, no hint bits, no subtransactions).
 * - UPDATE = set xmax on the old version + insert a new one; DELETE = set xmax.
 * - A writer that meets a row whose xmax is a running transaction waits for it.
 *   When it ends: READ COMMITTED re-checks the newest version (EvalPlanQual);
 *   REPEATABLE READ fails with a serialization error if the other one committed.
 * SERIALIZABLE (SSI) is not modelled.
 */

export type Iso = 'read committed' | 'repeatable read'
export type SessionId = 'A' | 'B'
export type XStatus = 'in progress' | 'committed' | 'aborted'

export interface Row {
  id: number
  owner: string
  balance: number
}

export interface Version {
  lp: number
  xmin: number
  xmax: number
  /** lp of the newer version (t_ctid), when this one was updated. */
  next?: number
  row: Row
}

export interface Snapshot {
  xmin: number
  xmax: number
  xip: number[]
}

export type Stmt =
  | { kind: 'begin'; iso: Iso }
  | { kind: 'select' }
  | { kind: 'update'; rowId: number; delta: number }
  | { kind: 'delete'; rowId: number }
  | { kind: 'insert'; row: Row }
  | { kind: 'commit' }
  | { kind: 'rollback' }

/** Visibility explanation codes, worded by the lab data. */
export type ReasonCode =
  | 'own-insert'
  | 'xmin-committed'
  | 'xmin-running'
  | 'xmin-after'
  | 'xmin-aborted'
  | 'xmax-none'
  | 'xmax-own'
  | 'xmax-running'
  | 'xmax-after'
  | 'xmax-aborted'
  | 'xmax-committed'

export interface Visibility {
  visible: boolean
  reasons: { code: ReasonCode; xid: number }[]
}

/** What a statement produced, for the session's console. Codes are worded by the lab data. */
export type Output =
  | { kind: 'rows'; rows: Row[] }
  | { kind: 'tag'; tag: string }
  | { kind: 'error'; code: 'serialization' | 'aborted-tx' }
  | { kind: 'warning'; code: 'already-in-tx' | 'no-tx' }
  | { kind: 'waiting'; xid: number }

/** Things that happened, for the explanation panel. */
export type EventCode =
  | 'begin'
  | 'snapshot'
  | 'xid'
  | 'select'
  | 'insert'
  | 'update'
  | 'delete'
  | 'update-none'
  | 'blocked'
  | 'epq'
  | 'proceed-after-abort'
  | 'serialization'
  | 'commit'
  | 'rollback'
  | 'aborted-tx'
  | 'autocommit'

export interface LabEvent {
  session: SessionId
  code: EventCode
  xid?: number
  other?: number
}

interface Pending {
  stmt: Extract<Stmt, { kind: 'update' | 'delete' }>
  lp: number
  autocommit: boolean
}

export interface ConsoleLine {
  prompt: string
  sql: Stmt
  output: Output[]
}

export interface Session {
  id: SessionId
  pid: number
  inTx: boolean
  iso: Iso
  xid: number | null
  vxid: string
  snapshot: Snapshot | null
  failed: boolean
  waitingFor: number | null
  pending: Pending | null
  /** Tables this transaction has locked (for the pg_locks monitor). */
  locks: ('AccessShareLock' | 'RowExclusiveLock')[]
  lastStmt: Stmt | null
  console: ConsoleLine[]
  /** Values seen by the previous SELECT in this transaction (row id → balance), to spot non-repeatable reads. */
  seen: Record<number, number> | null
}

export type Flag =
  | 'readerNotBlocked'
  | 'nonRepeatableRead'
  | 'repeatableReadStable'
  | 'writerWaited'
  | 'serializationFailure'
  | 'rolledBackVersion'
  | 'epq'

export interface MvccState {
  nextXid: number
  xact: Record<number, XStatus>
  versions: Version[]
  sessions: Record<SessionId, Session>
  events: LabEvent[]
  flags: Flag[]
  vxidCounter: number
}

export const INITIAL_XID = 740

export function initialState(rows: Row[]): MvccState {
  return {
    nextXid: 750,
    xact: { [INITIAL_XID]: 'committed' },
    versions: rows.map((row, i) => ({ lp: i + 1, xmin: INITIAL_XID, xmax: 0, row })),
    sessions: { A: newSession('A', 4101), B: newSession('B', 4102) },
    events: [],
    flags: [],
    vxidCounter: 10,
  }
}

function newSession(id: SessionId, pid: number): Session {
  return {
    id,
    pid,
    inTx: false,
    iso: 'read committed',
    xid: null,
    vxid: '',
    snapshot: null,
    failed: false,
    waitingFor: null,
    pending: null,
    locks: [],
    lastStmt: null,
    console: [],
    seen: null,
  }
}

const clone = (s: MvccState): MvccState => structuredClone(s)

function status(st: MvccState, xid: number): XStatus {
  return st.xact[xid] ?? 'aborted'
}

/** A transaction counts as finished for a snapshot if it committed and is not in the snapshot's in-progress list. */
function committedForSnapshot(st: MvccState, xid: number, snap: Snapshot): boolean {
  return xid < snap.xmax && !snap.xip.includes(xid) && status(st, xid) === 'committed'
}

export function takeSnapshot(st: MvccState): Snapshot {
  const running = Object.entries(st.xact)
    .filter(([, v]) => v === 'in progress')
    .map(([k]) => Number(k))
  const xmax = st.nextXid
  return { xmin: Math.min(xmax, ...running), xmax, xip: running }
}

/** The heap visibility check, with the reasons it gives. */
export function visibility(st: MvccState, v: Version, ownXid: number | null, snap: Snapshot): Visibility {
  const reasons: Visibility['reasons'] = []
  if (ownXid !== null && v.xmin === ownXid) reasons.push({ code: 'own-insert', xid: v.xmin })
  else if (status(st, v.xmin) === 'aborted') return { visible: false, reasons: [{ code: 'xmin-aborted', xid: v.xmin }] }
  else if (committedForSnapshot(st, v.xmin, snap)) reasons.push({ code: 'xmin-committed', xid: v.xmin })
  else if (status(st, v.xmin) === 'in progress') return { visible: false, reasons: [{ code: 'xmin-running', xid: v.xmin }] }
  else return { visible: false, reasons: [{ code: 'xmin-after', xid: v.xmin }] }

  if (v.xmax === 0) return { visible: true, reasons: [...reasons, { code: 'xmax-none', xid: 0 }] }
  if (ownXid !== null && v.xmax === ownXid) return { visible: false, reasons: [...reasons, { code: 'xmax-own', xid: v.xmax }] }
  const xs = status(st, v.xmax)
  if (xs === 'aborted') return { visible: true, reasons: [...reasons, { code: 'xmax-aborted', xid: v.xmax }] }
  if (xs === 'in progress') return { visible: true, reasons: [...reasons, { code: 'xmax-running', xid: v.xmax }] }
  if (committedForSnapshot(st, v.xmax, snap)) return { visible: false, reasons: [...reasons, { code: 'xmax-committed', xid: v.xmax }] }
  return { visible: true, reasons: [...reasons, { code: 'xmax-after', xid: v.xmax }] }
}

/** The snapshot the session's next statement would use (for the "seen by" columns). */
export function viewSnapshot(st: MvccState, id: SessionId): Snapshot {
  const s = st.sessions[id]
  if (s.inTx && s.iso === 'repeatable read' && s.snapshot) return s.snapshot
  return takeSnapshot(st)
}

export function promptFor(s: Session): string {
  if (s.failed) return 'appdb=!#'
  return s.inTx ? 'appdb=*#' : 'appdb=#'
}

function flag(st: MvccState, f: Flag) {
  if (!st.flags.includes(f)) st.flags.push(f)
}

function ensureTx(st: MvccState, s: Session): boolean {
  if (s.inTx) return false
  s.inTx = true
  s.iso = 'read committed'
  s.vxid = `${s.id === 'A' ? 3 : 4}/${st.vxidCounter++}`
  s.seen = null
  return true
}

function statementSnapshot(st: MvccState, s: Session): Snapshot {
  if (s.iso === 'repeatable read' && s.snapshot) return s.snapshot
  s.snapshot = takeSnapshot(st)
  st.events.push({ session: s.id, code: 'snapshot' })
  return s.snapshot
}

function assignXid(st: MvccState, s: Session) {
  if (s.xid !== null) return
  s.xid = st.nextXid++
  st.xact[s.xid] = 'in progress'
  st.events.push({ session: s.id, code: 'xid', xid: s.xid })
}

function lock(s: Session, l: Session['locks'][number]) {
  if (!s.locks.includes(l)) s.locks.push(l)
}

function endTx(st: MvccState, s: Session, outcome: 'committed' | 'aborted') {
  const xid = s.xid
  if (xid !== null) st.xact[xid] = outcome
  if (outcome === 'aborted' && xid !== null && st.versions.some((v) => v.xmin === xid)) flag(st, 'rolledBackVersion')
  s.inTx = false
  s.xid = null
  s.vxid = ''
  s.snapshot = null
  s.failed = false
  s.locks = []
  s.seen = null
  if (xid !== null) wakeWaiters(st, xid)
}

/** Runs one statement in a session and returns the new state. */
export function run(prev: MvccState, id: SessionId, stmt: Stmt): MvccState {
  const st = clone(prev)
  st.events = []
  const s = st.sessions[id]
  if (s.waitingFor !== null) return prev
  const line: ConsoleLine = { prompt: promptFor(s), sql: stmt, output: [] }
  s.console.push(line)
  s.lastStmt = stmt
  const out = (o: Output) => line.output.push(o)

  if (s.failed && stmt.kind !== 'rollback' && stmt.kind !== 'commit') {
    out({ kind: 'error', code: 'aborted-tx' })
    st.events.push({ session: id, code: 'aborted-tx' })
    return st
  }

  switch (stmt.kind) {
    case 'begin':
      if (s.inTx) {
        out({ kind: 'warning', code: 'already-in-tx' })
        return st
      }
      ensureTx(st, s)
      s.iso = stmt.iso
      out({ kind: 'tag', tag: 'BEGIN' })
      st.events.push({ session: id, code: 'begin' })
      return st
    case 'commit':
    case 'rollback': {
      if (!s.inTx) {
        out({ kind: 'warning', code: 'no-tx' })
        return st
      }
      const commit = stmt.kind === 'commit' && !s.failed
      const xid = s.xid
      endTx(st, s, commit ? 'committed' : 'aborted')
      out({ kind: 'tag', tag: commit ? 'COMMIT' : 'ROLLBACK' })
      st.events.unshift({ session: id, code: commit ? 'commit' : 'rollback', xid: xid ?? undefined })
      return st
    }
  }

  const autocommit = ensureTx(st, s)
  const snap = statementSnapshot(st, s)

  if (stmt.kind === 'select') {
    lock(s, 'AccessShareLock')
    const rows = st.versions.filter((v) => visibility(st, v, s.xid, snap).visible).map((v) => v.row)
    rows.sort((a, b) => a.id - b.id)
    out({ kind: 'rows', rows })
    st.events.push({ session: id, code: 'select' })
    noteSelect(st, s, rows)
  } else if (stmt.kind === 'insert') {
    lock(s, 'RowExclusiveLock')
    assignXid(st, s)
    st.versions.push({ lp: nextLp(st), xmin: s.xid!, xmax: 0, row: { ...stmt.row } })
    out({ kind: 'tag', tag: 'INSERT 0 1' })
    st.events.push({ session: id, code: 'insert', xid: s.xid! })
  } else {
    lock(s, 'RowExclusiveLock')
    assignXid(st, s)
    const target = st.versions.find((v) => v.row.id === stmt.rowId && visibility(st, v, s.xid, snap).visible)
    if (!target) {
      out({ kind: 'tag', tag: stmt.kind === 'update' ? 'UPDATE 0' : 'DELETE 0' })
      st.events.push({ session: id, code: 'update-none' })
    } else {
      tryWrite(st, s, { stmt, lp: target.lp, autocommit }, out)
      if (s.waitingFor !== null) return st
    }
  }
  if (autocommit) {
    endTx(st, s, 'committed')
    st.events.push({ session: id, code: 'autocommit' })
  }
  return st
}

function nextLp(st: MvccState): number {
  return Math.max(0, ...st.versions.map((v) => v.lp)) + 1
}

function byLp(st: MvccState, lp: number): Version {
  return st.versions.find((v) => v.lp === lp)!
}

/** Follows t_ctid to the newest version of a row. */
function newest(st: MvccState, v: Version): Version {
  let cur = v
  while (cur.next !== undefined && status(st, cur.xmax) === 'committed') cur = byLp(st, cur.next)
  return cur
}

/** Applies an UPDATE or DELETE to version `lp`, waiting or failing as PostgreSQL would. */
function tryWrite(st: MvccState, s: Session, p: Pending, out: (o: Output) => void) {
  let target = byLp(st, p.lp)
  const xs = target.xmax === 0 ? null : status(st, target.xmax)

  if (xs === 'in progress' && target.xmax !== s.xid) {
    s.waitingFor = target.xmax
    s.pending = p
    out({ kind: 'waiting', xid: target.xmax })
    st.events.push({ session: s.id, code: 'blocked', other: target.xmax })
    flag(st, 'writerWaited')
    return
  }
  if (xs === 'committed') {
    // Someone else changed the row after our snapshot was taken.
    if (s.iso === 'repeatable read') {
      s.failed = true
      out({ kind: 'error', code: 'serialization' })
      st.events.push({ session: s.id, code: 'serialization', other: target.xmax })
      flag(st, 'serializationFailure')
      return
    }
    target = newest(st, target)
    st.events.push({ session: s.id, code: 'epq', other: target.xmin })
    flag(st, 'epq')
    if (target.xmax !== 0 && status(st, target.xmax) === 'committed') {
      // The newest version was deleted: nothing left to change.
      out({ kind: 'tag', tag: p.stmt.kind === 'update' ? 'UPDATE 0' : 'DELETE 0' })
      st.events.push({ session: s.id, code: 'update-none' })
      return
    }
    if (target.xmax !== 0 && status(st, target.xmax) === 'in progress' && target.xmax !== s.xid) {
      tryWrite(st, s, { ...p, lp: target.lp }, out)
      return
    }
  }
  if (xs === 'aborted') st.events.push({ session: s.id, code: 'proceed-after-abort', other: target.xmax })

  target.xmax = s.xid!
  if (p.stmt.kind === 'update') {
    const lp = nextLp(st)
    st.versions.push({ lp, xmin: s.xid!, xmax: 0, row: { ...target.row, balance: target.row.balance + p.stmt.delta } })
    target.next = lp
    out({ kind: 'tag', tag: 'UPDATE 1' })
    st.events.push({ session: s.id, code: 'update', xid: s.xid! })
  } else {
    out({ kind: 'tag', tag: 'DELETE 1' })
    st.events.push({ session: s.id, code: 'delete', xid: s.xid! })
  }
}

/** When a transaction ends, sessions waiting for it carry on. */
function wakeWaiters(st: MvccState, xid: number) {
  for (const s of Object.values(st.sessions)) {
    if (s.waitingFor !== xid || !s.pending) continue
    const p = s.pending
    s.waitingFor = null
    s.pending = null
    const line = s.console[s.console.length - 1]
    const out = (o: Output) => line.output.push(o)
    tryWrite(st, s, p, out)
    if (s.waitingFor === null && p.autocommit && !s.failed) {
      endTx(st, s, 'committed')
      st.events.push({ session: s.id, code: 'autocommit' })
    }
  }
}

function noteSelect(st: MvccState, s: Session, rows: Row[]) {
  const values = Object.fromEntries(rows.map((r) => [r.id, r.balance]))
  // Readers are not blocked by an uncommitted change from the other session.
  const otherXid = Object.values(st.sessions).find((o) => o.id !== s.id)?.xid
  if (otherXid != null && st.versions.some((v) => v.xmax === otherXid || v.xmin === otherXid)) flag(st, 'readerNotBlocked')
  if (s.seen && s.iso === 'read committed' && Object.keys(values).some((k) => s.seen![Number(k)] !== undefined && s.seen![Number(k)] !== values[Number(k)]))
    flag(st, 'nonRepeatableRead')
  if (s.iso === 'repeatable read' && s.snapshot) {
    // A newer committed version exists that this snapshot correctly ignores.
    const fresh = takeSnapshot(st)
    const hidden = st.versions.some((v) => !visibility(st, v, s.xid, s.snapshot!).visible && visibility(st, v, s.xid, fresh).visible)
    if (hidden) flag(st, 'repeatableReadStable')
  }
  s.seen = values
}
