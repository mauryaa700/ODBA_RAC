import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseConnections: CaseDef = {
  id: 'too-many-clients',
  title: 'Sorry, too many clients',
  difficulty: 1,
  ticket: { from: 'App on-call, 13:52', text: 'New logins fail with "FATAL: sorry, too many clients already". It started right after we scaled the web app from 4 to 12 pods for the sale.' },
  summary: 'New connections are refused although the database is hardly busy.',
  oracle: {
    oracle: 'PROCESSES / SESSIONS limits, ORA-00020, shared server',
    postgres: 'max_connections, one process per connection, an external pooler',
    explanation: 'Like Oracle dedicated servers, every PostgreSQL connection is its own OS process. There is no built-in shared server mode, so the usual answer to many mostly idle connections is a pooler such as PgBouncer.',
  },
  console: {
    settings: { ...baseSettings },
    settingEvidence: { max_connections: 'limit' },
    handlers: [
      { id: 'states', match: { relations: ['pg_stat_activity'], keywords: ['count(', 'group by'] }, result: T(['state', 'count'], [['idle', 188], ['active', 7], ['idle in transaction', 2]]), evidence: 'idle' },
      {
        id: 'apps',
        match: { relations: ['pg_stat_activity'], keywords: ['count(', 'group by', 'application_name'] },
        result: T(['application_name', 'count'], [['web-pod-01', 16], ['web-pod-02', 16], ['web-pod-03', 16], ['web-pod-04', 16], ['web-pod-05', 16], ['web-pod-06', 16], ['web-pod-07', 16], ['web-pod-08', 16], ['web-pod-09', 16], ['web-pod-10', 16], ['web-pod-11', 16], ['web-pod-12', 16], ['psql', 1]]),
        evidence: 'pods',
      },
      {
        id: 'activity',
        match: { relations: ['pg_stat_activity'] },
        result: T(['pid', 'usename', 'application_name', 'state', 'xact_age', 'wait_event_type', 'wait_event', 'query'], [
          [6101, 'app', 'web-pod-07', 'active', '00:00:00.004', null, null, 'SELECT * FROM products WHERE id = $1'],
          [6102, 'app', 'web-pod-01', 'idle', null, 'Client', 'ClientRead', 'COMMIT'],
          [6103, 'app', 'web-pod-01', 'idle', null, 'Client', 'ClientRead', 'SELECT 1'],
          [6104, 'app', 'web-pod-02', 'idle', null, 'Client', 'ClientRead', 'COMMIT'],
          [6105, 'app', 'web-pod-09', 'idle', null, 'Client', 'ClientRead', 'SELECT 1'],
          ['…', '…', '…', '…', '…', '…', '…', '(197 rows in total)'],
        ]),
      },
      { id: 'log', match: { relations: ['pg_current_logfile'] }, result: { notice: 'FATAL:  sorry, too many clients already\nFATAL:  sorry, too many clients already\nFATAL:  sorry, too many clients already' }, evidence: 'fatal' },
    ],
    library: [{ label: 'Connections per application', sql: 'SELECT application_name, count(*) FROM pg_stat_activity GROUP BY 1 ORDER BY 2 DESC;' }],
  },
  evidence: [
    { id: 'fatal', label: 'The log shows "sorry, too many clients already"', points: 5 },
    { id: 'idle', label: '188 of about 200 connections are idle', points: 15 },
    { id: 'pods', label: 'Each of the 12 web pods holds 16 connections', points: 10 },
    { id: 'limit', label: 'max_connections is 200', points: 10 },
  ],
  hints: ['Count the sessions by state. Are they busy?', 'Group pg_stat_activity by application_name and compare the total with max_connections.'],
  diagnosis: [
    { id: 'pools', label: 'Each pod opens its own pool of 16 connections; 12 × 16 = 192 mostly idle connections use up max_connections', correct: true, why: 'Scaling the app multiplied the pools. The database is not busy: almost every connection is idle, waiting in a pool.' },
    { id: 'leak', label: 'A slow query makes connections pile up', correct: false, why: 'Only 7 sessions are active and none is waiting. A pile-up would show many active or waiting sessions.' },
    { id: 'locks', label: 'A lock pile-up', correct: false, why: 'Nothing is waiting on a lock: pg_blocking_pids is empty.' },
    { id: 'memory', label: 'The server ran out of memory', correct: false, why: 'Out of memory gives different errors. "too many clients" means the connection limit was reached.' },
  ],
  fixes: [
    { id: 'pooler', label: 'Put PgBouncer (transaction pooling) in front, or cut each pod\'s pool to about 5', verdict: 'best', points: 30, why: 'A pooler lets hundreds of app connections share a few dozen server connections. Smaller pools per pod also work while you set it up.' },
    { id: 'raise', label: 'Raise max_connections to 400 and restart', sql: "ALTER SYSTEM SET max_connections = 400;\n-- context: postmaster, needs a restart", verdict: 'ok', points: 15, why: 'It gets logins working again, but needs a restart, and the next scale-out hits the limit again. Each extra process costs memory.' },
    { id: 'huge', label: 'Raise max_connections to 5000', sql: 'ALTER SYSTEM SET max_connections = 5000;', verdict: 'harmful', points: 0, why: 'Thousands of processes compete for CPU and memory, and some shared structures are sized by max_connections. Throughput drops under load.' },
    { id: 'kill', label: 'Terminate all idle sessions', sql: "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle';", verdict: 'harmful', points: 0, why: 'The pools reconnect within seconds and you are back where you started, after breaking in-flight work.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Read the log: the connection limit was reached.', sql: 'SELECT pg_read_file(pg_current_logfile());', evidence: 'fatal' },
    { caption: 'Count sessions by state: nearly all are idle.', sql: 'SELECT state, count(*) FROM pg_stat_activity GROUP BY state;', evidence: 'idle' },
    { caption: 'Group by application: 12 pods × 16 connections.', sql: 'SELECT application_name, count(*) FROM pg_stat_activity GROUP BY 1;', evidence: 'pods' },
    { caption: 'Compare with the limit.', sql: 'SHOW max_connections;', evidence: 'limit' },
    { caption: 'Fix the pooling, not the limit: PgBouncer or smaller pools.' },
  ],
  lesson: 'Count connections per application before raising max_connections. PostgreSQL scales with a pooler, not with thousands of backends.',
}
