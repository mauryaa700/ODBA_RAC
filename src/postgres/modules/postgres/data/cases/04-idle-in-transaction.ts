import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseIdleTx: CaseDef = {
  id: 'vacuum-cannot-clean',
  title: 'Vacuum runs, nothing gets cleaned',
  difficulty: 2,
  ticket: { from: 'DBA team chat, 14:40', text: 'Autovacuum runs on orders every few minutes, but n_dead_tup only goes up. The table has grown 30% since this morning. The app team says nothing changed.' },
  summary: 'Vacuum keeps running and achieves nothing.',
  oracle: {
    oracle: 'A long query needing old undo (ORA-01555 territory)',
    postgres: 'An old snapshot holds back the xmin horizon',
    explanation: 'In Oracle a long transaction only costs undo space. In PostgreSQL any open snapshot stops VACUUM from removing rows that died after it started, in every table of the database. One forgotten session can bloat the whole system.',
  },
  console: {
    settings: { ...baseSettings },
    settingEvidence: { idle_in_transaction_session_timeout: 'noTimeout' },
    handlers: [
      {
        id: 'tables',
        match: { relations: ['pg_stat_user_tables'] },
        result: T(['relname', 'n_live_tup', 'n_dead_tup', 'last_autovacuum', 'last_autoanalyze', 'n_mod_since_analyze'], [
          ['orders', 2_400_000, 9_812_000, '2026-12-22 14:37', '2026-12-22 14:20', 820_000],
          ['customers', 310_000, 88_400, '2026-12-22 14:31', '2026-12-22 14:31', 1_200],
        ]),
        evidence: 'stuck',
      },
      {
        id: 'log',
        match: { relations: ['pg_current_logfile'] },
        result: {
          notice:
            'LOG:  automatic vacuum of table "appdb.public.orders": index scans: 0\n      pages: 0 removed, 98114 remain, 98114 scanned (100.00% of total)\n      tuples: 0 removed, 12212000 remain, 9812000 are dead but not yet removable\n      removable cutoff: 18822211, which was 41022901 XIDs old when operation ended',
        },
        evidence: 'notRemovable',
      },
      {
        id: 'activity',
        match: { relations: ['pg_stat_activity'] },
        result: T(['pid', 'usename', 'application_name', 'state', 'xact_age', 'wait_event_type', 'wait_event', 'query'], [
          [7311, 'report', 'psql', 'idle in transaction', '06:12:44', 'Client', 'ClientRead', "SELECT count(*) FROM orders WHERE created_at > '2026-12-01'"],
          [7402, 'app', 'web', 'active', '00:00:00.010', null, null, 'UPDATE orders SET status = $1 WHERE id = $2'],
          [7403, 'app', 'web', 'idle', null, 'Client', 'ClientRead', 'COMMIT'],
        ]),
        evidence: 'idleTx',
      },
      { id: 'states', match: { relations: ['pg_stat_activity'], keywords: ['count(', 'group by'] }, result: T(['state', 'count'], [['idle', 31], ['active', 4], ['idle in transaction', 1]]), evidence: 'idleTx' },
    ],
  },
  evidence: [
    { id: 'stuck', label: 'orders has 9.8 million dead rows although autovacuum ran minutes ago', points: 10 },
    { id: 'notRemovable', label: 'The vacuum log says the dead rows "are dead but not yet removable"', points: 10 },
    { id: 'idleTx', label: 'Session 7311 has been idle in transaction for over 6 hours', points: 15 },
    { id: 'noTimeout', label: 'idle_in_transaction_session_timeout is 0 (off)', points: 5 },
  ],
  hints: ['Read what autovacuum logs for orders.', '"not yet removable" means some snapshot still needs the rows. Which session has the oldest transaction?'],
  diagnosis: [
    { id: 'horizon', label: 'A session left idle in transaction holds back the xmin horizon', correct: true, why: 'Its snapshot is 6 hours old. Every row that died after it began must be kept, so VACUUM scans the table and removes nothing.' },
    { id: 'slow', label: 'Autovacuum is too slow; it needs more workers', correct: false, why: 'Autovacuum finished: it scanned 100% of the table. It is blocked, not slow.' },
    { id: 'slot', label: 'A replication slot holds back xmin', correct: false, why: 'Possible in general, but here the slots look healthy and a session with a 6-hour-old transaction explains the cutoff.' },
    { id: 'repack', label: 'The table is corrupt and needs REPACK', correct: false, why: 'Nothing is corrupt. A rewrite would have to keep the same rows for the same reason.' },
  ],
  fixes: [
    {
      id: 'terminate',
      label: 'End session 7311 and set idle_in_transaction_session_timeout',
      sql: "SELECT pg_terminate_backend(7311);\nALTER ROLE report SET idle_in_transaction_session_timeout = '15min';",
      verdict: 'best',
      points: 30,
      why: 'The next vacuum removes the 9.8 million rows. The timeout makes sure a forgotten session cannot do it again: the server ends it after 15 idle minutes.',
    },
    { id: 'terminateOnly', label: 'End session 7311', sql: 'SELECT pg_terminate_backend(7311);', verdict: 'ok', points: 15, why: 'It fixes today, but the next forgotten psql session will cause the same problem.' },
    { id: 'full', label: 'VACUUM FULL orders', sql: 'VACUUM FULL orders;', verdict: 'harmful', points: 0, why: 'It must keep the same rows for the same snapshot, locks the table for the whole rewrite, and frees almost nothing.' },
    { id: 'workers', label: 'Raise autovacuum_max_workers to 10 and restart', verdict: 'harmful', points: 0, why: 'More workers would all hit the same horizon. The restart would end session 7311, but by accident and with an outage.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Dead rows are high right after a vacuum.', sql: 'SELECT relname, n_dead_tup, last_autovacuum FROM pg_stat_user_tables;', evidence: 'stuck' },
    { caption: 'The vacuum log says why: dead but not yet removable.', sql: 'SELECT pg_read_file(pg_current_logfile());', evidence: 'notRemovable' },
    { caption: 'Find the oldest transaction.', sql: 'SELECT pid, state, now() - xact_start FROM pg_stat_activity ORDER BY xact_start;', evidence: 'idleTx' },
    { caption: 'Nothing stops it from happening again.', sql: 'SHOW idle_in_transaction_session_timeout;', evidence: 'noTimeout' },
    { caption: 'End the session and set the timeout.' },
  ],
  lesson: 'When vacuum removes nothing, look for the oldest backend_xmin: an idle-in-transaction session, a prepared transaction, or a replication slot.',
}
