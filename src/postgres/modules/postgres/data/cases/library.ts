import type { ConsoleHandler } from '../../../../sim/psqlRouter'

/** The query library: real DBA queries the learner can drop into the console. */
export const queryLibrary: { group: string; items: { label: string; sql: string }[] }[] = [
  {
    group: 'Sessions and locks',
    items: [
      { label: 'Sessions, oldest transaction first', sql: "SELECT pid, usename, application_name, state, now() - xact_start AS xact_age, wait_event_type, wait_event, left(query, 50) AS query\n  FROM pg_stat_activity WHERE backend_type = 'client backend' ORDER BY xact_start;" },
      { label: 'Sessions by state', sql: 'SELECT state, count(*) FROM pg_stat_activity GROUP BY state ORDER BY 2 DESC;' },
      { label: 'Who is blocked, and by whom', sql: 'SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event_type, wait_event, now() - query_start AS waiting, left(query, 50) AS query\n  FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;' },
      { label: 'Locks not granted', sql: 'SELECT pid, locktype, relation::regclass, mode, granted FROM pg_locks WHERE NOT granted;' },
    ],
  },
  {
    group: 'Tables and vacuum',
    items: [
      { label: 'Dead rows and last (auto)vacuum', sql: 'SELECT relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze, n_mod_since_analyze\n  FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 5;' },
      { label: 'Biggest tables', sql: 'SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) AS total_size\n  FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 5;' },
      { label: 'Per-table settings', sql: 'SELECT relname, reloptions FROM pg_class WHERE reloptions IS NOT NULL;' },
      { label: 'Database XID age', sql: 'SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY 2 DESC;' },
      { label: 'Prepared transactions', sql: 'SELECT gid, prepared, owner, age(transaction) FROM pg_prepared_xacts;' },
    ],
  },
  {
    group: 'WAL and replication',
    items: [
      { label: 'Replication slots', sql: 'SELECT slot_name, slot_type, active, wal_status,\n       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained\n  FROM pg_replication_slots;' },
      { label: 'Standbys', sql: 'SELECT application_name, state, sync_state, write_lag, replay_lag FROM pg_stat_replication;' },
      { label: 'Size of pg_wal', sql: 'SELECT count(*) AS files, pg_size_pretty(sum(size)) AS total FROM pg_ls_waldir();' },
      { label: 'Checkpoints', sql: 'SELECT num_timed, num_requested, write_time, sync_time, buffers_written FROM pg_stat_checkpointer;' },
    ],
  },
  {
    group: 'Queries and server',
    items: [
      { label: 'Top queries (pg_stat_statements)', sql: 'SELECT left(query, 50) AS query, calls, round(mean_exec_time) AS mean_ms, rows\n  FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 5;' },
      { label: 'Database counters', sql: "SELECT numbackends, xact_commit, xact_rollback, deadlocks, temp_bytes FROM pg_stat_database WHERE datname = 'appdb';" },
      { label: 'Key settings', sql: "SELECT name, setting FROM pg_settings\n WHERE name IN ('max_connections', 'max_wal_size', 'autovacuum', 'idle_in_transaction_session_timeout', 'max_slot_wal_keep_size');" },
      { label: 'Server log (last lines)', sql: 'SELECT pg_read_file(pg_current_logfile());   -- needs pg_read_server_files' },
    ],
  },
]

const T = (columns: string[], rows: (string | number | null)[][]) => ({ columns, rows })

