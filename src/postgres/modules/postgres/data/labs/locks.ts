import type { OracleBridge } from '../../../../types'
import type { LabInfo } from '../../../types'
import type { LockEvent, LockFlag, RowMode, SessionId, StatementId, TableMode } from '../../../../sim/locks'
import { PIDS } from '../../../../sim/locks'

/**
 * Lock Lab: every word the lab shows. The model lives in src/sim/locks.ts.
 * Facts checked against the PG 19 docs: 13.3 "Explicit Locking" (Tables 13.2 and 13.3, the commands per
 * mode, REPACK), 19.12 "Lock Management" (deadlock_timeout 1s, max_locks_per_transaction 128),
 * log_lock_waits on by default (PG 19), pg_stat_lock (PG 19), pgrowlocks output.
 */
export const lockInfo: LabInfo = {
  id: 'locks',
  title: 'Lock Lab',
  summary: 'Three sessions, one table. Make writers wait on a row, watch a SELECT queue behind an ALTER TABLE, set lock_timeout, share a row with a multixact, and cause a deadlock.',
  since: { since: 19, note: 'log_lock_waits is on by default and pg_stat_lock is new in PG 19. Everything else works the same in older releases.' },
}

export const lockIntro =
  'PostgreSQL has two kinds of locks. Table locks (8 modes) live in a shared lock table and are listed in pg_locks. Row locks are written into the row itself, in its t_xmax field, so locking a million rows costs no memory. A session that needs a row someone else has locked waits for that other transaction to end. Run statements in sessions A, B and C. Each session runs inside a transaction (BEGIN is sent for you) until you COMMIT or ROLLBACK.'

export const lockOracle: OracleBridge = {
  oracle: 'TM and TX enqueues; row locks in the block ITL',
  postgres: '8 table lock modes in pg_locks; row locks in t_xmax',
  explanation:
    'The ideas match: Oracle also keeps row locks in the data block (the ITL and the row lock byte) and makes a blocked session wait on the holder\'s transaction ("enq: TX - row lock contention"). In PostgreSQL the same wait shows as wait_event = transactionid in pg_stat_activity and a not-granted ShareLock on a transactionid in pg_locks. Readers never wait for writers in either database.',
  gotchas: [
    'Oracle DDL fails at once with ORA-00054 when the table is busy (unless ddl_lock_timeout is set). PostgreSQL DDL waits, and every query that arrives after it queues behind it. Always SET lock_timeout before DDL on a busy table.',
    'On a deadlock, Oracle rolls back only the statement (ORA-00060). PostgreSQL aborts the whole transaction: you must ROLLBACK and retry it.',
    'PostgreSQL never escalates row locks to a table lock, so there is no lock escalation to tune.',
  ],
}

/** The 8 modes in docs order, with the SQL name and the commands that take each (PG 19 docs, 13.3.1). */
export const lockModes: Record<TableMode, { sql: string; takenBy: string }> = {
  AccessShareLock: { sql: 'ACCESS SHARE', takenBy: 'SELECT' },
  RowShareLock: { sql: 'ROW SHARE', takenBy: 'SELECT ... FOR UPDATE / FOR SHARE' },
  RowExclusiveLock: { sql: 'ROW EXCLUSIVE', takenBy: 'INSERT, UPDATE, DELETE, MERGE' },
  ShareUpdateExclusiveLock: { sql: 'SHARE UPDATE EXCLUSIVE', takenBy: 'VACUUM, ANALYZE, CREATE INDEX CONCURRENTLY, REPACK (CONCURRENTLY) for most of its run' },
  ShareLock: { sql: 'SHARE', takenBy: 'CREATE INDEX (without CONCURRENTLY)' },
  ShareRowExclusiveLock: { sql: 'SHARE ROW EXCLUSIVE', takenBy: 'CREATE TRIGGER, some ALTER TABLE forms' },
  ExclusiveLock: { sql: 'EXCLUSIVE', takenBy: 'REFRESH MATERIALIZED VIEW CONCURRENTLY' },
  AccessExclusiveLock: { sql: 'ACCESS EXCLUSIVE', takenBy: 'DROP, TRUNCATE, VACUUM FULL, REPACK, most ALTER TABLE; LOCK TABLE default' },
}

