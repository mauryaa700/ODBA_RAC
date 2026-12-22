import type { Scenario } from '../../../../types'
import { CAM } from './camera'

/** Walkthrough 8: a timed checkpoint, from the REDO point to WAL recycling. No branches. */
export const checkpointScenario: Scenario = {
  id: 'pg-checkpoint',
  title: 'CHECKPOINT: writing dirty pages and moving the REDO point',
  summary:
    'Watch a checkpoint from start to finish: it picks a REDO point, writes every dirty buffer to the data files, forces them to disk, records the checkpoint in WAL and pg_control, and then removes or recycles WAL that crash recovery no longer needs.',
  sqlExample: '-- happens on its own every checkpoint_timeout, or by hand:\nCHECKPOINT;',
  initialState: {
    buffers: { shared: 'dirty', oscache: 'present' },
    counters: { lsn: '0/1A2C2A38', redoLsn: '0/19000060' },
  },
  oracle: {
    oracle: 'Checkpoint: CKPT signals DBWn; incremental checkpoints and the checkpoint queue',
    postgres: 'Checkpointer writes every dirty buffer, spread over time',
    explanation:
      'PostgreSQL has no incremental checkpoint and no checkpoint queue. Each checkpoint writes all pages that were dirty when it began, but spreads the writes over most of the interval (checkpoint_completion_target) to avoid an I/O spike. The REDO point plays the role of Oracle\'s checkpoint SCN / RBA.',
    gotchas: ['"checkpoints are occurring too frequently" in the log means max_wal_size is too small for the write load.'],
  },
  steps: [
    {
      id: 'ck-trigger',
      title: 'A checkpoint starts',
      caption: 'checkpoint_timeout (5 min) has passed since the last one.',
      explanation:
        'The checkpointer starts a checkpoint when checkpoint_timeout has passed (5 minutes by default) or when the WAL written since the last checkpoint approaches max_wal_size (1 GB by default). CHECKPOINT, a clean shutdown, pg_basebackup and CREATE DATABASE also request one. Ideally almost every checkpoint is a timed one.',
      notes: ['With log_checkpoints = on (the default since PG 15) the log shows "checkpoint starting: time".'],
      dba: [
        { title: 'Timed vs requested checkpoints', sql: 'SELECT num_timed, num_requested, write_time, sync_time, buffers_written\n  FROM pg_stat_checkpointer;', views: ['pg_stat_checkpointer'], since: { since: 17 } },
        { title: 'Settings', sql: 'SHOW checkpoint_timeout;\nSHOW max_wal_size;\nSHOW checkpoint_completion_target;', settings: ['checkpoint_timeout', 'max_wal_size', 'checkpoint_completion_target'] },
      ],
      highlight: ['checkpointer'],
      packetPath: ['checkpointer'],
      packetLabel: 'checkpoint starting: time',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.checkpointer,
    },
    {
      id: 'ck-redo',
      title: 'Choose the REDO point',
      caption: 'The current WAL position, 0/1A2C2A38, becomes the new REDO point.',
      explanation:
        'The checkpointer notes the current WAL insert position. That is the REDO point: if the server crashes after this checkpoint completes, recovery starts reading WAL here. Every change before it will be on disk by the end of the checkpoint; changes after it are protected by WAL.',
      notes: [
        'Since PG 17 an online checkpoint also writes a small REDO record at this position.',
        'From now on, the first change to each page writes a full-page image into WAL again.',
      ],
      verify: 'PG 17+ XLOG_CHECKPOINT_REDO record written at the start of every online checkpoint',
      highlight: ['checkpointer', 'walBuffers'],
      packetPath: ['checkpointer', 'walBuffers'],
      packetLabel: 'REDO = 0/1A2C2A38',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.walBuf,
    },
    {
      id: 'ck-scan',
      title: 'Find every dirty buffer',
      caption: 'The checkpointer marks the dirty buffers and sorts them by file and block.',
      explanation:
        'The checkpointer scans the buffer headers and marks every buffer that is dirty right now as "checkpoint needed". It sorts them by file and block number, so the writes become as sequential as possible. Pages dirtied after this moment belong to the next checkpoint.',
      highlight: ['checkpointer', 'sharedBuffers'],
      packetPath: ['checkpointer', 'sharedBuffers'],
      packetLabel: '1,832 dirty buffers',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.buffers,
    },
    {
      id: 'ck-write',
      title: 'Write them, spread over the interval',
      caption: 'Pages go to the OS page cache, paced to finish at 90% of the interval.',
      explanation:
        'The checkpointer writes the marked buffers with plain write() calls into the OS page cache, pacing itself so it finishes after about checkpoint_completion_target (0.9) of the interval. Before writing each page, the WAL up to that page\'s pd_lsn must be flushed: that is the write-ahead rule. Each buffer becomes clean but stays in shared_buffers.',
      notes: [
        'Page 7 is written too: the dirty copy is now clean, and the OS cache has the new version.',
        'Spreading the writes avoids an I/O storm, at the cost of more WAL being needed for recovery.',
      ],
      whyItMatters: 'If checkpoints happen too often, the same hot pages are written again and again, and every checkpoint restarts full-page images. Both multiply I/O.',
      highlight: ['checkpointer', 'sharedBuffers', 'osCache'],
      packetPath: ['sharedBuffers', 'osCache'],
      packetLabel: 'write() page 7',
      packetShape: 'cube',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.osCache,
      targetBlock: true,
      effects: { buffers: { shared: 'written', oscache: 'present' } },
    },
    {
      id: 'ck-fsync',
      title: 'fsync: force the files to disk',
      caption: 'Every changed data file is fsynced, so the kernel writes it to the disk now.',
      explanation:
        'Data in the OS page cache is not durable yet. The checkpointer now fsyncs every file it wrote to (it collects the list of files from all processes that wrote pages). When fsync returns, the pages are on disk.',
      notes: ['A failed fsync is treated as a crash (PANIC), because the kernel may have dropped the dirty data. Recovery then replays it from WAL.', 'The log reports sync time separately: "sync=0.214 s, longest=0.051 s".'],
      highlight: ['checkpointer', 'osCache', 'relHeap'],
      packetPath: ['osCache', 'relHeap'],
      packetLabel: 'fsync base/16384/16385',
      packetShape: 'cube',
      packetColor: '#c4b5fd',
      cameraTarget: CAM.heapDisk,
    },
    {
      id: 'ck-record',
      title: 'Write the checkpoint record',
      caption: 'A CHECKPOINT_ONLINE record with REDO 0/1A2C2A38 is written and flushed.',
      explanation:
        'With every page safely on disk, the checkpointer writes the checkpoint record into WAL and flushes it. The record holds the REDO point and other state that recovery needs, such as the next XID and the oldest XID still in use.',
      highlight: ['checkpointer', 'walBuffers', 'walFiles'],
      packetPath: ['checkpointer', 'walBuffers', 'walFiles'],
      packetLabel: 'CHECKPOINT_ONLINE',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walPath,
      effects: { counters: { lsn: '0/1D8F1A20' } },
    },
    {
      id: 'ck-control',
      title: 'Update pg_control',
      caption: 'global/pg_control now points to the new checkpoint and its REDO point.',
      explanation:
        'Finally the checkpointer updates global/pg_control with the location of the new checkpoint record. From now on, a crash recovery would start at 0/1A2C2A38 instead of the old REDO point. That is what makes recovery time bounded.',
      dba: [{ title: 'The latest checkpoint', sql: 'SELECT checkpoint_lsn, redo_lsn, checkpoint_time FROM pg_control_checkpoint();' }],
      highlight: ['checkpointer', 'globalDir'],
      packetPath: ['checkpointer', 'globalDir'],
      packetLabel: 'REDO 0/1A2C2A38',
      packetColor: '#c9ffe1',
      cameraTarget: CAM.globalDir,
      effects: { counters: { redoLsn: '0/1A2C2A38' } },
    },
    {
      id: 'ck-recycle',
      title: 'Remove or recycle old WAL segments',
      caption: 'Segments before the REDO point are renamed for reuse or deleted, unless still needed.',
      explanation:
        'WAL older than the new REDO point is no longer needed for crash recovery. The checkpointer renames those segment files for future use (recycling) or deletes them, keeping pg_wal near max_wal_size. Segments are kept if a replication slot still needs them, if wal_keep_size asks for them, or if archive_mode is on and they are not archived yet.',
      notes: [
        'The log ends with: "checkpoint complete: wrote 1832 buffers (11.2%); 0 WAL file(s) added, 0 removed, 3 recycled; write=26.912 s, sync=0.214 s, total=27.301 s ...".',
        'A pg_wal directory that keeps growing usually means an inactive replication slot or a failing archive_command.',
      ],
      whyItMatters: 'A full pg_wal disk stops the whole cluster (PANIC: could not write to file). Watch slots and archiving.',
      dba: [
        { title: 'Slots holding back WAL', sql: 'SELECT slot_name, active, wal_status,\n       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained\n  FROM pg_replication_slots;', views: ['pg_replication_slots'] },
        { title: 'Archiver health', sql: 'SELECT archived_count, failed_count, last_failed_wal, last_failed_time FROM pg_stat_archiver;', views: ['pg_stat_archiver'] },
      ],
      highlight: ['checkpointer', 'walFiles'],
      packetPath: ['checkpointer', 'walFiles'],
      packetLabel: '3 segments recycled',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walDisk,
    },
  ],
}
