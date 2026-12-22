import type { Scenario } from '../../../../types'
import { CAM } from './camera'
import { AUX, BACKEND, SHARED } from './groups'

/** Walkthrough 9: crash, then crash recovery by the startup process. No branches. */
export const recoveryScenario: Scenario = {
  id: 'pg-recovery',
  title: 'Crash recovery: replay WAL from the REDO point',
  summary:
    'The power fails with page 7 still dirty in memory: order 44 was committed but never written to the data file. On restart, the startup process reads pg_control, replays WAL from the last REDO point, and order 44 is back. There is no undo phase: the transaction that never committed just stays invisible.',
  sqlExample: '# the server log after a power failure and restart\nLOG:  database system was interrupted; last known up at 2026-12-21 22:54:10 IST\nLOG:  database system was not properly shut down; automatic recovery in progress\nLOG:  redo starts at 0/1A2B0028\nLOG:  redo done at 0/1A2C2F00\nLOG:  database system is ready to accept connections',
  initialState: {
    buffers: { shared: 'dirty' },
    pages: { relHeap: 'p7-hinted' },
    counters: { clusterState: 'in production', redoLsn: '0/1A2B0028', lsn: '0/1A2C2F00', flushLsn: '0/1A2C2F00' },
  },
  oracle: {
    oracle: 'Instance recovery: roll forward with redo, then roll back with undo (SMON)',
    postgres: 'Crash recovery: roll forward with WAL only',
    explanation:
      'The roll-forward phase is the same idea: replay the log from the last checkpoint. PostgreSQL has no roll-back phase, because uncommitted changes were never "applied" in a way that needs undoing. Their XIDs are not committed in pg_xact, so their tuples are invisible, and VACUUM removes them later.',
    gotchas: ['The database does not open until replay is finished. There is no "open while SMON rolls back in the background" stage.'],
  },
  steps: [
    {
      id: 'cr-crash',
      title: 'Power failure: memory is gone',
      caption: 'Shared memory and every process disappear. Page 7 was dirty and never written.',
      explanation:
        'The machine loses power. Everything in memory is gone: shared_buffers (with page 7 and its committed order 44), the WAL buffers, the pg_xact buffers and every process. What survives is on disk: the data files (page 7 without order 44), the WAL in pg_wal (which includes the INSERT and its commit, because COMMIT flushed it) and pg_control, which still says "in production".',
      notes: [
        'If only one backend crashes (for example killed by the OOM killer), the postmaster stops all other processes itself, because shared memory may be damaged, and then runs the same recovery (restart_after_crash = on).',
        'The OS page cache is gone too: anything written but not fsynced is lost. That is why the checkpoint fsyncs before moving the REDO point.',
      ],
      highlight: ['server', 'globalDir', 'walFiles'],
      packetPath: ['globalDir'],
      packetLabel: 'state: in production',
      packetColor: '#ff8a8a',
      cameraTarget: CAM.overview,
      effects: { hide: [...SHARED, ...BACKEND, ...AUX, 'postmaster', 'hbaRules'], alert: ['server'], buffers: { shared: 'absent' } },
    },
    {
      id: 'cr-start',
      title: 'Restart: postmaster, shared memory, startup process',
      caption: 'Shared memory is created empty; the startup process is forked.',
      explanation:
        'When the server starts again, the postmaster creates fresh, empty shared memory, starts the checkpointer and background writer (they help during recovery since PG 15), and forks the startup process. Connections are refused with "the database system is in recovery mode".',
      highlight: ['postmaster', 'startupProc', ...SHARED],
      packetPath: ['postmaster', 'startupProc'],
      packetLabel: 'fork startup',
      packetColor: '#ffc07a',
      cameraTarget: CAM.serverWide,
      effects: { show: ['postmaster', 'hbaRules', ...SHARED, 'checkpointer', 'bgwriter', 'ioWorkers', 'startupProc'], clearAlert: ['server'] },
    },
    {
      id: 'cr-control',
      title: 'pg_control says "in production": recovery is needed',
      caption: 'The last stop was not clean. Recovery starts at the REDO point 0/1A2B0028.',
      explanation:
        'The startup process reads global/pg_control. The state is still "in production", so the server did not shut down cleanly. pg_control also gives the last checkpoint record; from it, the startup process gets the REDO point, 0/1A2B0028. Every change before that point is already on disk. The state becomes "in crash recovery".',
      dba: [{ title: 'Before starting, from the shell', sql: 'pg_controldata -D $PGDATA | grep -E "state|REDO location"\n# Database cluster state:               in production\n# Latest checkpoint\'s REDO location:    0/1A2B0028' }],
      highlight: ['startupProc', 'globalDir'],
      packetPath: ['startupProc', 'globalDir', 'startupProc'],
      packetLabel: 'REDO 0/1A2B0028',
      packetColor: '#c9ffe1',
      cameraTarget: CAM.globalDir,
      effects: { counters: { clusterState: 'in crash recovery' } },
    },
    {
      id: 'cr-oldpage',
      title: 'Page 7 on disk is old',
      caption: 'Its pd_lsn is 0/1A2B3C48: it has no tuple 6, so order 44 is missing.',
      explanation:
        'Look at page 7 as it is in the data file: five line pointers, no order 44, and pd_lsn = 0/1A2B3C48. That LSN says which WAL record last changed this copy of the page. Any WAL record for page 7 with a higher LSN has not been applied to it yet.',
      highlight: ['relHeap'],
      packetPath: ['relHeap'],
      packetLabel: 'pd_lsn 0/1A2B3C48',
      packetShape: 'cube',
      packetColor: '#ffc07a',
      cameraTarget: CAM.heapDisk,
      effects: { zoom: { fileId: 'relHeap', pageId: 'relHeap', lp: 1 } },
    },
    {
      id: 'cr-replay',
      title: 'Replay: the INSERT record is applied again',
      caption: 'Record LSN 0/1A2C0E58 > page LSN 0/1A2B3C48, so it is applied: tuple 6 is back.',
      explanation:
        'The startup process reads WAL from pg_wal, starting at the REDO point, record by record. For each record that touches a page, it reads the page into shared_buffers and compares LSNs: if the page\'s pd_lsn is already at or past the record, the change is on disk and is skipped; otherwise the change is redone and pd_lsn is set to the record\'s LSN. The INSERT record for page 7 is newer, so tuple 6 (order 44) is written into the page again.',
      notes: [
        'If the record carries a full-page image, the image simply replaces the page. That is what repairs torn pages.',
        'Records are replayed exactly as before, with the same xmin 760. No SQL is re-run.',
        'recovery_prefetch (PG 15+) reads ahead the pages that upcoming records will need.',
      ],
      highlight: ['walFiles', 'startupProc', 'sharedBuffers'],
      packetPath: ['walFiles', 'startupProc', 'sharedBuffers'],
      packetLabel: 'redo INSERT off 6',
      packetShape: 'cube',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walPath,
      targetBlock: true,
      effects: { buffers: { shared: 'dirty' }, zoom: { fileId: 'relHeap', pageId: 'p7-commit', lp: 6 } },
    },
    {
      id: 'cr-commits',
      title: 'Commit records rebuild pg_xact',
      caption: '760 has a commit record → committed. 761 has none → it will never be committed.',
      explanation:
        'The commit record of transaction 760 is replayed too, so pg_xact marks 760 committed and order 44 is visible after recovery. Transaction 761 was in the middle of an UPDATE at the crash. Its WAL records are replayed (the new tuple version appears in the page), but there is no commit record. After recovery 761 counts as aborted: its new version is invisible, and the old version is still the current one.',
      whyItMatters: 'No undo is needed and none is done. Recovery time depends only on the amount of WAL to replay, not on how big the open transactions were.',
      highlight: ['startupProc', 'xactBuffers'],
      packetPath: ['startupProc', 'xactBuffers'],
      packetLabel: '760 committed · 761 never',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.xact,
      effects: { zoom: null },
    },
    {
      id: 'cr-end',
      title: 'End of WAL: redo done',
      caption: 'The next record is missing or invalid: that is where the WAL ends.',
      explanation:
        'The startup process keeps going until it reads a record that is missing or fails its checksum. That marks the end of the WAL that reached disk. It logs "redo done at 0/1A2C2F00" with the time and amount replayed.',
      notes: ['The log line also shows system and elapsed time, which tells you how long recovery took.', 'PG 19 adds the pg_stat_recovery view for recovery progress and statistics.'],
      verify: 'pg_stat_recovery (PG 19) column names, to add a DBA query here',
      highlight: ['startupProc', 'walFiles'],
      packetPath: ['startupProc', 'walFiles'],
      packetLabel: 'redo done at 0/1A2C2F00',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walDisk,
    },
    {
      id: 'cr-ckpt',
      title: 'End-of-recovery checkpoint, then open for business',
      caption: 'A checkpoint writes the replayed pages; pg_control returns to "in production".',
      explanation:
        'A checkpoint is written at the end of recovery ("checkpoint starting: end-of-recovery immediate wait"), so the replayed pages reach disk and the REDO point moves to the end of the WAL. The startup process exits, the remaining processes start, pg_control says "in production", and the log says "database system is ready to accept connections".',
      notes: ['Crash recovery time is bounded by how much WAL can pile up between checkpoints: checkpoint_timeout and max_wal_size.'],
      highlight: ['checkpointer', 'globalDir', 'sharedBuffers'],
      packetPath: ['checkpointer', 'sharedBuffers', 'osCache', 'relHeap', 'globalDir'],
      packetLabel: 'end-of-recovery checkpoint',
      packetShape: 'cube',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.ckptWide,
      effects: {
        hide: ['startupProc'],
        show: ['walwriter', 'autovacLauncher', 'archiver', 'logicalLauncher'],
        buffers: { shared: 'written' },
        counters: { clusterState: 'in production', redoLsn: '0/1A2C2F00' },
        zoom: null,
      },
    },
  ],
}