export const rowModeNames: Record<RowMode, string> = {
  KeyShare: 'For Key Share',
  Share: 'For Share',
  NoKeyUpdate: 'No Key Update',
  Update: 'Update',
}

export const lockStatements: { id: StatementId; label: string; sql: string; explain: string }[] = [
  { id: 'select', label: 'SELECT', sql: 'SELECT * FROM accounts;', explain: 'Takes ACCESS SHARE on the table. It conflicts only with ACCESS EXCLUSIVE, so a reader waits only for things like ALTER TABLE, never for writers.' },
  { id: 'update1', label: 'UPDATE id 1', sql: 'UPDATE accounts SET balance = balance - 10 WHERE id = 1;', explain: 'ROW EXCLUSIVE on the table, then a row lock on id 1: the session\'s XID goes into the row\'s t_xmax. The key does not change, so the row lock is No Key Update.' },
  { id: 'update2', label: 'UPDATE id 2', sql: 'UPDATE accounts SET balance = balance - 10 WHERE id = 2;', explain: 'Same as above, on row id 2.' },
  { id: 'share1', label: 'FOR SHARE id 1', sql: 'SELECT * FROM accounts WHERE id = 1 FOR SHARE;', explain: 'ROW SHARE on the table and a For Share row lock. Several sessions can share a row; when they do, t_xmax holds a multixact ID that lists them (stored in pg_multixact).' },
  { id: 'alter', label: 'ALTER TABLE', sql: 'ALTER TABLE accounts ADD COLUMN note text;', explain: 'Needs ACCESS EXCLUSIVE, which conflicts with everything, even SELECT. While it waits, it sits in the queue, and later requests that conflict with it wait behind it.' },
  { id: 'index', label: 'CREATE INDEX', sql: 'CREATE INDEX ON accounts (balance);', explain: 'SHARE mode: reads continue, but INSERT, UPDATE and DELETE wait until this transaction ends. CREATE INDEX CONCURRENTLY avoids that (and cannot run inside a transaction block).' },
  { id: 'lock', label: 'LOCK TABLE', sql: 'LOCK TABLE accounts IN … MODE;', explain: 'Takes the chosen table lock mode explicitly, so you can try every cell of the conflict table.' },
  { id: 'commit', label: 'COMMIT', sql: 'COMMIT;', explain: 'Ends the transaction and releases all its locks. Waiting sessions are woken in queue order.' },
  { id: 'rollback', label: 'ROLLBACK', sql: 'ROLLBACK;', explain: 'Ends the transaction, undoes its changes and releases its locks.' },
]

export const lockSql = (code: string, arg?: Record<string, string | number>) => {
  if (code === 'begin') return 'BEGIN;'
  if (code === 'lock') return `LOCK TABLE accounts IN ${lockModes[(arg?.mode as TableMode) ?? 'AccessExclusiveLock'].sql} MODE;`
  if (code === 'setTimeout') return "SET lock_timeout = '2s';"
  if (code === 'resetTimeout') return 'RESET lock_timeout;'
  return lockStatements.find((s) => s.id === code)?.sql ?? code
}

const pid = (s: SessionId) => PIDS[s]
const what = (w: 'transaction' | 'relation', xid?: number) => (w === 'transaction' ? `transaction ${xid}` : 'relation 16384 of database 16385')

export function deadlockDetail(e: Extract<LockEvent, { kind: 'deadlock' }>): string {
  return e.cycle.map((c, i) => `${i === 0 ? 'DETAIL:  ' : '         '}Process ${pid(c.s)} waits for ${c.mode} on ${what(c.what, c.xid)}; blocked by process ${pid(c.waitsFor)}.`).join('\n')
}

