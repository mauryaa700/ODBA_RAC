import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseLockPileup: CaseDef = {
  id: 'deploy-outage',
  title: 'Down right after the deploy',
  difficulty: 2,
  ticket: { from: 'Incident channel, 14:03', text: 'The site is down: every request times out. It started at 14:02, one minute after the 14:01 deploy, which included a small migration that adds a column to orders.' },
  summary: 'A tiny migration takes the whole application down.',
  oracle: {
    oracle: 'DDL fails at once with ORA-00054 unless ddl_lock_timeout is set',
    postgres: 'DDL waits for its lock, and everything queues behind it',
    explanation: "In Oracle a busy table makes DDL fail immediately. PostgreSQL's ALTER TABLE waits for ACCESS EXCLUSIVE, and every new query on the table queues behind the waiting ALTER, even plain SELECTs. One long report plus one migration is enough for an outage.",
  },
  console: {
    settings: { ...baseSettings },
    settingEvidence: { lock_timeout: 'noTimeout' },
    handlers: [
      { id: 'states', match: { relations: ['pg_stat_activity'], keywords: ['count(', 'group by'] }, result: T(['state', 'count'], [['active', 186], ['idle', 4]]) },
      {
        id: 'blocking',
        match: { relations: ['pg_stat_activity'], keywords: ['pg_blocking_pids'] },
        result: T(['pid', 'blocked_by', 'wait_event_type', 'wait_event', 'waiting', 'query'], [
          [8001, '{7990}', 'Lock', 'relation', '00:02:11', 'ALTER TABLE orders ADD COLUMN gift_note text'],
          [8002, '{8001}', 'Lock', 'relation', '00:02:09', 'SELECT * FROM orders WHERE id = $1'],
          [8003, '{8001}', 'Lock', 'relation', '00:02:09', 'UPDATE orders SET status = $1 WHERE id = $2'],
          [8004, '{8001}', 'Lock', 'relation', '00:02:08', 'SELECT * FROM orders WHERE customer_id = $1'],
          ['…', '…', '…', '…', '…', '(181 rows in total, all blocked by 8001)'],
        ]),
        evidence: 'queue',
      },
      {
        id: 'locks',
        match: { relations: ['pg_locks'] },
        result: T(['pid', 'locktype', 'relation', 'mode', 'granted'], [
          [8001, 'relation', 'orders', 'AccessExclusiveLock', 'f'],
          [8002, 'relation', 'orders', 'AccessShareLock', 'f'],
          [8003, 'relation', 'orders', 'RowExclusiveLock', 'f'],
          ['…', '…', '…', '…', '(181 rows)'],
        ]),
        evidence: 'ael',
      },
      {
        id: 'activity',
        match: { relations: ['pg_stat_activity'] },
        result: T(['pid', 'usename', 'application_name', 'state', 'xact_age', 'wait_event_type', 'wait_event', 'query'], [
          [7990, 'analyst', 'metabase', 'active', '00:47:31', 'IO', 'DataFileRead', 'SELECT c.region, sum(o.total) FROM orders o JOIN customers c …'],
          [8001, 'deploy', 'migrate', 'active', '00:02:11', 'Lock', 'relation', 'ALTER TABLE orders ADD COLUMN gift_note text'],
          [8002, 'app', 'web', 'active', '00:02:09', 'Lock', 'relation', 'SELECT * FROM orders WHERE id = $1'],
          ['…', '…', '…', '…', '…', '…', '…', '(190 rows in total)'],
        ]),
        evidence: 'report',
      },
      { id: 'log', match: { relations: ['pg_current_logfile'] }, result: { notice: 'LOG:  process 8001 still waiting for AccessExclusiveLock on relation 16412 of database 16385 after 1000.081 ms\nDETAIL:  Process holding the lock: 7990. Wait queue: 8001, 8002, 8003, 8004, 8005, …' }, evidence: 'queue' },
    ],
  },
  evidence: [
    { id: 'queue', label: '181 sessions are blocked by pid 8001, the migration', points: 15 },
    { id: 'ael', label: '8001 waits for AccessExclusiveLock on orders; the others wait behind it', points: 10 },
    { id: 'report', label: 'pid 7990, a 47-minute report, holds a lock on orders', points: 10 },
    { id: 'noTimeout', label: 'lock_timeout is 0: the migration waits forever', points: 5 },
  ],
  hints: ['Find who is blocked and by whom: pg_blocking_pids().', 'The migration is blocked too. What is it waiting for?'],
  diagnosis: [
    { id: 'queue', label: 'The ALTER TABLE waits for ACCESS EXCLUSIVE behind a long report, and all other queries on orders queue behind the ALTER', correct: true, why: 'The report holds only ACCESS SHARE, which normal queries share happily. They are blocked by the waiting ALTER TABLE ahead of them in the queue.' },
    { id: 'deadlock', label: 'A deadlock', correct: false, why: 'A deadlock is detected and resolved within deadlock_timeout. This is a plain queue with no cycle.' },
    { id: 'connections', label: 'Too many connections', correct: false, why: 'Connections are fine: they are all active, waiting on one lock.' },
    { id: 'report', label: 'The report blocks the writers directly', correct: false, why: 'A SELECT takes ACCESS SHARE, which does not conflict with ROW EXCLUSIVE. pg_blocking_pids shows 8001 as the blocker, not 7990.' },
  ],
  fixes: [
    {
      id: 'cancel',
      label: 'Cancel the migration, then rerun it with lock_timeout and retries',
      sql: "SELECT pg_cancel_backend(8001);\n-- in the migration:\nSET lock_timeout = '3s';\nALTER TABLE orders ADD COLUMN gift_note text;   -- retry on failure",
      verdict: 'best',
      points: 30,
      why: 'The queue drains the moment 8001 stops waiting. With lock_timeout the migration gives up after 3 seconds instead of taking the site down, and can retry when the report is done.',
    },
    { id: 'killReport', label: 'Terminate the report (7990)', sql: 'SELECT pg_terminate_backend(7990);', verdict: 'ok', points: 15, why: 'The ALTER gets its lock, finishes in milliseconds and the queue drains. It works, but an analyst loses 47 minutes of work and the migration is still unsafe next time.' },
    { id: 'restart', label: 'Restart PostgreSQL', verdict: 'harmful', points: 0, why: 'A full outage to fix one lock queue, and the deploy will try the same migration again.' },
    { id: 'maxconn', label: 'Raise max_connections', verdict: 'harmful', points: 0, why: 'New connections would queue behind the same lock.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Who is blocked by whom? Almost everyone, by 8001.', sql: 'SELECT pid, pg_blocking_pids(pid), query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;', evidence: 'queue' },
    { caption: '8001 wants ACCESS EXCLUSIVE on orders.', sql: 'SELECT pid, relation::regclass, mode, granted FROM pg_locks WHERE NOT granted;', evidence: 'ael' },
    { caption: 'And it waits for a 47-minute report.', sql: 'SELECT pid, state, now() - xact_start, query FROM pg_stat_activity ORDER BY xact_start;', evidence: 'report' },
    { caption: 'Cancel the migration; rerun it with lock_timeout.' },
  ],
  lesson: "Every DDL on a busy table needs SET lock_timeout first. A waiting ACCESS EXCLUSIVE request blocks everyone who comes after it.",
}