/** A healthy server: what every view returns unless the case says otherwise. */
export const defaultHandlers: ConsoleHandler[] = [
  {
    id: 'd-activity',
    match: { relations: ['pg_stat_activity'] },
    result: T(['pid', 'usename', 'application_name', 'state', 'xact_age', 'wait_event_type', 'wait_event', 'query'], [
      [5120, 'app', 'web', 'active', '00:00:00.012', null, null, 'SELECT * FROM orders WHERE id = $1'],
      [5121, 'app', 'web', 'idle', null, 'Client', 'ClientRead', 'COMMIT'],
      [5122, 'app', 'web', 'idle', null, 'Client', 'ClientRead', 'SELECT 1'],
    ]),
  },
  { id: 'd-activity-count', match: { relations: ['pg_stat_activity'], keywords: ['count(', 'group by'] }, result: T(['state', 'count'], [['idle', 22], ['active', 3]]) },
  { id: 'd-blocking', match: { relations: ['pg_stat_activity'], keywords: ['pg_blocking_pids'] }, result: T(['pid', 'blocked_by', 'wait_event_type', 'wait_event', 'waiting', 'query'], []) },
  { id: 'd-locks', match: { relations: ['pg_locks'] }, result: T(['pid', 'locktype', 'relation', 'mode', 'granted'], []) },
  {
    id: 'd-tables',
    match: { relations: ['pg_stat_user_tables'] },
    result: T(['relname', 'n_live_tup', 'n_dead_tup', 'last_autovacuum', 'last_autoanalyze', 'n_mod_since_analyze'], [
      ['orders', 2_400_000, 18_200, '2026-12-22 13:58', '2026-12-22 13:40', 9_100],
      ['customers', 310_000, 2_100, '2026-12-22 12:10', '2026-12-22 12:10', 1_400],
      ['events', 9_800_000, 0, '2026-12-22 09:30', '2026-12-22 09:31', 52_000],
    ]),
  },
  { id: 'd-sizes', match: { relations: ['pg_stat_user_tables'], keywords: ['pg_total_relation_size'] }, result: T(['relname', 'total_size'], [['events', '3.1 GB'], ['orders', '1.2 GB'], ['customers', '96 MB']]) },
  { id: 'd-reloptions', match: { relations: ['pg_class'], keywords: ['reloptions'] }, result: T(['relname', 'reloptions'], []) },
  { id: 'd-dbage', match: { relations: ['pg_database'] }, result: T(['datname', 'age'], [['appdb', 98_400_112], ['postgres', 98_400_090], ['template1', 98_400_090], ['template0', 98_400_090]]) },
  { id: 'd-prepared', match: { relations: ['pg_prepared_xacts'] }, result: T(['gid', 'prepared', 'owner', 'age'], []) },
  { id: 'd-slots', match: { relations: ['pg_replication_slots'] }, result: T(['slot_name', 'slot_type', 'active', 'wal_status', 'retained'], [['standby1', 'physical', 't', 'reserved', '1408 kB']]) },
  { id: 'd-replication', match: { relations: ['pg_stat_replication'] }, result: T(['application_name', 'state', 'sync_state', 'write_lag', 'replay_lag'], [['standby1', 'streaming', 'async', '00:00:00.0012', '00:00:00.0031']]) },
  { id: 'd-waldir', match: { relations: ['pg_ls_waldir'] }, result: T(['files', 'total'], [[42, '672 MB']]) },
  { id: 'd-checkpointer', match: { relations: ['pg_stat_checkpointer'] }, result: T(['num_timed', 'num_requested', 'write_time', 'sync_time', 'buffers_written'], [[288, 3, 2_610_220, 4_120, 1_920_400]]) },
  {
    id: 'd-statements',
    match: { relations: ['pg_stat_statements'] },
    result: T(['query', 'calls', 'mean_ms', 'rows'], [
      ['SELECT * FROM orders WHERE id = $1', 8_210_300, 0, 8_210_300],
      ['UPDATE orders SET status = $1 WHERE id = $2', 1_920_118, 1, 1_920_118],
      ['INSERT INTO events (kind, payload) VALUES ($1, $2)', 4_400_210, 0, 4_400_210],
    ]),
  },
  { id: 'd-database', match: { relations: ['pg_stat_database'] }, result: T(['numbackends', 'xact_commit', 'xact_rollback', 'deadlocks', 'temp_bytes'], [[25, 98_211_004, 12_330, 0, 0]]) },
  { id: 'd-log', match: { relations: ['pg_current_logfile'] }, result: { notice: 'LOG:  checkpoint starting: time\nLOG:  checkpoint complete: wrote 6114 buffers (4.7%); 0 WAL file(s) added, 0 removed, 3 recycled' } },
]