/** psql output lines (the error texts are the server's real messages). */
export const lockOutput: Record<string, string> = {
  BEGIN: 'BEGIN',
  COMMIT: 'COMMIT',
  ROLLBACK: 'ROLLBACK',
  SET: 'SET',
  update: 'UPDATE 1',
  alter: 'ALTER TABLE',
  index: 'CREATE INDEX',
  lock: 'LOCK TABLE',
  lockTimeout: 'ERROR:  canceling statement due to lock timeout',
  deadlock: 'ERROR:  deadlock detected',
  aborted: 'ERROR:  current transaction is aborted, commands ignored until end of transaction block',
  cancel: 'ERROR:  canceling statement due to user request',
  noTx: 'WARNING:  there is no transaction in progress',
}

export function lockLogLine(e: LockEvent): string {
  switch (e.kind) {
    case 'lockWait':
      return `LOG:  process ${pid(e.s)} still waiting for ${e.mode} on ${what(e.what, e.xid)} after 1000.112 ms`
    case 'acquired':
      return `LOG:  process ${pid(e.s)} acquired ${e.mode} on ${what(e.what, e.xid)}`
    case 'deadlock':
      return `ERROR:  deadlock detected\n${deadlockDetail(e)}\nHINT:  See server log for query details.`
  }
}

export const lockLabels = {
  sessionTitle: (s: SessionId) => `Session ${s} · pid ${PIDS[s]}`,
  status: { idle: 'idle', inTx: 'idle in transaction', waiting: 'waiting', aborted: 'idle in transaction (aborted)' } as Record<string, string>,
  waitingFor: (mode: string, w: 'transaction' | 'relation', xid?: number) => (w === 'transaction' ? `waiting for ${mode} on transaction ${xid}` : `waiting for ${mode} on accounts`),
  blockedBy: (pids: string) => `blocked by ${pids}`,
  cancel: 'Cancel (Ctrl+C)',
  lockTimeout: "lock_timeout = '2s'",
  lockMode: 'LOCK TABLE mode',
  run: 'Run',
  matrixTitle: 'Table lock conflicts (PG 19 docs, Table 13.2)',
  matrixNote: 'Row: the mode being requested. Column: a mode another session already holds. ✕ means the request must wait. The last request is highlighted, with the modes other sessions hold.',
  requested: 'Requested',
  held: 'Held by others',
  conflict: 'conflict',
  ok: 'no conflict',
  takenBy: 'Taken by',
  logTitle: 'Server log (log_lock_waits is on by default in PG 19; deadlock_timeout = 1s)',
  logEmpty: 'Nothing logged yet. Waits are logged once they last longer than deadlock_timeout.',
  dbaSees: 'What a DBA would see',
  banner: 'psql (19) · database appdb',
  reset: 'Reset the lab',
  rowsHeader: (note: boolean) => (note ? ' id | balance | note' : ' id | balance'),
  rowsRule: (note: boolean) => (note ? '----+---------+------' : '----+---------'),
}

export const lockMonitors = {
  locks: {
    title: 'pg_locks',
    sql: "SELECT pid, locktype,\n       CASE locktype WHEN 'relation' THEN relation::regclass::text\n                     WHEN 'tuple' THEN relation::regclass || ' (' || page || ',' || tuple || ')'\n                     WHEN 'transactionid' THEN transactionid::text\n                     ELSE virtualxid END AS target,\n       mode, granted\n  FROM pg_locks WHERE pid <> pg_backend_pid() ORDER BY pid, granted DESC;",
    columns: ['pid', 'locktype', 'target', 'mode', 'granted'],
  },
  activity: {
    title: 'Who is blocked by whom',
    sql: "SELECT pid, state, wait_event_type, wait_event, pg_blocking_pids(pid) AS blocked_by\n  FROM pg_stat_activity\n WHERE backend_type = 'client backend' AND pid <> pg_backend_pid();",
    columns: ['pid', 'state', 'wait_event_type', 'wait_event', 'blocked_by'],
  },
  rowlocks: {
    title: 'Row locks (pgrowlocks extension)',
    sql: "SELECT locked_row, locker, multi, xids, modes, pids FROM pgrowlocks('accounts');",
    columns: ['locked_row', 'locker', 'multi', 'xids', 'modes', 'pids'],
  },
  stat: {
    title: 'pg_stat_lock (new in PG 19)',
    sql: "SELECT locktype, waits FROM pg_stat_lock WHERE locktype IN ('relation', 'transactionid');\n-- counts lock waits that lasted longer than deadlock_timeout",
    columns: ['locktype', 'waits'],
  },
}

