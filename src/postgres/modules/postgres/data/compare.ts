/**
 * Oracle vs PostgreSQL, topic by topic. Every row links to the walkthrough, lab or case
 * that shows the PostgreSQL side. Oracle terms are given for orientation, not as exact equivalents.
 */
export type CompareLink = { kind: 'scenario'; id: string } | { kind: 'lab'; id: string } | { kind: 'case'; id: string }

export interface CompareRow {
  aspect: string
  oracle: string
  postgres: string
  /** The trap an Oracle DBA most often falls into here. */
  gotcha?: string
  link?: CompareLink
}

export interface CompareTopic {
  id: string
  title: string
  summary: string
  rows: CompareRow[]
}

export const compareText = {
  title: 'Oracle vs PostgreSQL',
  intro:
    'The same jobs, done differently. Each row puts the Oracle concept you know next to the PostgreSQL one, with the trap to watch for and a link to the walkthrough, lab or case that shows it. PostgreSQL facts are for version 19.',
  search: 'Filter',
  searchPlaceholder: 'Filter: vacuum, redo, listener…',
  aspect: 'Aspect',
  oracle: 'Oracle',
  postgres: 'PostgreSQL',
  watch: 'Watch out',
  open: { scenario: 'Walkthrough', lab: 'Lab', case: 'Case' } as Record<CompareLink['kind'], string>,
  none: 'Nothing matches that filter.',
  count: (n: number) => `${n} row${n === 1 ? '' : 's'}`,
}

