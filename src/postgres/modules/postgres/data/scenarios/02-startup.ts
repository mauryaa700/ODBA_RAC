import type { Scenario } from '../../../../types'
import { CAM } from './camera'
import { AUX, BACKEND, SHARED, STANDBY } from './groups'

/**
 * Walkthrough 2: pg_ctl start, then pg_ctl stop.
 * Branch: option `immediateStop` (fast shutdown with a checkpoint, or immediate shutdown without one).
 */
export const startupScenario: Scenario = {
  id: 'pg-startup',
  title: 'Startup and shutdown',
  summary:
    'Start a stopped cluster and stop it again. You will see the postmaster read its configuration, create shared memory and start the background processes, how the startup process decides whether recovery is needed, and why the shutdown mode decides how the next start goes.',
  sqlExample: 'pg_ctl -D /var/lib/postgresql/19/main start\n# ... later\npg_ctl -D /var/lib/postgresql/19/main stop -m fast',
  initialState: {
    absent: [...SHARED, ...BACKEND, ...AUX, ...STANDBY, 'postmaster', 'hbaRules'],
    counters: { clusterState: 'shut down' },
  },
  oracle: {
    oracle: 'STARTUP (NOMOUNT, MOUNT, OPEN) and SHUTDOWN NORMAL / IMMEDIATE / ABORT',
    postgres: 'pg_ctl start, and pg_ctl stop -m smart / fast / immediate',
    explanation:
      'There are no NOMOUNT and MOUNT stages: the postmaster creates shared memory, the startup process reads pg_control, and the cluster opens all its databases at once. The shutdown modes map well: smart is like NORMAL, fast is like IMMEDIATE (roll back sessions, then checkpoint), and immediate is like ABORT (no checkpoint, crash recovery on the next start).',
    gotchas: [
      'You cannot open one database of a cluster and leave the others closed: they share one postmaster and one WAL.',
      'pg_ctl stop -m immediate is not an emergency button to use lightly. The next start replays all WAL since the last checkpoint.',
    ],
  },
  steps: [
    {
      id: 'st-start',
      title: 'pg_ctl start launches the postmaster',
      caption: 'The postmaster starts and reads postgresql.conf, postgresql.auto.conf and pg_hba.conf.',
      explanation:
        'pg_ctl (or systemd) starts the postgres binary with the data directory. This first process is the postmaster. It reads postgresql.conf, then postgresql.auto.conf (written by ALTER SYSTEM, so it wins), then pg_hba.conf and pg_ident.conf. It creates the lock file postmaster.pid in PGDATA so that a second postmaster cannot start on the same directory.',
      notes: [
        'A typo in postgresql.conf stops the start here: the error is in the server log, not in the pg_ctl output.',
        '"FATAL: lock file "postmaster.pid" already exists" means a postmaster is running, or one died without removing the file.',
      ],
      dba: [
        { title: 'Where the settings came from', sql: "SELECT name, setting, sourcefile, sourceline\n  FROM pg_settings WHERE source = 'configuration file';", views: ['pg_settings'] },
        { title: 'Settings files with errors', sql: 'SELECT sourcefile, sourceline, name, error FROM pg_file_settings WHERE error IS NOT NULL;', views: ['pg_file_settings'] },
      ],
      highlight: ['postmaster', 'confFiles', 'hbaFile'],
      packetPath: ['confFiles', 'postmaster'],
      packetLabel: 'postgresql.conf',
      packetColor: '#e9d8ff',
      cameraTarget: CAM.postmasterConf,
      effects: { show: ['postmaster', 'hbaRules'] },
    },
    {
      id: 'st-shmem',
      title: 'The postmaster creates shared memory',
      caption: 'shared_buffers, WAL buffers, pg_xact buffers and the lock table are allocated once.',
      explanation:
        'The postmaster sizes and creates one shared memory area: shared_buffers, the WAL buffers, the SLRU caches such as pg_xact, the lock table and many smaller structures. Every process it starts later inherits it. Settings with the "postmaster" context, such as shared_buffers and max_connections, can only change here, which is why they need a restart.',
      notes: [
        'With huge_pages = try (the default) Linux huge pages are used when enough are reserved; with huge_pages = on the start fails if they are not.',
        'The postmaster opens its listening sockets now, but connections are refused with "the database system is starting up" until recovery is done.',
      ],
      whyItMatters:
        'If the kernel cannot provide the memory, the start fails here with "could not map anonymous shared memory". Check shared_memory_size before raising shared_buffers.',
      dba: [
        { title: 'Total shared memory and huge pages needed', sql: 'SHOW shared_memory_size;\nSHOW shared_memory_size_in_huge_pages;', settings: ['shared_memory_size', 'shared_memory_size_in_huge_pages'], since: { since: 15 } },
        { title: 'What is inside shared memory', sql: 'SELECT name, pg_size_pretty(allocated_size)\n  FROM pg_shmem_allocations ORDER BY allocated_size DESC LIMIT 8;', views: ['pg_shmem_allocations'] },
      ],
      highlight: ['postmaster', ...SHARED],
      packetPath: ['postmaster', 'sharedBuffers'],
      packetLabel: 'allocate shared memory',
      packetColor: '#8cc2ff',
      cameraTarget: CAM.sharedMem,
      effects: { show: SHARED },
    },
    {
      id: 'st-aux',
      title: 'Checkpointer, background writer and I/O workers start',
      caption: 'These start before recovery so they can help with it.',
      explanation:
        'Before any recovery runs, the postmaster starts the checkpointer and the background writer, and with io_method = worker it starts the I/O workers. Since PG 15 the checkpointer and bgwriter also run during crash recovery, so the startup process does not have to write pages itself.',
      notes: ['PG 19 replaces io_workers with io_min_workers and io_max_workers: the pool can grow and shrink with the load.'],
      since: { since: 18, note: 'I/O workers arrived with asynchronous I/O in PG 18.' },
      dba: [{ title: 'Which processes are running', sql: 'SELECT pid, backend_type FROM pg_stat_activity ORDER BY backend_type;', views: ['pg_stat_activity'] }],
      verify: 'io_min_workers / io_max_workers defaults in PG 19',
      highlight: ['postmaster', 'checkpointer', 'bgwriter', 'ioWorkers'],
      packetPath: ['postmaster', 'checkpointer'],
      packetLabel: 'fork()',
      packetColor: '#ffc07a',
      cameraTarget: CAM.processes,
      effects: { show: ['checkpointer', 'bgwriter', 'ioWorkers'] },
    },
    {
      id: 'st-control',
      title: 'The startup process reads pg_control',
      caption: 'global/pg_control says "shut down": the last stop was clean.',
      explanation:
        'The postmaster forks the startup process. It reads global/pg_control, a small file that records the cluster state and where the last checkpoint record is in the WAL. Here the state is "shut down": the last stop wrote a shutdown checkpoint, every change is already in the data files, and there is nothing to replay.',
      notes: [
        'If the state were "in production", the server did not stop cleanly, and the startup process would run crash recovery (see the crash recovery walkthrough).',
        'If standby.signal exists in PGDATA, the startup process keeps running and replays WAL from a primary instead.',
      ],
      dba: [
        { title: 'Read pg_control from SQL', sql: 'SELECT * FROM pg_control_checkpoint();\nSELECT * FROM pg_control_system();', views: ['pg_control_checkpoint'] },
        { title: 'From the shell (server stopped or running)', sql: 'pg_controldata -D /var/lib/postgresql/19/main | grep -E "state|REDO location"' },
      ],
      oracle: {
        oracle: 'Control file read at MOUNT',
        postgres: 'global/pg_control read by the startup process',
        explanation: 'Both say where recovery must start. pg_control is a single 8 KB file, and PostgreSQL has no multiplexed copies of it, so protect it with your backups.',
      },
      highlight: ['startupProc', 'globalDir'],
      packetPath: ['postmaster', 'startupProc', 'globalDir', 'startupProc'],
      packetLabel: 'state: shut down',
      packetColor: '#c9ffe1',
      cameraTarget: CAM.globalDir,
      effects: { show: ['startupProc'] },
    },
    {
      id: 'st-ready',
      title: 'No recovery needed: the startup process exits',
      caption: 'pg_control is set to "in production". The rest of the processes start.',
      explanation:
        'The startup process finds nothing to replay, sets pg_control to "in production" and exits. The postmaster then starts the WAL writer, the autovacuum launcher, the archiver (when archive_mode is on) and the logical replication launcher, and logs "database system is ready to accept connections".',
      notes: ['The log shows: "database system was shut down at 2026-12-21 09:00:02 IST", then "database system is ready to accept connections".'],
      dba: [{ title: 'When the server started', sql: 'SELECT pg_postmaster_start_time();' }],
      highlight: ['postmaster', 'walwriter', 'autovacLauncher', 'archiver', 'logicalLauncher'],
      packetPath: ['postmaster', 'walwriter'],
      packetLabel: 'ready to accept connections',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.serverWide,
      effects: {
        hide: ['startupProc'],
        show: ['walwriter', 'autovacLauncher', 'archiver', 'logicalLauncher'],
        counters: { clusterState: 'in production' },
      },
    },
    {
      id: 'st-connect',
      title: 'An application connects',
      caption: 'Connections are now accepted: the postmaster forks a backend.',
      explanation:
        'The cluster is open. A client connects and gets its own backend, exactly as in the connection walkthrough. Every database in the cluster is available at the same time.',
      highlight: ['psql', 'postmaster', 'backend'],
      packetPath: ['psql', 'postmaster', 'backend'],
      packetLabel: 'new session',
      packetColor: '#e9d8ff',
      cameraTarget: CAM.clientWide,
      effects: { show: BACKEND, counters: { connections: '1 of 100' } },
    },
    {
      id: 'st-stop',
      title: 'pg_ctl stop: fast shutdown is requested',
      caption: 'New connections are refused and running transactions are rolled back.',
      explanation:
        'pg_ctl stop sends the postmaster a signal for the chosen mode. "fast" is the default: new connections are refused, every backend is told to end, and open transactions are rolled back. Rolling back is instant in PostgreSQL: the transaction is simply never marked committed, so nothing has to be undone.',
      notes: [
        'smart waits until all sessions disconnect on their own. It can wait forever on a connection pool.',
        'Clients see "FATAL: terminating connection due to administrator command".',
      ],
      dba: [{ title: 'Stop with a mode', sql: 'pg_ctl -D /var/lib/postgresql/19/main stop -m fast    # smart | fast | immediate' }],
      highlight: ['postmaster', 'backend'],
      packetPath: ['postmaster', 'backend'],
      packetLabel: 'terminate',
      packetColor: '#ff8a8a',
      cameraTarget: CAM.clientWide,
      effects: { hide: BACKEND, counters: { connections: '0 of 100', clusterState: 'shutting down' } },
    },
    {
      id: 'st-shutdown-ckpt',
      title: 'Shutdown checkpoint: every dirty page is written',
      caption: 'The checkpointer writes all dirty buffers and a shutdown checkpoint record.',
      explanation:
        'With every session gone, the checkpointer runs a shutdown checkpoint as fast as it can: it writes every dirty buffer, fsyncs the files, writes a shutdown checkpoint record to WAL and sets pg_control to "shut down". Walsenders first send the last WAL to standbys, and the archiver archives the last finished segments.',
      notes: [
        'A large shared_buffers full of dirty pages makes this step slow. Running CHECKPOINT just before a planned stop shortens it.',
        'The log shows: "checkpoint starting: shutdown immediate", then "database system is shut down".',
      ],
      whyItMatters: 'This is what makes the next start fast: pg_control says "shut down", so no WAL needs to be replayed.',
      condition: '!immediateStop',
      branchLabel: 'Fast shutdown',
      highlight: ['checkpointer', 'sharedBuffers', 'relHeap', 'globalDir'],
      packetPath: ['checkpointer', 'sharedBuffers', 'osCache', 'relHeap', 'globalDir'],
      packetLabel: 'shutdown checkpoint',
      packetShape: 'cube',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.ckptWide,
      effects: { counters: { clusterState: 'shut down' } },
    },
    {
      id: 'st-exit',
      title: 'Everything exits and shared memory is released',
      caption: 'Processes exit, shared memory is freed, postmaster.pid is removed.',
      explanation:
        'The remaining processes exit, the postmaster releases shared memory, removes postmaster.pid and exits last. The data files, WAL and pg_control on disk are consistent. The OS page cache still holds much of the data, so the next start may be quicker to warm up.',
      condition: '!immediateStop',
      branchLabel: 'Fast shutdown',
      dba: [{ title: 'Confirm a clean stop', sql: 'pg_controldata -D /var/lib/postgresql/19/main | grep state\n# Database cluster state:               shut down' }],
      highlight: ['globalDir'],
      packetPath: ['globalDir'],
      packetLabel: 'state: shut down',
      packetColor: '#c9ffe1',
      cameraTarget: CAM.overview,
      effects: { hide: [...SHARED, ...AUX, 'postmaster', 'hbaRules'] },
    },
    {
      id: 'st-immediate',
      title: 'Immediate shutdown: everything stops at once',
      caption: 'No checkpoint. Dirty buffers are lost; pg_control still says "in production".',
      explanation:
        'With -m immediate the postmaster tells every child process to quit at once and exits. No checkpoint is written and dirty buffers in shared memory are simply lost. Nothing committed is lost, because the WAL for every commit is already on disk. But pg_control still says "in production", exactly as after a crash.',
      condition: 'immediateStop',
      branchLabel: 'Immediate',
      highlight: ['globalDir', 'walFiles'],
      packetPath: ['globalDir'],
      packetLabel: 'no checkpoint',
      packetColor: '#ff8a8a',
      cameraTarget: CAM.serverWide,
      effects: { hide: [...SHARED, ...AUX, 'postmaster', 'hbaRules'], alert: ['globalDir'] },
    },
    {
      id: 'st-next-start',
      title: 'The next start has to run crash recovery',
      caption: '"database system was interrupted": WAL since the last checkpoint is replayed.',
      explanation:
        'On the next start, the startup process reads "in production" in pg_control and logs "database system was not properly shut down; automatic recovery in progress". It replays all WAL from the last checkpoint\'s REDO point before connections are allowed. The crash recovery walkthrough shows this step by step.',
      notes: ['How long this takes depends on how much WAL was written since the last checkpoint: checkpoint_timeout and max_wal_size set the upper bound.'],
      condition: 'immediateStop',
      branchLabel: 'Immediate',
      dba: [{ title: 'How far back recovery will start', sql: 'pg_controldata -D /var/lib/postgresql/19/main | grep -E "state|REDO location"\n# Database cluster state:               in production\n# Latest checkpoint\'s REDO location:    0/1A2B0028' }],
      highlight: ['globalDir', 'walFiles'],
      packetPath: ['walFiles', 'globalDir'],
      packetLabel: 'state: in production',
      packetColor: '#ff8a8a',
      cameraTarget: CAM.globalDir,
    },
  ],
}
