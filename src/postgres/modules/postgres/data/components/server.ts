import type { OracleComponent } from '../../../../types'
import { COLORS as C, LAYER_Y, SHARED_BUFFERS } from '../layout'

const yBg = 0.5 // background processes sit below the shared memory plate
const zBg = 3.9
/** Alternate label heights so neighbouring process labels do not overlap. */
const high: [number, number, number] = [0, 1.55, 0]

/** The server: shared memory and the background processes. */
export const serverComponents: OracleComponent[] = [
  {
    id: 'server',
    name: 'PostgreSQL server (cluster)',
    shortName: 'PostgreSQL server',
    layer: 'server',
    family: 'container',
    shape: 'glass',
    position: [0, LAYER_Y.server, 0.5],
    size: [24, 7, 10.5],
    color: C.container,
    isContainer: true,
    labelOffset: [-9.6, 3.9, 5.2],
    plain:
      'One running PostgreSQL server: the postmaster, its child processes and the shared memory they use. PostgreSQL calls the data directory plus this server a "database cluster".',
    description:
      'A cluster serves many databases from one PGDATA directory, one set of background processes and one shared_buffers. Each connection is bound to one database. Roles (users) and tablespaces are cluster-wide.',
    details: [
      'Started and stopped with pg_ctl (or systemd): pg_ctl -D $PGDATA start | stop -m smart|fast|immediate.',
      'Several clusters can run on one host, each with its own PGDATA and port.',
      'pg_controldata $PGDATA shows the cluster state (in production, shut down, in crash recovery...).',
    ],
    parameters: [{ name: 'data_directory', context: 'postmaster', description: 'Location of PGDATA (usually given with -D or $PGDATA).' }],
    dba: [
      {
        title: 'Version, data directory and databases in this cluster',
        sql: "SELECT version();\nSHOW data_directory;\nSELECT oid, datname FROM pg_database ORDER BY oid;",
        views: ['pg_database'],
      },
    ],
    relatedIds: ['postmaster', 'sharedMemory'],
    oracle: {
      oracle: 'Instance + database (CDB)',
      postgres: 'Cluster',
      explanation:
        'A PostgreSQL cluster is close to an Oracle CDB: one set of processes and memory serving several databases. But a PostgreSQL database is more isolated than a PDB: a session cannot query another database directly (use postgres_fdw or dblink).',
      gotchas: ['A "schema" in PostgreSQL is a namespace inside a database, not a user as in Oracle.'],
    },
  },
  {
    id: 'sharedMemory',
    name: 'Shared memory',
    shortName: 'Shared memory',
    layer: 'server',
    family: 'container',
    shape: 'platform',
    position: [0, 3.2, -1.4],
    size: [22, 0.2, 5.4],
    color: C.memoryDeep,
    isContainer: true,
    labelOffset: [-9.4, 0.25, 2.5],
    plain: 'Memory that every PostgreSQL process can see. It is created once at startup and holds the page cache, the WAL buffers, transaction status and the lock table.',
    description:
      'The postmaster allocates the main shared memory segment at start. Its size is fixed until restart and comes mostly from shared_buffers, plus WAL buffers, SLRU caches (pg_xact, subtransactions, multixacts...), the lock tables and process arrays. Since PG 15 cumulative statistics also live in shared memory.',
    details: [
      'SHOW shared_memory_size; reports the total (PG 15+). shared_memory_size_in_huge_pages helps size Linux huge pages.',
      'With huge_pages = try (default) the server uses huge pages when the OS provides them.',
    ],
    parameters: [
      { name: 'huge_pages', default: 'try', context: 'postmaster', description: 'Use huge pages for shared memory: try, on or off.' },
      { name: 'shared_memory_type', default: 'mmap', context: 'postmaster', description: 'How the main segment is allocated (mmap, sysv, windows).' },
    ],
    dba: [
      {
        title: 'What shared memory is used for',
        sql: 'SELECT name, pg_size_pretty(allocated_size) AS size\n  FROM pg_shmem_allocations\n ORDER BY allocated_size DESC LIMIT 10;',
        views: ['pg_shmem_allocations'],
      },
    ],
    relatedIds: ['sharedBuffers', 'walBuffers', 'xactBuffers', 'lockTable'],
    oracle: {
      oracle: 'SGA',
      postgres: 'Shared memory',
      explanation:
        'The same role as the SGA, but much simpler: no shared pool and no library cache. Parsed SQL and plans are kept per session, not shared.',
      gotchas: ['There is no automatic memory management (no MEMORY_TARGET / SGA_TARGET). Sizes are set by hand and need a restart.'],
    },
  },
  {
    id: 'sharedBuffers',
    name: 'shared_buffers (buffer pool)',
    shortName: 'shared_buffers',
    layer: 'server',
    family: 'memory',
    shape: 'grid',
    position: SHARED_BUFFERS.center,
    grid: SHARED_BUFFERS,
    size: [5.9, 0.95, 2.5],
    color: C.memory,
    labelOffset: [0, 1.2, -1.4],
    plain:
      'PostgreSQL\'s own page cache. Each little cube is one 8 KB buffer that holds a copy of one page of a table or index. Reading a page that is already here is fast; otherwise it has to be read in.',
    description:
      'Every backend looks up pages here through a shared hash table (keyed by relation file, fork and block number). A buffer can be pinned (in use), dirty (changed, not yet written) or clean. When a free buffer is needed, a "clock sweep" picks a victim with a low usage count. Dirty buffers are written by the background writer, the checkpointer, or, as a last resort, by the backend itself.',
    details: [
      'Green flash: buffer hit or freshly read. Red: dirty (changed in memory).',
      'Hits and reads are counted per table in pg_statio_user_tables and per query in EXPLAIN (ANALYZE, BUFFERS).',
      'A "read" in PostgreSQL statistics may still come from the OS page cache, not the disk.',
      'Common starting point: about 25% of RAM on a dedicated server, leaving the rest for the OS cache.',
    ],
    parameters: [
      { name: 'shared_buffers', default: '128MB', context: 'postmaster', description: 'Size of the buffer pool. Needs a restart.' },
      { name: 'effective_cache_size', default: '4GB', context: 'user', description: 'Planner hint: how much of the data the OS cache + shared_buffers can hold. Allocates nothing.' },
    ],
    dba: [
      {
        title: 'Cache hit ratio per table',
        sql: 'SELECT relname, heap_blks_hit, heap_blks_read,\n       round(100.0 * heap_blks_hit / nullif(heap_blks_hit + heap_blks_read, 0), 1) AS hit_pct\n  FROM pg_statio_user_tables\n ORDER BY heap_blks_read DESC LIMIT 10;',
        views: ['pg_statio_user_tables'],
      },
      {
        title: 'What is in the buffer pool right now (pg_buffercache extension)',
        sql: 'CREATE EXTENSION IF NOT EXISTS pg_buffercache;\nSELECT c.relname, count(*) AS buffers, count(*) FILTER (WHERE b.isdirty) AS dirty\n  FROM pg_buffercache b JOIN pg_class c ON c.relfilenode = b.relfilenode\n GROUP BY c.relname ORDER BY buffers DESC LIMIT 10;',
        views: ['pg_buffercache'],
      },
    ],
    relatedIds: ['backend', 'bgwriter', 'checkpointer', 'osCache'],
    oracle: {
      oracle: 'Database buffer cache',
      postgres: 'shared_buffers',
      explanation:
        'Same job as the Oracle buffer cache. The big difference: Oracle usually bypasses the OS cache (direct I/O), so it gets most of the RAM. PostgreSQL relies on the OS page cache as a second layer, so shared_buffers is usually smaller.',
      gotchas: ['No KEEP or RECYCLE pools. Large sequential scans and VACUUM use a small ring buffer so they do not flush the whole cache.'],
    },
    interviewQuestion: {
      question: 'Why is shared_buffers usually set to about 25% of RAM rather than 70-80% like an Oracle SGA?',
      answer:
        'PostgreSQL reads and writes through the operating system, so the OS page cache acts as a second cache layer. A very large shared_buffers would mostly duplicate pages that are already in the OS cache (double buffering) and make checkpoints heavier. The remaining RAM is used by the OS cache, work_mem and maintenance operations.',
    },
  },
  {
    id: 'walBuffers',
    name: 'WAL buffers',
    shortName: 'WAL buffers',
    layer: 'server',
    family: 'memory',
    shape: 'ring',
    position: [-3.4, 4.45, -1.6],
    size: [0.95, 0.17, 0],
    color: C.memoryLight,
    plain:
      'A small circular buffer where every change is first described as a WAL record ("write-ahead log"). These records are written to the pg_wal files so a crash never loses a committed change.',
    description:
      'Backends insert WAL records into the WAL buffers while they change pages. At COMMIT the backend flushes WAL up to its commit record (unless synchronous_commit is off). The WAL writer also flushes in the background. Each position in the WAL stream is an LSN (log sequence number), shown like 0/3000148.',
    details: [
      'Rule: a dirty page may only be written to disk after the WAL that describes it has been flushed (write-ahead).',
      'The default (-1) sizes it to 1/32 of shared_buffers, between 64 kB and one WAL segment (16 MB).',
      'Wait event WALWrite / WalSync in pg_stat_activity means a session waits for WAL to reach disk.',
    ],
    parameters: [
      { name: 'wal_buffers', default: '-1 (auto)', context: 'postmaster', description: 'Size of the WAL buffers.' },
      { name: 'wal_level', default: 'replica', context: 'postmaster', description: 'How much is logged: minimal, replica or logical.' },
      { name: 'effective_wal_level', since: { since: 19 }, context: 'internal', description: 'Read-only: the WAL level actually in use. Rises to logical automatically when the first logical slot is created.' },
      { name: 'synchronous_commit', default: 'on', context: 'user', description: 'Whether COMMIT waits for its WAL to be flushed (and, with sync standbys, replicated).' },
    ],
    dba: [
      {
        title: 'Current WAL position and WAL activity',
        sql: 'SELECT pg_current_wal_lsn(), pg_walfile_name(pg_current_wal_lsn());\nSELECT wal_records, wal_fpi, pg_size_pretty(wal_bytes) AS wal_bytes, wal_buffers_full\n  FROM pg_stat_wal;',
        views: ['pg_stat_wal'],
      },
    ],
    relatedIds: ['backend', 'walwriter', 'walFiles'],
    oracle: {
      oracle: 'Redo log buffer',
      postgres: 'WAL buffers',
      explanation: 'Same idea: a circular buffer of change records. An LSN plays the role of an SCN-based redo address (RBA).',
      gotchas: [
        'There is no undo: WAL only has redo. Old row versions stay in the table itself (MVCC in the heap).',
        'Commits are usually flushed by the committing backend, not by a dedicated LGWR.',
      ],
    },
  },
  {
    id: 'xactBuffers',
    name: 'pg_xact (CLOG) buffers',
    shortName: 'pg_xact buffers',
    layer: 'server',
    family: 'memory',
    shape: 'box',
    position: [-9.3, 3.85, -1.6],
    size: [2.4, 0.9, 1.6],
    color: C.memoryLight,
    plain:
      'A cache of the "commit log": for every transaction ID, two bits that say in progress, committed, aborted or sub-committed. Readers use it to decide whether a row version counts.',
    description:
      'The commit status of transactions is stored in pg_xact (formerly pg_clog) as 2 bits per XID, managed by the SLRU ("simple LRU") cache in shared memory. When a backend checks a tuple whose xmin is not yet marked with hint bits, it looks the XID up here. Once known, it sets hint bits on the tuple so the next reader can skip the lookup.',
    details: [
      'One 8 KB pg_xact page covers 32,768 transactions.',
      'Other SLRUs: pg_subtrans, pg_multixact (shared row locks), pg_commit_ts, pg_notify, pg_serial.',
      'PG 17+: SLRU sizes are configurable, e.g. transaction_buffers.',
    ],
    parameters: [
      { name: 'transaction_buffers', default: '0 (auto)', context: 'postmaster', since: { since: 17 }, description: 'Size of the pg_xact SLRU cache. 0 = scale with shared_buffers.' },
    ],
    dba: [
      {
        title: 'SLRU cache statistics',
        sql: 'SELECT name, blks_hit, blks_read, blks_written FROM pg_stat_slru;',
        views: ['pg_stat_slru'],
      },
      { title: 'Status of one transaction', sql: 'SELECT pg_xact_status(\'744\'::xid8);', note: 'Returns committed, aborted, in progress or NULL if too old.' },
    ],
    relatedIds: ['backend', 'xactDir'],
    oracle: {
      oracle: 'Transaction table in the undo segment header',
      postgres: 'pg_xact (commit log)',
      explanation:
        'Oracle records transaction status in undo segment headers and uses delayed block cleanout. PostgreSQL keeps a compact bitmap of every XID\'s status and uses hint bits on tuples, which is a similar "clean out later" idea.',
    },
    verify: 'transaction_buffers default description (0 = auto) against PG 19 docs',
  },
  {
    id: 'lockTable',
    name: 'Lock table (heavyweight locks)',
    shortName: 'Lock table',
    layer: 'server',
    family: 'memory',
    shape: 'box',
    position: [-6.4, 3.85, -1.6],
    size: [2.4, 0.9, 1.6],
    labelOffset: [0, 2.0, 0],
    color: C.memoryLight,
    plain:
      'The list of table-level (and other object) locks every session holds or waits for. Row locks are NOT kept here: they are written into the row itself.',
    description:
      'The shared lock table stores "heavyweight" locks on relations, transaction IDs, advisory locks and more, in eight table lock modes from ACCESS SHARE to ACCESS EXCLUSIVE. Its size is fixed at startup by max_locks_per_transaction × (max_connections + max_prepared_transactions). Row locks live in the tuple header (xmax + infomask bits), so locking a million rows does not fill this table.',
    details: [
      'A waiting session shows wait_event_type = \'Lock\' in pg_stat_activity.',
      'Deadlock detection runs after a session has waited deadlock_timeout.',
      'Fast-path locks: weak locks on unshared relations are kept in the backend\'s PGPROC instead.',
    ],
    parameters: [
      { name: 'max_locks_per_transaction', default: '64', context: 'postmaster', description: 'Average number of object locks per transaction the table is sized for.' },
      { name: 'deadlock_timeout', default: '1s', context: 'superuser', description: 'Wait this long before checking for a deadlock.' },
      { name: 'lock_timeout', default: '0', context: 'user', description: 'Give up waiting for a lock after this long (0 = wait forever).' },
    ],
    dba: [
      {
        title: 'Who is blocking whom',
        sql: "SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event_type, wait_event,\n       left(query, 50) AS query\n  FROM pg_stat_activity\n WHERE cardinality(pg_blocking_pids(pid)) > 0;",
        views: ['pg_stat_activity', 'pg_locks'],
        waitEvents: ['relation', 'transactionid', 'tuple'],
      },
      {
        title: 'Lock statistics per lock type',
        sql: 'SELECT * FROM pg_stat_lock;',
        since: { since: 19 },
        views: ['pg_stat_lock'],
        note: 'New in PostgreSQL 19.',
      },
    ],
    relatedIds: ['backend'],
    oracle: {
      oracle: 'Enqueues (V$LOCK) + ITL row locks',
      postgres: 'Lock table + row locks in the tuple header',
      explanation:
        'Very close to Oracle: table locks are in a shared structure (V$LOCK ≈ pg_locks), and row locks are stored in the data block (Oracle ITL ≈ PostgreSQL xmax + infomask). In both, readers never block writers.',
      gotchas: ['ALTER TABLE usually takes ACCESS EXCLUSIVE, which queues behind long transactions and blocks everyone behind it. Use lock_timeout in migrations.'],
    },
  },

  // ──────────────────────────── background processes ────────────────────────────
  {
    id: 'checkpointer',
    name: 'Checkpointer',
    shortName: 'checkpointer',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [-11, yBg, zBg],
    size: [0.42, 0, 0],
    color: C.process,
    backendType: 'checkpointer',
    plain: 'Every few minutes it writes all changed pages to disk and marks a safe point, so crash recovery only has to replay WAL from there.',
    description:
      'A checkpoint writes every dirty buffer, fsyncs the files, then writes a checkpoint record to WAL and updates pg_control. Its REDO point is where crash recovery starts. Checkpoints happen every checkpoint_timeout, when max_wal_size worth of WAL has been written, or on CHECKPOINT / shutdown. Writes are spread over checkpoint_completion_target of the interval.',
    details: [
      'After a checkpoint, the first change to each page writes a full-page image to WAL (full_page_writes) to protect against torn pages.',
      'Frequent "checkpoints are occurring too frequently" messages in the log mean max_wal_size is too small.',
      'PG 17 moved checkpoint statistics from pg_stat_bgwriter to pg_stat_checkpointer.',
    ],
    parameters: [
      { name: 'checkpoint_timeout', default: '5min', context: 'sighup', description: 'Maximum time between automatic checkpoints.' },
      { name: 'max_wal_size', default: '1GB', context: 'sighup', description: 'WAL volume that triggers a checkpoint.' },
      { name: 'checkpoint_completion_target', default: '0.9', context: 'sighup', description: 'Spread checkpoint writes over this fraction of the interval.' },
      { name: 'log_checkpoints', default: 'on', context: 'sighup', description: 'Log each checkpoint with timings (on by default since PG 15).' },
    ],
    dba: [
      {
        title: 'Timed vs requested checkpoints',
        sql: 'SELECT num_timed, num_requested, write_time, sync_time, buffers_written\n  FROM pg_stat_checkpointer;',
        since: { since: 17 },
        views: ['pg_stat_checkpointer'],
        waitEvents: ['CheckpointerMain', 'DataFileSync'],
        note: 'Before PG 17 use checkpoints_timed and checkpoints_req in pg_stat_bgwriter.',
      },
    ],
    relatedIds: ['sharedBuffers', 'globalDir', 'walFiles'],
    oracle: {
      oracle: 'CKPT + DBWn checkpoint writes',
      postgres: 'Checkpointer',
      explanation:
        'Combines what CKPT signals and what DBWn writes during a checkpoint. There is no incremental checkpoint or FAST_START_MTTR_TARGET; you tune checkpoint_timeout and max_wal_size.',
    },
  },
  {
    id: 'bgwriter',
    name: 'Background writer',
    shortName: 'bgwriter',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [-8.25, yBg, zBg],
    size: [0.42, 0, 0],
    labelOffset: high,
    color: C.process,
    backendType: 'background writer',
    plain: 'Quietly writes some changed pages ahead of time, so that backends looking for a free buffer rarely have to write one themselves.',
    description:
      'Wakes every bgwriter_delay, looks ahead of the clock sweep and writes dirty buffers that are likely to be reused soon. It does not mark checkpoints. If it cannot keep up, backends must write dirty victim buffers themselves, which slows queries.',
    details: [
      'Writes go to the OS page cache; the checkpointer fsyncs them later.',
      'maxwritten_clean > 0 in pg_stat_bgwriter means it hit bgwriter_lru_maxpages.',
    ],
    parameters: [
      { name: 'bgwriter_delay', default: '200ms', context: 'sighup', description: 'Sleep between rounds.' },
      { name: 'bgwriter_lru_maxpages', default: '100', context: 'sighup', description: 'Maximum buffers written per round (0 disables it).' },
      { name: 'bgwriter_lru_multiplier', default: '2.0', context: 'sighup', description: 'How far ahead of recent demand to clean.' },
    ],
    dba: [
      {
        title: 'Is the background writer keeping up?',
        sql: "SELECT buffers_clean, maxwritten_clean, buffers_alloc FROM pg_stat_bgwriter;\nSELECT backend_type, writes FROM pg_stat_io\n WHERE object = 'relation' AND context = 'normal' AND writes > 0;",
        views: ['pg_stat_bgwriter', 'pg_stat_io'],
        waitEvents: ['BgWriterMain', 'BgWriterHibernate'],
      },
    ],
    relatedIds: ['sharedBuffers'],
    oracle: {
      oracle: 'DBWn (LRU / free-buffer writes)',
      postgres: 'Background writer',
      explanation: 'Like DBWn writing cold dirty buffers to keep free buffers available. The checkpoint part of DBWn\'s job belongs to the checkpointer.',
    },
  },
  {
    id: 'walwriter',
    name: 'WAL writer',
    shortName: 'walwriter',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [-5.5, yBg, zBg],
    size: [0.42, 0, 0],
    color: C.process,
    backendType: 'walwriter',
    plain: 'Flushes the WAL buffers to the pg_wal files in the background, so the buffers do not fill up and asynchronous commits reach disk quickly.',
    description:
      'Wakes every wal_writer_delay and writes and fsyncs WAL. Synchronous commits normally flush their own WAL; the WAL writer matters most for synchronous_commit = off and for keeping WAL buffers from filling.',
    details: ['With synchronous_commit = off, a crash can lose up to about 3 × wal_writer_delay of commits, but never corrupts data.'],
    parameters: [
      { name: 'wal_writer_delay', default: '200ms', context: 'sighup', description: 'Sleep between WAL flushes.' },
      { name: 'wal_writer_flush_after', default: '1MB', context: 'sighup', description: 'Flush once this much WAL has been written.' },
    ],
    dba: [{ title: 'WAL writer state', sql: "SELECT pid, wait_event FROM pg_stat_activity WHERE backend_type = 'walwriter';", waitEvents: ['WalWriterMain'] }],
    relatedIds: ['walBuffers', 'walFiles'],
    oracle: {
      oracle: 'LGWR',
      postgres: 'WAL writer (plus backends flushing at commit)',
      explanation:
        'Oracle sessions always wait on LGWR ("log file sync"). In PostgreSQL the committing backend usually does the WAL flush itself; the WAL writer helps in the background.',
    },
  },
  {
    id: 'autovacLauncher',
    name: 'Autovacuum launcher',
    shortName: 'autovacuum launcher',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [-2.75, yBg, zBg],
    size: [0.42, 0, 0],
    labelOffset: high,
    color: C.process,
    backendType: 'autovacuum launcher',
    plain: 'A scheduler. It decides which tables need cleaning up (dead row versions, old transaction IDs) and starts workers to do it.',
    description:
      'Every autovacuum_naptime it looks at each database and starts autovacuum workers, up to autovacuum_max_workers. A table is vacuumed when its dead tuples pass autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor × reltuples (capped by autovacuum_vacuum_max_threshold, PG 18+), and analysed on a similar rule. PG 19 adds a scoring system that orders tables by need, visible in pg_stat_autovacuum_scores.',
    details: [
      'Also forces "anti-wraparound" vacuums when a table\'s relfrozenxid age passes autovacuum_freeze_max_age, even if autovacuum is off.',
      'PG 18: autovacuum_worker_slots reserves slots, so autovacuum_max_workers can change with a reload.',
    ],
    parameters: [
      { name: 'autovacuum', default: 'on', context: 'sighup', description: 'Turn the launcher on or off (wraparound vacuums run anyway).' },
      { name: 'autovacuum_naptime', default: '1min', context: 'sighup', description: 'Pause between checks of each database.' },
      { name: 'autovacuum_max_workers', default: '3', context: 'sighup', description: 'Maximum workers at once.' },
      { name: 'autovacuum_vacuum_scale_factor', default: '0.2', context: 'sighup', description: 'Fraction of the table that must be dead before vacuum.' },
      { name: 'autovacuum_vacuum_max_threshold', default: '100000000', context: 'sighup', since: { since: 18 }, description: 'Upper limit on the computed threshold, so huge tables are vacuumed more often.' },
    ],
    dba: [
      {
        title: 'How autovacuum ranks tables',
        sql: 'SELECT * FROM pg_stat_autovacuum_scores ORDER BY 1 LIMIT 10;',
        since: { since: 19 },
        views: ['pg_stat_autovacuum_scores'],
        note: 'One row per table in the current database with its autovacuum scores.',
      },
      {
        title: 'Dead tuples and last autovacuum per table',
        sql: 'SELECT relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze\n  FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;',
        views: ['pg_stat_user_tables'],
        waitEvents: ['AutovacuumMain'],
      },
    ],
    relatedIds: ['autovacWorker'],
    oracle: {
      oracle: 'No direct equivalent (undo retention + SMON cleanup)',
      postgres: 'Autovacuum',
      explanation:
        'Oracle keeps old row versions in undo and reuses that space automatically. PostgreSQL keeps old versions in the table itself, so something must remove them: that is VACUUM, and autovacuum runs it for you.',
      gotchas: ['Never turn autovacuum off on a busy system. Tune it per table instead (ALTER TABLE ... SET (autovacuum_vacuum_scale_factor = 0.01)).'],
    },
    verify: 'pg_stat_autovacuum_scores column names, to replace ORDER BY 1 with a named score column',
  },
  {
    id: 'autovacWorker',
    name: 'Autovacuum worker',
    shortName: 'autovacuum worker',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [0, yBg, zBg],
    size: [0.36, 0, 0],
    color: C.processLight,
    backendType: 'autovacuum worker',
    plain: 'Does the actual cleaning: removes dead row versions, updates the visibility map, freezes old rows and refreshes statistics.',
    description:
      'Started by the launcher for one table at a time. It runs VACUUM and/or ANALYZE with cost-based throttling (autovacuum_vacuum_cost_delay / cost_limit), so it does not swamp I/O. PG 19 lets autovacuum vacuum indexes with parallel workers (autovacuum_max_parallel_workers).',
    details: [
      'Shows up in pg_stat_activity with query = \'autovacuum: VACUUM public.orders\'.',
      'Progress is in pg_stat_progress_vacuum.',
      'A long-running transaction elsewhere stops it from removing recently dead rows.',
    ],
    parameters: [
      { name: 'autovacuum_vacuum_cost_delay', default: '2ms', context: 'sighup', description: 'Sleep when the cost limit is reached.' },
      { name: 'autovacuum_vacuum_cost_limit', default: '-1', context: 'sighup', description: 'Cost budget before sleeping (-1 = use vacuum_cost_limit, 200).' },
      { name: 'autovacuum_max_parallel_workers', context: 'sighup', since: { since: 19 }, description: 'Parallel workers autovacuum may use for index vacuuming.' },
    ],
    dba: [
      {
        title: 'Vacuum progress',
        sql: 'SELECT pid, relid::regclass, phase, heap_blks_scanned, heap_blks_total\n  FROM pg_stat_progress_vacuum;',
        views: ['pg_stat_progress_vacuum'],
      },
    ],
    relatedIds: ['autovacLauncher', 'sharedBuffers', 'maintenanceWorkMem'],
    oracle: { oracle: 'No direct equivalent', postgres: 'Autovacuum worker', explanation: 'Think of it as the space-reclaiming job that Oracle\'s undo design makes unnecessary.' },
    verify: 'autovacuum_max_parallel_workers default and context',
  },
  {
    id: 'archiver',
    name: 'Archiver',
    shortName: 'archiver',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [2.75, yBg, zBg],
    size: [0.42, 0, 0],
    labelOffset: high,
    color: C.process,
    backendType: 'archiver',
    plain: 'Copies each finished WAL file to a safe place (another disk, a backup server, object storage), so you can restore to any point in time.',
    description:
      'Runs only when archive_mode is on. When a WAL segment is complete, a .ready file appears in pg_wal/archive_status; the archiver runs archive_command (or an archive_library module, PG 15+) and renames it to .done on success. If archiving fails, WAL files pile up in pg_wal.',
    details: ['Needed for point-in-time recovery (PITR) with pg_basebackup, pgBackRest, Barman or WAL-G.', 'failed_count rising in pg_stat_archiver is an early warning for a full disk.'],
    parameters: [
      { name: 'archive_mode', default: 'off', context: 'postmaster', description: 'on, off, or always (also archive on a standby).' },
      { name: 'archive_command', default: "''", context: 'sighup', description: 'Shell command to copy one segment: %p = path, %f = file name.' },
      { name: 'archive_library', default: "''", context: 'sighup', since: { since: 15 }, description: 'Loadable archive module used instead of archive_command.' },
      { name: 'archive_timeout', default: '0', context: 'sighup', description: 'Force a WAL switch after this long, so quiet systems still archive.' },
    ],
    dba: [
      {
        title: 'Is archiving healthy?',
        sql: 'SELECT archived_count, last_archived_wal, failed_count, last_failed_wal, last_failed_time\n  FROM pg_stat_archiver;',
        views: ['pg_stat_archiver'],
        waitEvents: ['ArchiverMain'],
      },
    ],
    relatedIds: ['walFiles', 'archiveDest'],
    oracle: {
      oracle: 'ARCn + LOG_ARCHIVE_DEST_n',
      postgres: 'Archiver + archive_command',
      explanation: 'Same purpose as ARCHIVELOG mode. Instead of destinations, you give a command or module that copies the file.',
      gotchas: ['A failing archive_command does not stop the database, but pg_wal keeps growing until the disk is full.'],
    },
  },
  {
    id: 'walsender',
    name: 'WAL sender',
    shortName: 'walsender',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [5.5, yBg, zBg],
    size: [0.42, 0, 0],
    color: C.process,
    backendType: 'walsender',
    plain: 'Streams WAL to a standby server or to a logical replication subscriber, as it is written.',
    description:
      'Each replication connection (from a standby\'s walreceiver, pg_basebackup or a logical subscriber) gets its own walsender, forked like a backend. It reads WAL from pg_wal (or the WAL buffers) and sends it over the connection. A replication slot remembers how far the consumer has got, so the needed WAL is kept.',
    details: ['Only runs while something is connected for replication.', 'Lag columns in pg_stat_replication: write_lag, flush_lag, replay_lag.'],
    parameters: [
      { name: 'max_wal_senders', default: '10', context: 'postmaster', description: 'Maximum concurrent walsender processes.' },
      { name: 'max_replication_slots', default: '10', context: 'postmaster', description: 'Maximum replication slots.' },
      { name: 'max_slot_wal_keep_size', default: '-1', context: 'sighup', description: 'Cap on WAL kept for slots (-1 = unlimited: an inactive slot can fill the disk).' },
    ],
    dba: [
      {
        title: 'Replication status and lag',
        sql: 'SELECT application_name, state, sent_lsn, replay_lsn, replay_lag\n  FROM pg_stat_replication;',
        views: ['pg_stat_replication', 'pg_replication_slots'],
        waitEvents: ['WalSenderMain', 'WalSenderWaitForWal'],
      },
    ],
    relatedIds: ['walFiles', 'walreceiver'],
    oracle: {
      oracle: 'Data Guard redo transport (LNS / TTnn)',
      postgres: 'WAL sender (streaming replication)',
      explanation: 'Plays the role of Data Guard redo transport. A physical standby is a byte-for-byte copy kept up to date by replaying WAL.',
    },
  },
  {
    id: 'logicalLauncher',
    name: 'Logical replication launcher',
    shortName: 'logical rep. launcher',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [8.25, yBg, zBg],
    size: [0.42, 0, 0],
    labelOffset: high,
    color: C.process,
    backendType: 'logical replication launcher',
    plain: 'Starts the worker processes that apply changes from logical replication subscriptions on this server.',
    description:
      'Always running (unless max_logical_replication_workers = 0). For each enabled subscription it starts a "logical replication worker" (apply worker) that connects to the publisher and applies row changes. PG 19 can replicate sequence values (FOR ALL SEQUENCES) and has an EXCEPT clause for FOR ALL TABLES publications.',
    details: ['Publisher side: CREATE PUBLICATION. Subscriber side: CREATE SUBSCRIPTION ... CONNECTION ... PUBLICATION ...'],
    parameters: [
      { name: 'max_logical_replication_workers', default: '4', context: 'postmaster', description: 'Maximum apply and table-sync workers.' },
      { name: 'max_worker_processes', default: '8', context: 'postmaster', description: 'Total background worker slots (shared with parallel query and extensions).' },
    ],
    dba: [
      {
        title: 'Subscriptions on this server',
        sql: 'SELECT subname, worker_type, received_lsn, latest_end_lsn FROM pg_stat_subscription;',
        views: ['pg_stat_subscription', 'pg_stat_subscription_stats'],
        waitEvents: ['LogicalLauncherMain'],
      },
    ],
    relatedIds: ['walsender'],
    oracle: { oracle: 'GoldenGate / Oracle Streams', postgres: 'Built-in logical replication', explanation: 'Row-level replication between independent databases, built into the server.' },
  },
  {
    id: 'ioWorkers',
    name: 'I/O workers (asynchronous I/O)',
    shortName: 'I/O workers',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [11, yBg, zBg],
    size: [0.42, 0, 0],
    color: C.process,
    since: { since: 18 },
    backendType: 'io worker',
    plain: 'Helper processes that do disk reads for the backends, so a backend can ask for several pages at once and keep working while they arrive.',
    description:
      'PostgreSQL 18 added asynchronous I/O. With io_method = worker (the default), backends hand reads to a pool of I/O worker processes; io_uring (Linux) and sync are the alternatives. PG 19 replaces the fixed io_workers setting with io_min_workers and io_max_workers, and the pool grows and shrinks between them.',
    details: [
      'Sequential scans, bitmap heap scans and VACUUM benefit most, through read streams that read ahead.',
      'EXPLAIN (ANALYZE, IO) in PG 19 reports asynchronous I/O activity.',
      'pg_aios (PG 18+) lists I/O operations currently in progress.',
    ],
    parameters: [
      { name: 'io_method', default: 'worker', context: 'postmaster', since: { since: 18 }, description: 'worker, io_uring or sync.' },
      { name: 'io_min_workers', context: 'sighup', since: { since: 19 }, description: 'Smallest I/O worker pool.' },
      { name: 'io_max_workers', context: 'sighup', since: { since: 19 }, description: 'Largest I/O worker pool.' },
      { name: 'effective_io_concurrency', default: '16', context: 'user', description: 'How many concurrent reads to issue ahead (default raised to 16 in PG 18).' },
    ],
    dba: [
      { title: 'I/O in flight', sql: 'SELECT * FROM pg_aios;', since: { since: 18 }, views: ['pg_aios'] },
      {
        title: 'Reads by process type',
        sql: "SELECT backend_type, object, context, reads, hits\n  FROM pg_stat_io WHERE reads > 0 ORDER BY reads DESC;",
        views: ['pg_stat_io'],
      },
    ],
    relatedIds: ['backend', 'osCache', 'sharedBuffers'],
    oracle: {
      oracle: 'Asynchronous I/O (DISK_ASYNCH_IO) / DBWR I/O slaves',
      postgres: 'I/O workers',
      explanation: 'Oracle has used asynchronous I/O for decades. PostgreSQL 18 is the first release where backend reads can be asynchronous.',
    },
    verify: 'backend_type string for I/O workers; io_min_workers / io_max_workers defaults and context in PG 19',
  },
  {
    id: 'walreceiver',
    name: 'WAL receiver (standby only)',
    shortName: 'walreceiver (standby)',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [14.2, yBg, zBg],
    size: [0.34, 0, 0],
    color: C.processLight,
    backendType: 'walreceiver',
    plain: 'Runs only on a standby server. It connects to the primary, receives the WAL stream and writes it into the standby\'s pg_wal.',
    description:
      'Started by the startup process on a standby that has primary_conninfo set. It connects to a walsender on the primary, writes and flushes the received WAL, and reports its position back so the primary can show lag and, with synchronous replication, release waiting commits.',
    details: ['Drawn outside the server box: on a primary server this process does not exist.', 'Status in pg_stat_wal_receiver on the standby.'],
    parameters: [
      { name: 'primary_conninfo', context: 'sighup', description: 'Connection string to the primary.' },
      { name: 'primary_slot_name', context: 'sighup', description: 'Replication slot to use on the primary.' },
    ],
    dba: [{ title: 'On the standby', sql: 'SELECT status, flushed_lsn, latest_end_time FROM pg_stat_wal_receiver;', views: ['pg_stat_wal_receiver'] }],
    relatedIds: ['startupProc', 'walsender'],
    oracle: { oracle: 'Data Guard RFS', postgres: 'WAL receiver', explanation: 'Receives the change stream on the standby, like RFS writing standby redo logs.' },
  },
  {
    id: 'startupProc',
    name: 'Startup process (recovery / standby)',
    shortName: 'startup (recovery)',
    layer: 'server',
    family: 'process',
    shape: 'sphere',
    position: [16.6, yBg, zBg],
    labelOffset: [0, 1.55, 0],
    size: [0.34, 0, 0],
    color: C.processLight,
    backendType: 'startup',
    plain: 'Replays WAL. On a primary it only runs during crash recovery at startup; on a standby it runs all the time, applying the stream from the primary.',
    description:
      'Reads WAL records from the checkpoint\'s REDO point and applies them to data pages. There is no undo phase: changes of transactions that never committed are replayed too and simply stay invisible, because pg_xact does not mark them committed. On a hot standby it applies WAL while read-only queries run.',
    details: ['Drawn outside the server box: on a running primary this process has already finished.', 'PG 19: pg_stat_recovery shows statistics about the recovery state.'],
    parameters: [
      { name: 'hot_standby', default: 'on', context: 'postmaster', description: 'Allow read-only queries during recovery.' },
      { name: 'recovery_target_time', context: 'postmaster', description: 'Stop recovery at this time (point-in-time recovery).' },
    ],
    dba: [
      { title: 'Am I in recovery? How far has replay got?', sql: 'SELECT pg_is_in_recovery(), pg_last_wal_replay_lsn(), pg_last_xact_replay_timestamp();' },
      { title: 'Recovery statistics', sql: 'SELECT * FROM pg_stat_recovery;', since: { since: 19 }, views: ['pg_stat_recovery'] },
    ],
    relatedIds: ['walreceiver', 'walFiles'],
    oracle: {
      oracle: 'SMON instance recovery / Data Guard MRP',
      postgres: 'Startup process',
      explanation: 'Does the roll-forward that SMON does at instance recovery and that MRP does on a physical standby. There is no roll-back phase.',
    },
  },
]