export const compareTopics: CompareTopic[] = [
  {
    id: 'architecture',
    title: 'Instance and processes',
    summary: 'One postmaster forks one process per connection. There are no threads and no shared server mode.',
    rows: [
      { aspect: 'What "the database" is', oracle: 'Instance (SGA + background processes) plus database files; a CDB holds PDBs', postgres: 'A cluster: one data directory (PGDATA), one postmaster, many databases', gotcha: 'A PostgreSQL "database" is closer to a PDB. You cannot query across databases without an extension such as postgres_fdw.', link: { kind: 'scenario', id: 'pg-startup' } },
      { aspect: 'Listener', oracle: 'Separate listener process (lsnr), tnsnames.ora', postgres: 'The postmaster itself listens on port 5432; clients connect directly', link: { kind: 'scenario', id: 'pg-connect' } },
      { aspect: 'Server process per session', oracle: 'Dedicated server, or shared server', postgres: 'Always one backend process per connection, forked by the postmaster', gotcha: 'Thousands of connections means thousands of processes. Use a pooler such as PgBouncer.', link: { kind: 'case', id: 'too-many-clients' } },
      { aspect: 'Authentication', oracle: 'Listener, sqlnet.ora, password file / OS auth', postgres: 'pg_hba.conf rules (first match wins), checked by the new backend after the fork; SCRAM-SHA-256 passwords', link: { kind: 'scenario', id: 'pg-connect' } },
      { aspect: 'Writing dirty blocks', oracle: 'DBWn', postgres: 'Background writer and checkpointer (backends can also write when they must)', link: { kind: 'scenario', id: 'pg-checkpoint' } },
      { aspect: 'Writing redo', oracle: 'LGWR', postgres: 'WAL writer, plus each backend flushing WAL at COMMIT', link: { kind: 'scenario', id: 'pg-commit' } },
      { aspect: 'Cleaning old versions', oracle: 'Undo is reused automatically (SMON shrinks undo segments)', postgres: 'Autovacuum launcher and workers', link: { kind: 'scenario', id: 'pg-vacuum' } },
    ],
  },
  {
    id: 'memory',
    title: 'Memory',
    summary: 'A smaller shared cache on top of the operating system\'s page cache, plus per-operation work memory.',
    rows: [
      { aspect: 'Shared memory', oracle: 'SGA', postgres: 'Shared memory: shared_buffers, WAL buffers, lock table, SLRU caches' },
      { aspect: 'Buffer cache', oracle: 'Database buffer cache (often most of RAM, with direct I/O)', postgres: 'shared_buffers, typically about 25% of RAM; the OS page cache is a second layer', gotcha: 'Do not give shared_buffers 80% of RAM as you might with an Oracle SGA. PostgreSQL relies on the OS cache too.', link: { kind: 'scenario', id: 'pg-select' } },
      { aspect: 'Sort and hash memory', oracle: 'PGA, pga_aggregate_target', postgres: 'work_mem per sort or hash step, per session; hash steps may use hash_mem_multiplier × work_mem', gotcha: 'There is no total limit. 200 sessions × several sorts each × work_mem can exhaust RAM.' },
      { aspect: 'Library cache', oracle: 'Shared pool: shared cursors across sessions', postgres: 'No shared plan cache. Each session prepares and caches its own plans' },
    ],
  },
  {
    id: 'storage',
    title: 'Storage',
    summary: 'Every table and index is a set of plain files in PGDATA, in 8 KB pages.',
    rows: [
      { aspect: 'Tablespaces and files', oracle: 'Tablespaces made of data files; segments and extents inside', postgres: 'Each relation is its own file (split every 1 GB) under base/<database oid>/; a tablespace is just another directory' },
      { aspect: 'Block', oracle: 'DB_BLOCK_SIZE, usually 8 KB', postgres: 'Always 8 KB pages (fixed at compile time)' },
      { aspect: 'Row address', oracle: 'ROWID, stable until the row moves', postgres: 'ctid (page, line pointer); changes on every UPDATE', gotcha: 'Never store a ctid as a row identifier.' },
      { aspect: 'Free space tracking', oracle: 'ASSM bitmap blocks', postgres: 'Free space map (fsm fork) and visibility map (vm fork)', link: { kind: 'scenario', id: 'pg-insert' } },
      { aspect: 'Large values', oracle: 'LOB segments', postgres: 'TOAST: large values are compressed and/or moved to a side table automatically' },
      { aspect: 'Control file', oracle: 'Control files (multiplexed)', postgres: 'global/pg_control: a single small file with the cluster state and last checkpoint' },
    ],
  },
  {
    id: 'mvcc',
    title: 'Transactions and read consistency',
    summary: 'Old row versions live in the table, not in undo. Visibility comes from xmin/xmax and the snapshot.',
    rows: [
      { aspect: 'Where old versions live', oracle: 'Undo tablespace', postgres: 'In the table itself, as dead tuples, until VACUUM removes them', gotcha: 'An UPDATE writes a whole new row version. Update-heavy tables need vacuum tuning.', link: { kind: 'lab', id: 'mvcc' } },
      { aspect: 'Read consistency', oracle: 'Statement or transaction SCN; blocks rebuilt from undo', postgres: 'Snapshot of running XIDs; each tuple\'s xmin/xmax decides if it is visible', link: { kind: 'lab', id: 'mvcc' } },
      { aspect: '"Snapshot too old"', oracle: 'ORA-01555 when undo is overwritten', postgres: 'Never by default: old versions stay as long as a snapshot needs them, at the cost of bloat', link: { kind: 'case', id: 'vacuum-cannot-clean' } },
      { aspect: 'Rollback', oracle: 'Applies undo; can take as long as the transaction', postgres: 'Instant: the XID is marked aborted in pg_xact and its tuples become invisible', link: { kind: 'scenario', id: 'pg-commit' } },
      { aspect: 'Default isolation', oracle: 'READ COMMITTED; SERIALIZABLE is snapshot isolation', postgres: 'READ COMMITTED; REPEATABLE READ is snapshot isolation; SERIALIZABLE is true serializable (SSI)', link: { kind: 'lab', id: 'mvcc' } },
      { aspect: 'Autocommit', oracle: 'Tools usually start a transaction implicitly; COMMIT needed', postgres: 'psql and most drivers autocommit each statement unless you BEGIN', gotcha: 'In psql an UPDATE without BEGIN is committed at once.' },
      { aspect: 'DDL in transactions', oracle: 'DDL commits implicitly', postgres: 'Most DDL is transactional and can be rolled back', gotcha: 'Not all: CREATE INDEX CONCURRENTLY, VACUUM and REPACK (CONCURRENTLY) cannot run in a transaction block.' },
      { aspect: 'Transaction IDs', oracle: 'SCN: 48 bits, never wraps in practice', postgres: '32-bit XIDs that wrap around; tables must be frozen by VACUUM', link: { kind: 'lab', id: 'wraparound' } },
    ],
  },
  {
    id: 'maintenance',
    title: 'Vacuum and space',
    summary: 'The housekeeping Oracle does in undo, PostgreSQL does with VACUUM.',
    rows: [
      { aspect: 'Removing old versions', oracle: 'Automatic (undo retention)', postgres: 'VACUUM / autovacuum; triggered at threshold + scale_factor × rows', link: { kind: 'lab', id: 'bloat' } },
      { aspect: 'Shrinking a table', oracle: 'ALTER TABLE … SHRINK SPACE / MOVE ONLINE', postgres: 'REPACK (CONCURRENTLY) in PG 19; VACUUM FULL and plain REPACK lock the table', link: { kind: 'case', id: 'bloated-orders' } },
      { aspect: 'Optimizer statistics', oracle: 'DBMS_STATS, the auto stats job', postgres: 'ANALYZE and autoanalyze (run by autovacuum)', link: { kind: 'case', id: 'report-after-load' } },
      { aspect: 'Freezing', oracle: 'Not needed', postgres: 'VACUUM freezes old rows; an anti-wraparound vacuum is forced at autovacuum_freeze_max_age', link: { kind: 'lab', id: 'wraparound' } },
    ],
  },
  {
    id: 'locking',
    title: 'Locking',
    summary: 'Row locks in the row header, 8 table lock modes, and DDL that waits instead of failing.',
    rows: [
      { aspect: 'Row locks', oracle: 'ITL slot and lock byte in the block', postgres: 't_xmax and infomask bits in the tuple; multixact for shared lockers', link: { kind: 'lab', id: 'locks' } },
      { aspect: 'Table locks', oracle: 'TM enqueue: 5 modes', postgres: '8 modes, ACCESS SHARE to ACCESS EXCLUSIVE (pg_locks)', link: { kind: 'lab', id: 'locks' } },
      { aspect: 'Busy table and DDL', oracle: 'ORA-00054 at once (or wait up to ddl_lock_timeout)', postgres: 'Waits forever by default and blocks everyone behind it; set lock_timeout', link: { kind: 'case', id: 'deploy-outage' } },
      { aspect: 'Deadlocks', oracle: 'ORA-00060: the statement is rolled back', postgres: 'ERROR 40P01: the whole transaction is aborted; checked after deadlock_timeout', link: { kind: 'lab', id: 'locks' } },
      { aspect: 'Finding the blocker', oracle: 'V$SESSION.BLOCKING_SESSION, V$LOCK', postgres: 'pg_blocking_pids(pid), pg_locks, pg_stat_activity.wait_event', link: { kind: 'case', id: 'deploy-outage' } },
      { aspect: 'Online index build', oracle: 'CREATE INDEX … ONLINE', postgres: 'CREATE INDEX CONCURRENTLY', link: { kind: 'case', id: 'slow-customer-page' } },
    ],
  },
  {
    id: 'wal',
    title: 'Redo, WAL and recovery',
    summary: 'One WAL stream in 16 MB segments, with full-page images and redo-only recovery.',
    rows: [
      { aspect: 'Redo', oracle: 'Online redo log groups, switched in a circle', postgres: 'WAL segment files in pg_wal, kept or recycled as needed; max_wal_size is a soft target', link: { kind: 'lab', id: 'wal' } },
      { aspect: 'Log position', oracle: 'SCN / RBA', postgres: 'LSN, a byte position such as 2/1A002B40', link: { kind: 'lab', id: 'wal' } },
      { aspect: 'Torn blocks', oracle: 'Block checks; RMAN block media recovery', postgres: 'Full-page images: the first change to a page after a checkpoint logs all 8 KB', link: { kind: 'lab', id: 'wal' } },
      { aspect: 'Checkpoint frequency', oracle: 'Log switches, FAST_START_MTTR_TARGET', postgres: 'checkpoint_timeout and max_wal_size', link: { kind: 'case', id: 'import-latency' } },
      { aspect: 'Crash recovery', oracle: 'Roll forward, then roll back with undo', postgres: 'Redo only, from the REDO point; aborted changes simply stay invisible', link: { kind: 'scenario', id: 'pg-recovery' } },
      { aspect: 'Archiving', oracle: 'ARCHIVELOG mode, ARCn', postgres: 'archive_mode + archive_command or archive_library', gotcha: 'A failing archive_command keeps WAL in pg_wal until the disk is full.' },
    ],
  },
  {
    id: 'ha',
    title: 'Backup, replication and HA',
    summary: 'Physical streaming replication is built in. Backups and failover use separate tools.',
    rows: [
      { aspect: 'Physical standby', oracle: 'Data Guard physical standby', postgres: 'Streaming replication to a hot standby (read-only queries allowed)', link: { kind: 'scenario', id: 'pg-replication' } },
      { aspect: 'Keeping logs for a standby', oracle: 'Archive gap resolution, FAL', postgres: 'Replication slots (or wal_keep_size); an abandoned slot fills the disk', link: { kind: 'case', id: 'pg-wal-full' } },
      { aspect: 'Logical replication', oracle: 'GoldenGate, XStream', postgres: 'Built-in publications and subscriptions, plus logical decoding for CDC tools' },
      { aspect: 'Failover', oracle: 'Data Guard broker, Fast-Start Failover', postgres: 'pg_ctl promote or pg_promote(); automatic failover needs a tool such as Patroni', gotcha: 'PostgreSQL itself does not decide to fail over. Plan the cluster manager.' },
      { aspect: 'Backups', oracle: 'RMAN', postgres: 'pg_basebackup (incremental since PG 17), or tools such as pgBackRest and Barman; pg_dump for logical exports' },
      { aspect: 'Shared-disk clustering', oracle: 'RAC', postgres: 'No equivalent. Scale reads with standbys; scale writes by sharding (for example Citus)' },
    ],
  },
  {
    id: 'ops',
    title: 'Configuration and monitoring',
    summary: 'A text config file, a few settings views, and live statistics instead of AWR.',
    rows: [
      { aspect: 'Parameters', oracle: 'spfile / init.ora, ALTER SYSTEM … SCOPE', postgres: 'postgresql.conf, postgresql.auto.conf (written by ALTER SYSTEM); pg_settings.context says if a reload or restart is needed' },
      { aspect: 'Applying a change', oracle: 'SCOPE=MEMORY / SPFILE / BOTH', postgres: 'SELECT pg_reload_conf() for sighup settings; restart for postmaster settings' },
      { aspect: 'Sessions', oracle: 'V$SESSION', postgres: 'pg_stat_activity', link: { kind: 'case', id: 'vacuum-cannot-clean' } },
      { aspect: 'Top SQL', oracle: 'AWR, V$SQL', postgres: 'pg_stat_statements extension (cumulative, no snapshots)', link: { kind: 'case', id: 'slow-customer-page' } },
      { aspect: 'Wait events', oracle: 'ASH, V$SESSION_WAIT', postgres: 'wait_event_type / wait_event in pg_stat_activity (sample it yourself; no built-in ASH)' },
      { aspect: 'Alert log', oracle: 'alert_<SID>.log', postgres: 'The server log (log_destination, logging_collector); log_checkpoints and log_lock_waits are on by default in PG 19' },
      { aspect: 'Execution plans', oracle: 'DBMS_XPLAN, SQL Monitor', postgres: 'EXPLAIN (ANALYZE, BUFFERS); PG 19 adds EXPLAIN (ANALYZE, IO)', link: { kind: 'case', id: 'slow-customer-page' } },
    ],
  },
]
