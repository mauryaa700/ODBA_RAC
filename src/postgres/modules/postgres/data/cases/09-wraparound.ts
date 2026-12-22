import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseWraparound: CaseDef = {
  id: 'must-be-vacuumed',
  title: '"must be vacuumed within…"',
  difficulty: 3,
  ticket: { from: 'Log alert, 07:45', text: 'New alert from the log scanner on db-primary: WARNING: database "appdb" must be vacuumed within 9,412,330 transactions. The app writes about 2 million transactions an hour.' },
  summary: 'The database is a few hours from refusing every write.',
  since: { since: 14, note: 'Thresholds and recovery steps as in the PG 19 docs (24.1.5).' },
  oracle: {
    oracle: 'No equivalent: the SCN does not wrap around',
    postgres: 'XID wraparound protection: freeze, or stop accepting writes',
    explanation: "PostgreSQL's 32-bit transaction IDs must be frozen by VACUUM at least every 2 billion transactions. If something prevents freezing, the server warns from 100 million XIDs left and refuses new XIDs at 3 million. At 2 million an hour, this database has about 3 hours before writes stop.",
  },
  console: {
    settings: { ...baseSettings },
    handlers: [
      {
        id: 'log',
        match: { relations: ['pg_current_logfile'] },
        result: {
          notice:
            'WARNING:  database "appdb" must be vacuumed within 9412330 transactions\nDETAIL:  Approximately 0.44% of transaction ID space remains before wraparound.\nHINT:  To avoid transaction ID assignment failures, execute a database-wide VACUUM in that database.\nLOG:  automatic aggressive vacuum to prevent wraparound of table "appdb.public.events": index scans: 1\n      removable cutoff: 2914512201, which was 2137071300 XIDs old when operation ended',
        },
        evidence: 'warning',
      },
      { id: 'dbage', match: { relations: ['pg_database'] }, result: T(['datname', 'age'], [['appdb', 2_138_071_318], ['postgres', 51_204_118], ['template1', 51_204_118], ['template0', 51_204_118]]), evidence: 'age' },
      { id: 'prepared', match: { relations: ['pg_prepared_xacts'] }, result: T(['gid', 'prepared', 'owner', 'age'], [['batch_2026_11_03', '2026-11-03 02:14', 'etl', 2_137_071_300]]), evidence: 'prepared' },
      {
        id: 'activity',
        match: { relations: ['pg_stat_activity'] },
        result: T(['pid', 'usename', 'application_name', 'state', 'xact_age', 'wait_event_type', 'wait_event', 'query'], [
          [3302, null, null, 'active', '3 days 04:10:22', null, null, 'autovacuum: VACUUM public.events (to prevent wraparound)'],
          [9101, 'app', 'web', 'active', '00:00:00.009', null, null, 'INSERT INTO events (kind, payload) VALUES ($1, $2)'],
          [9102, 'app', 'web', 'idle', null, 'Client', 'ClientRead', 'COMMIT'],
        ]),
        evidence: 'antiwrap',
      },
    ],
  },
  evidence: [
    { id: 'warning', label: 'The log warns: 9.4 million XIDs left; autovacuum keeps vacuuming with an old cutoff', points: 5 },
    { id: 'age', label: 'age(datfrozenxid) of appdb is 2.138 billion', points: 10 },
    { id: 'prepared', label: 'Prepared transaction batch_2026_11_03 has been open since 3 November', points: 20 },
    { id: 'antiwrap', label: 'An anti-wraparound autovacuum has run for 3 days without success', points: 5 },
  ],
  hints: ['How close is appdb to the limit, and is autovacuum trying?', 'The docs list three things that stop freezing: old prepared transactions, long-running transactions and old replication slots. Check all three.'],
  diagnosis: [
    { id: 'prepared', label: 'A forgotten prepared transaction stops VACUUM from freezing anything newer than it', correct: true, why: 'Its XID is 2.137 billion transactions old, the same as the vacuum cutoff. Prepared transactions survive disconnects and restarts, and no session shows them in pg_stat_activity.' },
    { id: 'autovacuumOff', label: 'Autovacuum is turned off', correct: false, why: 'Autovacuum is on, and an anti-wraparound vacuum has been running for days. It runs; it just cannot freeze past the prepared transaction.' },
    { id: 'longSession', label: 'A long-running session', correct: false, why: 'No client session is old. The oldest XID belongs to a prepared transaction, which has no session.' },
    { id: 'freezeAge', label: 'autovacuum_freeze_max_age is too low', correct: false, why: 'At 200 million it is the default. Raising it would only delay vacuuming further.' },
  ],
  fixes: [
    {
      id: 'rollback',
      label: 'Check with the ETL team, ROLLBACK PREPARED, then a database-wide VACUUM as superuser',
      sql: "ROLLBACK PREPARED 'batch_2026_11_03';\n-- connected to appdb as a superuser:\nVACUUM;",
      verdict: 'best',
      points: 30,
      why: 'Exactly the order in the PG 19 docs: resolve old prepared transactions first, then VACUUM. A manual VACUUM has no cost delay, so it freezes much faster than the throttled autovacuum. No restart and no single-user mode needed.',
    },
    { id: 'rollbackOnly', label: 'ROLLBACK PREPARED and let autovacuum catch up', sql: "ROLLBACK PREPARED 'batch_2026_11_03';", verdict: 'ok', points: 15, why: 'It removes the cause, and the next autovacuum can freeze. But it is throttled, and with hours left you want the fastest path.' },
    { id: 'freeze', label: 'VACUUM (FREEZE) the whole database now', sql: 'VACUUM (FREEZE);', verdict: 'harmful', points: 0, why: 'While the prepared transaction exists, VACUUM cannot freeze past it. Hours of work for nothing, and the docs advise against FREEZE here.' },
    { id: 'single', label: 'Stop the server and VACUUM in single-user mode', verdict: 'harmful', points: 0, why: 'An outage you do not need: the docs say not to use single-user mode. The prepared transaction survives the restart, so the vacuum still could not freeze.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Read the warning and see the stuck vacuum.', sql: 'SELECT pg_read_file(pg_current_logfile());', evidence: 'warning' },
    { caption: 'Measure how close appdb is.', sql: 'SELECT datname, age(datfrozenxid) FROM pg_database;', evidence: 'age' },
    { caption: 'Check the three holders. Prepared transactions first.', sql: 'SELECT gid, prepared, age(transaction) FROM pg_prepared_xacts;', evidence: 'prepared' },
    { caption: 'ROLLBACK PREPARED, then VACUUM the database.' },
  ],
  lesson: 'When wraparound warnings appear, find what holds back freezing before you vacuum: pg_prepared_xacts, pg_stat_activity (backend_xid / backend_xmin) and pg_replication_slots.',
}
