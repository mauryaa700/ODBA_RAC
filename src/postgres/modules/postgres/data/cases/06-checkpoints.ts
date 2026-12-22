import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseCheckpoints: CaseDef = {
  id: 'import-latency',
  title: 'Write spikes during the import',
  difficulty: 2,
  ticket: { from: 'Data team, 02:30', text: 'During the nightly import, commit latency jumps to about 2 seconds every 20 seconds or so. The data disks show 100% busy during the spikes.' },
  summary: 'A write-heavy job makes the whole server stutter at regular intervals.',
  oracle: {
    oracle: '"checkpoint not complete" waits, undersized redo logs',
    postgres: 'Checkpoints requested by WAL volume, max_wal_size too small',
    explanation: 'Oracle DBAs size redo logs so log switches are not too frequent. In PostgreSQL the knob is max_wal_size: when that much WAL piles up, a checkpoint is forced. Each checkpoint also makes the next change to every page write a full-page image, so too-frequent checkpoints create even more WAL.',
  },
  console: {
    settings: { ...baseSettings, max_wal_size: '256MB', checkpoint_timeout: '5min' },
    settingEvidence: { max_wal_size: 'small' },
    handlers: [
      {
        id: 'log',
        match: { relations: ['pg_current_logfile'] },
        result: {
          notice:
            'LOG:  checkpoint starting: wal\nLOG:  checkpoints are occurring too frequently (19 seconds apart)\nHINT:  Consider increasing the configuration parameter "max_wal_size".\nLOG:  checkpoint complete: wrote 41210 buffers (3.9%); 0 WAL file(s) added, 0 removed, 8 recycled; write=16.811 s, sync=1.902 s, total=18.930 s\nLOG:  checkpoint starting: wal\nLOG:  checkpoints are occurring too frequently (18 seconds apart)',
        },
        evidence: 'warning',
      },
      { id: 'checkpointer', match: { relations: ['pg_stat_checkpointer'] }, result: T(['num_timed', 'num_requested', 'write_time', 'sync_time', 'buffers_written'], [[12, 1_840, 30_122_884, 3_501_220, 74_210_388]]), evidence: 'requested' },
      {
        id: 'wal',
        match: { relations: ['pg_stat_wal'] },
        result: T(['wal_records', 'wal_fpi', 'wal_bytes'], [[412_880_102, 61_204_330, '531 GB']]),
        evidence: 'fpi',
      },
      { id: 'statements', match: { relations: ['pg_stat_statements'] }, result: T(['query', 'calls', 'mean_ms', 'rows'], [['INSERT INTO events SELECT * FROM staging_events WHERE batch = $1', 410, 41_200, 410_000_000], ['SELECT * FROM products WHERE id = $1', 1_210_008, 0, 1_210_008]]) },
    ],
    library: [{ label: 'WAL volume (pg_stat_wal)', sql: 'SELECT wal_records, wal_fpi, pg_size_pretty(wal_bytes) AS wal_bytes FROM pg_stat_wal;' }],
  },
  evidence: [
    { id: 'warning', label: 'The log says checkpoints occur every 18 to 19 seconds', points: 15 },
    { id: 'requested', label: '1,840 checkpoints were requested by WAL volume, only 12 by time', points: 10 },
    { id: 'small', label: 'max_wal_size is 256MB', points: 10 },
    { id: 'fpi', label: 'pg_stat_wal shows 61 million full-page images', points: 5 },
  ],
  hints: ['Read the server log around the import.', 'Compare num_timed and num_requested, then look at max_wal_size.'],
  diagnosis: [
    { id: 'small', label: 'max_wal_size is too small for the import, so checkpoints are forced every few seconds', correct: true, why: 'Each forced checkpoint flushes dirty pages in a burst (the I/O spike), and every page touched after it writes a full-page image, which makes WAL grow faster and the next checkpoint come sooner.' },
    { id: 'autovacuum', label: 'Autovacuum competes with the import', correct: false, why: 'The log shows checkpoints, not vacuums, at exactly the rhythm of the spikes.' },
    { id: 'buffers', label: 'shared_buffers is too small', correct: false, why: 'The spikes line up with checkpoints, which are triggered by WAL volume, not by the cache size.' },
    { id: 'sync', label: 'A synchronous standby slows down commits', correct: false, why: 'Replication would add steady latency to every commit, not a spike every 20 seconds.' },
  ],
  fixes: [
    { id: 'raise', label: 'Raise max_wal_size to 16GB (reload, no restart)', sql: "ALTER SYSTEM SET max_wal_size = '16GB';\nSELECT pg_reload_conf();", verdict: 'best', points: 30, why: 'Checkpoints go back to every checkpoint_timeout, writes spread over checkpoint_completion_target, and far fewer full-page images are written. Keep enough disk for pg_wal and accept a longer crash recovery.' },
    { id: 'compress', label: "Set wal_compression = 'lz4'", sql: "ALTER SYSTEM SET wal_compression = 'lz4';\nSELECT pg_reload_conf();", verdict: 'ok', points: 15, why: 'Smaller full-page images mean checkpoints come a bit less often. It helps, but does not fix the undersized max_wal_size.' },
    { id: 'fpw', label: 'Turn off full_page_writes for the import', sql: 'ALTER SYSTEM SET full_page_writes = off;', verdict: 'harmful', points: 0, why: 'A crash during the import could leave torn pages that recovery cannot repair: silent corruption.' },
    { id: 'fsync', label: 'Turn off fsync for the import', sql: 'ALTER SYSTEM SET fsync = off;', verdict: 'harmful', points: 0, why: 'Any crash or power cut can corrupt the whole cluster. Never on a database you want to keep.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'The log names the problem.', sql: 'SELECT pg_read_file(pg_current_logfile());', evidence: 'warning' },
    { caption: 'Almost all checkpoints were requested, not timed.', sql: 'SELECT num_timed, num_requested FROM pg_stat_checkpointer;', evidence: 'requested' },
    { caption: 'The limit that triggers them.', sql: 'SHOW max_wal_size;', evidence: 'small' },
    { caption: 'Raise max_wal_size and reload.' },
  ],
  lesson: 'num_requested much higher than num_timed means max_wal_size is too small for the workload. It is a reload, not a restart.',
}