export interface LockChallenge {
  id: string
  flag: LockFlag
  prompt: string
  hint: string
  explanation: string
}

export const lockChallenges: LockChallenge[] = [
  {
    id: 'rowWait',
    flag: 'rowWait',
    prompt: 'Make one session wait for another on the same row.',
    hint: 'UPDATE id 1 in A, then UPDATE id 1 in B.',
    explanation: 'B waits for ShareLock on A\'s transaction ID, not on the row: the row only says "xmax = A". pg_locks also shows B holding the tuple lock, which keeps it first in line if C comes along. COMMIT or ROLLBACK in A and B goes ahead.',
  },
  {
    id: 'reader',
    flag: 'readerNotBlocked',
    prompt: 'Read a row that another session is updating, without waiting.',
    hint: 'While A has an uncommitted UPDATE, run SELECT in C.',
    explanation: 'Readers never wait for writers: C sees the last committed version (MVCC). The only table lock a plain SELECT waits for is ACCESS EXCLUSIVE.',
  },
  {
    id: 'multi',
    flag: 'multixact',
    prompt: 'Have two sessions lock the same row together.',
    hint: 'FOR SHARE id 1 in A and in B.',
    explanation: 'Only one XID fits in t_xmax, so PostgreSQL creates a multixact: an ID that stands for a list of lockers, kept in pg_multixact. Multixacts age and need freezing too (mxid_age, autovacuum_multixact_freeze_max_age).',
  },
  {
    id: 'share',
    flag: 'writeBlockedByShare',
    prompt: 'See a plain CREATE INDEX block writes.',
    hint: 'CREATE INDEX in A (keep the transaction open), then an UPDATE in B.',
    explanation: 'SHARE conflicts with ROW EXCLUSIVE: no INSERT, UPDATE or DELETE until the index build ends. On a live table, use CREATE INDEX CONCURRENTLY (SHARE UPDATE EXCLUSIVE), which lets writes continue.',
  },
  {
    id: 'queue',
    flag: 'queuedBehind',
    prompt: 'Make a plain SELECT wait, although nobody holds a lock that conflicts with it.',
    hint: 'SELECT in A (stay in the transaction), ALTER TABLE in B, then SELECT in C.',
    explanation: 'C is not blocked by A: it is queued behind B\'s ACCESS EXCLUSIVE request. That is how one ALTER TABLE behind a long transaction takes a whole application down. pg_blocking_pids(C) lists B.',
  },
  {
    id: 'timeout',
    flag: 'lockTimeout',
    prompt: 'Run the ALTER TABLE so that it gives up instead of blocking everyone.',
    hint: "Turn on lock_timeout in the session first, then run ALTER TABLE while another session holds a lock.",
    explanation: "With lock_timeout = '2s' the DDL fails after 2 seconds and the queue behind it drains. Retry it later in a loop. This is the standard way to run migrations on busy tables.",
  },
  {
    id: 'deadlock',
    flag: 'deadlock',
    prompt: 'Cause a deadlock.',
    hint: 'A updates id 1, B updates id 2, then A updates id 2 and B updates id 1.',
    explanation: 'After deadlock_timeout (1 s) a waiting session checks the wait-for graph, finds the cycle and aborts its own transaction. The other one goes on. The fix in the application is to lock rows in the same order everywhere, and to retry on SQLSTATE 40P01.',
  },
]
