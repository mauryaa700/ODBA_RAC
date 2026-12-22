import type { OracleBridge } from '../../../../types'
import type { LabInfo } from '../../../types'
import type { EventCode, Flag, ReasonCode, Row, SessionId, Stmt } from '../../../../sim/mvcc'

/** MVCC Lab: every word the lab shows. The rules themselves live in src/sim/mvcc.ts. */
export const mvccInfo: LabInfo = {
  id: 'mvcc',
  title: 'MVCC Lab: two sessions, one table',
  summary: 'Run statements in two sessions side by side and watch row versions, xmin/xmax, snapshots and waits. Compare READ COMMITTED and REPEATABLE READ.',
}

export const mvccIntro =
  'Two psql sessions share the accounts table. Every UPDATE writes a new row version; every statement (or, in REPEATABLE READ, every transaction) gets a snapshot that decides which versions it sees. Click statements in either session, in any order, and watch the heap below. Try the challenges on the right.'

export const mvccOracle: OracleBridge = {
  oracle: 'Read consistency from undo; SCN-based snapshots; ORA-08177 in SERIALIZABLE',
  postgres: 'Every row version stays in the table with xmin/xmax; snapshots list running XIDs',
  explanation:
    'The results match Oracle in READ COMMITTED: readers never wait for writers, and a second writer waits for the first. The mechanism is different: Oracle rebuilds an old block image from undo, PostgreSQL keeps the old version in the heap and each reader checks xmin and xmax against its snapshot. REPEATABLE READ in PostgreSQL is snapshot isolation, close to Oracle SERIALIZABLE, and fails with a serialization error (SQLSTATE 40001) much like ORA-08177.',
  gotchas: [
    'PostgreSQL REPEATABLE READ never shows phantoms, unlike the SQL standard minimum.',
    'After an error inside a transaction block, PostgreSQL refuses every statement until ROLLBACK. Oracle only rolls back the failed statement.',
  ],
}

export const mvccRows: Row[] = [
  { id: 1, owner: 'Alice', balance: 100 },
  { id: 2, owner: 'Bob', balance: 50 },
]

export interface MvccAction {
  id: string
  label: string
  sql: Record<SessionId, string>
  stmt: Record<SessionId, Stmt>
  /** Only offered when the session is (or is not) inside a transaction block. */
  when?: 'idle' | 'inTx'
}

const both = <T,>(v: T): Record<SessionId, T> => ({ A: v, B: v })

export const mvccActions: MvccAction[] = [
  { id: 'begin', label: 'BEGIN', sql: both('BEGIN;'), stmt: both<Stmt>({ kind: 'begin', iso: 'read committed' }), when: 'idle' },
  {
    id: 'begin-rr',
    label: 'BEGIN ISOLATION LEVEL REPEATABLE READ',
    sql: both('BEGIN ISOLATION LEVEL REPEATABLE READ;'),
    stmt: both<Stmt>({ kind: 'begin', iso: 'repeatable read' }),
    when: 'idle',
  },
  { id: 'select', label: 'SELECT *', sql: both('SELECT * FROM accounts ORDER BY id;'), stmt: both<Stmt>({ kind: 'select' }) },
  {
    id: 'update',
    label: 'UPDATE id 1: +10',
    sql: both('UPDATE accounts SET balance = balance + 10 WHERE id = 1;'),
    stmt: both<Stmt>({ kind: 'update', rowId: 1, delta: 10 }),
  },
  { id: 'delete', label: 'DELETE id 2', sql: both('DELETE FROM accounts WHERE id = 2;'), stmt: both<Stmt>({ kind: 'delete', rowId: 2 }) },
  {
    id: 'insert',
    label: 'INSERT a row',
    sql: { A: "INSERT INTO accounts VALUES (3, 'Carol', 0);", B: "INSERT INTO accounts VALUES (4, 'Dan', 0);" },
    stmt: { A: { kind: 'insert', row: { id: 3, owner: 'Carol', balance: 0 } }, B: { kind: 'insert', row: { id: 4, owner: 'Dan', balance: 0 } } },
  },
  { id: 'commit', label: 'COMMIT', sql: both('COMMIT;'), stmt: both<Stmt>({ kind: 'commit' }), when: 'inTx' },
  { id: 'rollback', label: 'ROLLBACK', sql: both('ROLLBACK;'), stmt: both<Stmt>({ kind: 'rollback' }), when: 'inTx' },
]

/** Server messages, as psql prints them. */
export const mvccMessages = {
  serialization: 'ERROR:  could not serialize access due to concurrent update',
  'aborted-tx': 'ERROR:  current transaction is aborted, commands ignored until end of transaction block',
  'already-in-tx': 'WARNING:  there is already a transaction in progress',
  'no-tx': 'WARNING:  there is no transaction in progress',
  waiting: (xid: number) => `… waiting: this row's xmax is ${xid}, which is still running (lock on transactionid ${xid})`,
}

/** Why a version is or is not visible to a session. */
export const mvccReasons: Record<ReasonCode, (xid: number) => string> = {
  'own-insert': (x) => `created by your own transaction (${x})`,
  'xmin-committed': (x) => `created by ${x}, committed before the snapshot`,
  'xmin-running': (x) => `created by ${x}, still running`,
  'xmin-after': (x) => `created by ${x}, which committed after the snapshot was taken`,
  'xmin-aborted': (x) => `created by ${x}, which rolled back: never visible`,
  'xmax-none': () => 'not deleted (xmax = 0)',
  'xmax-own': (x) => `you deleted or updated it yourself (${x})`,
  'xmax-running': (x) => `deleted/updated by ${x}, still running, so it still counts`,
  'xmax-after': (x) => `deleted/updated by ${x} after the snapshot, so it still counts`,
  'xmax-aborted': (x) => `deleted/updated by ${x}, which rolled back`,
  'xmax-committed': (x) => `deleted/updated by ${x}, committed before the snapshot`,
}

/** What each event means, shown in the "What just happened" panel. */
export const mvccEvents: Record<EventCode, (session: SessionId, xid?: number, other?: number) => string> = {
  begin: (s) => `Session ${s} opened a transaction block. It has only a virtual transaction ID: no real XID until it writes.`,
  snapshot: (s) =>
    `Session ${s} took a snapshot: the list of transactions running right now. Anything they wrote, and anything that commits later, stays invisible to this snapshot.`,
  xid: (s, x) => `Session ${s}'s first write gave its transaction XID ${x}, marked "in progress" in pg_xact.`,
  select: (s) => `Session ${s} read the table. Each version was checked against its snapshot; the "Seen by ${s}" column shows why each one was kept or skipped.`,
  insert: (s, x) => `A new version with xmin = ${x} was added. Until ${x} commits, only session ${s} can see it.`,
  update: (_s, x) =>
    `UPDATE did not change the row in place: the old version got xmax = ${x} and a new version with xmin = ${x} was written. The other session still sees the old one until ${x} commits.`,
  delete: (_s, x) => `DELETE only set xmax = ${x} on the version. The row is still in the table, and the other session still sees it until ${x} commits.`,
  'update-none': (s) => `Session ${s} found no visible row to change, so 0 rows were affected.`,
  blocked: (s, _x, o) =>
    `Session ${s} wants to change a row whose xmax is ${o}, a transaction that is still running. It waits on a lock for transaction ${o}, and continues when ${o} commits or rolls back. Readers never wait like this.`,
  epq: (s, _x, o) =>
    `The row was changed by a transaction that committed while session ${s} waited. In READ COMMITTED, PostgreSQL follows t_ctid to the newest version (created by ${o}), checks the WHERE clause again, and updates that one. This is called EvalPlanQual: no update is lost.`,
  'proceed-after-abort': (s, _x, o) => `Transaction ${o} rolled back, so its xmax does not count. Session ${s} changes the original version.`,
  serialization: (s, _x, o) =>
    `REPEATABLE READ cannot update a row that ${o} changed after session ${s}'s snapshot: doing so would silently overwrite a change it never saw. The transaction is now aborted; only ROLLBACK is accepted. Retry the whole transaction.`,
  commit: (s, x) =>
    x ? `Transaction ${x} is now "committed" in pg_xact. New snapshots treat its changes as visible; anyone waiting for it carries on.` : `Session ${s} committed a transaction that never wrote, so nothing changed.`,
  rollback: (s, x) =>
    x
      ? `Transaction ${x} is now "aborted" in pg_xact. Nothing was undone: its row versions stay in the table, invisible to everyone, until VACUUM removes them.`
      : `Session ${s} rolled back a transaction that never wrote.`,
  'aborted-tx': (s) => `Session ${s} is in a failed transaction block (prompt "!"). PostgreSQL ignores every statement until ROLLBACK.`,
  autocommit: (s) => `Session ${s} was not inside BEGIN, so the statement ran in its own transaction and committed at once.`,
}

export const mvccLabels = {
  heapTitle: 'Heap: every row version in accounts (page 0)',
  heapNote: 'Nothing is ever overwritten. Old versions stay until VACUUM removes them.',
  xactTitle: 'pg_xact: transaction status',
  explainTitle: 'What just happened',
  explainEmpty: 'Run a statement in session A or B.',
  seenBy: (s: SessionId) => `Seen by ${s}`,
  seenByHelp: (s: SessionId) => `Whether session ${s}'s next SELECT would return this version, using its current snapshot (REPEATABLE READ) or a fresh one (READ COMMITTED).`,
  sessionTitle: (s: SessionId, pid: number) => `Session ${s} · pid ${pid}`,
  waiting: (xid: number) => `waiting for transaction ${xid}`,
  reset: 'Reset the lab',
}

export const mvccMonitors = {
  activity: {
    title: 'pg_stat_activity',
    sql: "SELECT pid, state, wait_event_type, wait_event, backend_xid, backend_xmin, query\n  FROM pg_stat_activity WHERE datname = 'appdb' AND backend_type = 'client backend';",
    columns: ['pid', 'state', 'wait_event_type', 'wait_event', 'backend_xid', 'backend_xmin', 'query'],
  },
  locks: {
    title: 'pg_locks',
    sql: "SELECT pid, locktype, relation::regclass, virtualxid, transactionid, mode, granted\n  FROM pg_locks WHERE database IS NULL OR database = (SELECT oid FROM pg_database WHERE datname = 'appdb');",
    columns: ['pid', 'locktype', 'relation', 'virtualxid', 'transactionid', 'mode', 'granted'],
  },
  heapSql:
    "SELECT lp, t_xmin, t_xmax, t_ctid\n  FROM heap_page_items(get_raw_page('accounts', 0));   -- needs the pageinspect extension",
}

export interface MvccChallenge {
  id: string
  flag: Flag
  prompt: string
  hint: string
  explanation: string
}

export const mvccChallenges: MvccChallenge[] = [
  {
    id: 'reader',
    flag: 'readerNotBlocked',
    prompt: 'Read a row that the other session is changing, without waiting.',
    hint: 'BEGIN and UPDATE in A, then SELECT in B before A commits.',
    explanation: 'B saw the old version straight away. Readers never wait for writers: the old version is still in the heap and B\'s snapshot treats A\'s XID as running.',
  },
  {
    id: 'nonrepeatable',
    flag: 'nonRepeatableRead',
    prompt: 'In READ COMMITTED, see the same SELECT return a different balance inside one transaction.',
    hint: 'BEGIN in B and SELECT. Then UPDATE in A (outside BEGIN, so it commits at once). SELECT again in B.',
    explanation: 'Each statement in READ COMMITTED takes a new snapshot, so the second SELECT saw A\'s committed change. That is a non-repeatable read, and it is allowed at this level.',
  },
  {
    id: 'rr',
    flag: 'repeatableReadStable',
    prompt: 'In REPEATABLE READ, keep seeing the old data after the other session committed a change.',
    hint: 'BEGIN ISOLATION LEVEL REPEATABLE READ in B and SELECT. Change and commit something in A. SELECT again in B.',
    explanation: 'B\'s snapshot was taken at its first statement and kept for the whole transaction, so A\'s commit stays invisible to it.',
  },
  {
    id: 'wait',
    flag: 'writerWaited',
    prompt: 'Make one session wait for the other.',
    hint: 'BEGIN and UPDATE id 1 in A. Then UPDATE id 1 in B.',
    explanation: 'Two writers on the same row: B found xmax = A\'s running XID and waited on a transactionid lock. pg_stat_activity shows wait_event = transactionid, and pg_locks shows a lock that is not granted.',
  },
  {
    id: 'serialize',
    flag: 'serializationFailure',
    prompt: 'Get "could not serialize access due to concurrent update".',
    hint: 'BEGIN ISOLATION LEVEL REPEATABLE READ in B and SELECT. UPDATE id 1 in A (it commits). Now UPDATE id 1 in B.',
    explanation: 'B\'s snapshot does not include A\'s update, so updating the row would overwrite a change B never saw. REPEATABLE READ refuses and the application must retry the transaction.',
  },
  {
    id: 'rollback',
    flag: 'rolledBackVersion',
    prompt: 'Roll back an INSERT or UPDATE and find the version it leaves behind.',
    hint: 'BEGIN, UPDATE or INSERT, then ROLLBACK, in either session. Look at the heap.',
    explanation: 'The version is still in the heap with an xmin that pg_xact says is aborted. Nobody will ever see it, and VACUUM will remove it. Rolling back did no work at all.',
  },
]

/** The SQL text shown in a session's console for a statement. */
export function mvccSqlFor(id: SessionId, stmt: Stmt): string {
  const key = JSON.stringify(stmt)
  return mvccActions.find((a) => JSON.stringify(a.stmt[id]) === key)?.sql[id] ?? stmt.kind.toUpperCase() + ';'
}

export const mvccIsoLabel = { 'read committed': 'READ COMMITTED', 'repeatable read': 'REPEATABLE READ' } as const
