import type { OracleBridge } from '../../../../types'
import type { LabInfo } from '../../../types'
import type { CheckpointReason, Compression, WalFlag, WalLog } from '../../../../sim/wal'
import { MB, lsnText, walFileName } from '../../../../sim/wal'

/**
 * WAL Lab: every word the lab shows. The model lives in src/sim/wal.ts.
 * Facts: PG 19 docs 19.5 "Write Ahead Log" and 28 "Reliability and the Write-Ahead Log":
 * max_wal_size 1GB, min_wal_size 80MB, checkpoint_timeout 5min, checkpoint_completion_target 0.9,
 * checkpoint_warning 30s, full_page_writes on, wal_compression off (pglz, lz4, zstd),
 * max_slot_wal_keep_size -1, 16 MB segments; LSNs print zero-padded (%X/%08X) since PG 19.
 * The compression ratios and replay speed are lab estimates.
 */
export const walInfo: LabInfo = {
  id: 'wal',
  title: 'WAL Lab',
  summary: 'Watch LSNs move, see full-page images make WAL spike after each checkpoint, tune max_wal_size, let a forgotten replication slot fill the disk, and time crash recovery.',
  since: { since: 13, note: 'max_slot_wal_keep_size and wal_status arrived in PG 13; LSNs are shown in the zero-padded PG 19 format.' },
}

export const walIntro =
  'Before PostgreSQL changes a page on disk, it writes a description of the change to the write-ahead log (WAL), in pg_wal. Every byte of WAL has an address, the LSN. A checkpoint writes all dirty pages to the data files and records a REDO point: after a crash, recovery replays WAL from there. Right after each checkpoint, the first change to every page writes the whole 8 KB page into WAL (a full-page image), so a half-written page can always be repaired. Run the workload and watch what that costs.'

export const walOracle: OracleBridge = {
  oracle: 'Online redo log groups, archived logs, checkpoints, Data Guard',
  postgres: 'One WAL stream in 16 MB segments, LSNs, checkpoints, replication slots',
  explanation:
    "Oracle writes redo into a fixed set of online log groups and switches between them; a checkpoint must finish before a group can be reused. PostgreSQL writes one stream of 16 MB segment files and keeps as many as it needs: max_wal_size is a soft target, not a hard limit. Oracle has no full-page images: it relies on block checks and RMAN to repair torn blocks.",
  gotchas: [
    "max_wal_size is not a disk quota. A replication slot, a failing archive_command or wal_keep_size can make pg_wal grow far past it, until the disk is full and the server stops.",
    'An LSN is a byte position, not a counter of changes like the SCN. Subtract two LSNs to get bytes: pg_wal_lsn_diff(a, b).',
    'PG 19 prints LSNs zero-padded, for example 2/1A002B40. Scripts that parse the old format still work, but string comparisons may not.',
  ],
}

export const walWorkloads = [
  { value: 'light', label: 'Light: 6,000 page changes a minute on 400 MB of hot data' },
  { value: 'busy', label: 'Busy: 60,000 page changes a minute on 4 GB of hot data' },
] as const

const size = (b: number) => (b >= 1024 * MB ? `${(b / 1024 / MB).toFixed(b % (1024 * MB) === 0 ? 0 : 1)}GB` : `${Math.round(b / MB)}MB`)
export const walSize = size

export const walControls = {
  settingsTitle: 'Workload and settings',
  workload: 'Workload',
  maxWalSize: 'max_wal_size',
  maxWalSizeValues: [256 * MB, 1024 * MB, 4096 * MB, 16384 * MB],
  maxWalSizeSql: (v: number) => `ALTER SYSTEM SET max_wal_size = '${size(v)}';\nSELECT pg_reload_conf();   -- context: sighup`,
  maxWalSizeHelp: (dist: string) => `A checkpoint is requested when about max_wal_size / (1 + checkpoint_completion_target) of WAL (${dist} now) has been written since the last REDO point. Bigger means fewer checkpoints and fewer full-page images, but longer crash recovery and more disk.`,
  timeout: 'checkpoint_timeout',
  timeoutValues: [300, 900, 1800],
  timeoutSql: (s: number) => `ALTER SYSTEM SET checkpoint_timeout = '${s / 60}min';\nSELECT pg_reload_conf();`,
  timeoutHelp: 'The longest time between checkpoints. Default 5 minutes; busy systems often use 15 to 30.',
  compression: 'wal_compression',
  compressionValues: ['off', 'pglz', 'lz4', 'zstd'] as Compression[],
  compressionSql: (v: string) => `ALTER SYSTEM SET wal_compression = '${v}';\nSELECT pg_reload_conf();`,
  compressionHelp: 'Compresses full-page images only (off by default). lz4 and zstd need a server built with them. It costs some CPU to save a lot of WAL. The ratios here are lab estimates.',
  slotKeep: 'max_slot_wal_keep_size',
  slotKeepValues: [-1, 2048 * MB, 8192 * MB],
  slotKeepSql: (v: number) => `ALTER SYSTEM SET max_slot_wal_keep_size = '${v < 0 ? '-1' : size(v)}';\nSELECT pg_reload_conf();`,
  slotKeepHelp: 'Default -1: a slot may keep any amount of WAL. A limit protects the primary\'s disk; a slot that falls further behind is invalidated and its standby must be rebuilt.',
  unlimited: '-1 (unlimited)',
  workloadHelp: 'More pages changed means more full-page images after each checkpoint.',
}

export interface WalAction {
  id: 'min1' | 'min10' | 'checkpoint' | 'crash' | 'slotActive' | 'slotInactive' | 'slotDrop' | 'reset'
  label: string
  sql?: string
  explain: string
}

export const walActions: WalAction[] = [
  { id: 'min1', label: 'Run 1 minute', explain: 'One minute of workload, in 10-second steps.' },
  { id: 'min10', label: 'Run 10 minutes', explain: 'Ten minutes of workload. Watch the stacked bars: the orange part is full-page images.' },
  { id: 'checkpoint', label: 'CHECKPOINT', sql: 'CHECKPOINT;', explain: 'Forces an immediate checkpoint: all dirty buffers are written and a new REDO point is set. The next change to every page will write a full-page image again.' },
  { id: 'crash', label: 'Crash and restart', sql: 'pg_ctl stop -m immediate\npg_ctl start', explain: 'Stops without a checkpoint, like a power cut. On start, recovery replays all WAL from the last REDO point. The more WAL since the last checkpoint, the longer the database stays down.' },
  { id: 'slotActive', label: 'Add a streaming standby', sql: "SELECT pg_create_physical_replication_slot('standby1');\n-- primary_slot_name = 'standby1' on the standby", explain: 'The slot remembers how far the standby has received (restart_lsn). While the standby keeps up, the slot holds back almost nothing.' },
  { id: 'slotInactive', label: 'Stop the standby', sql: '-- on the standby host\npg_ctl stop', explain: 'The slot stays behind at its restart_lsn. pg_wal must keep every segment from there on, so it grows with every minute of workload.' },
  { id: 'slotDrop', label: 'Drop the slot', sql: "SELECT pg_drop_replication_slot('standby1');", explain: 'pg_wal can be trimmed at the next checkpoint. The standby, if it comes back, needs a new base backup.' },
  { id: 'reset', label: 'Reset the lab', explain: 'Back to default settings, no slot, an empty minute.' },
]

export const walLabels = {
  lsn: 'pg_current_wal_lsn()',
  redo: 'REDO point',
  sinceRedo: 'WAL since REDO',
  pgWal: 'pg_wal size',
  file: (lsn: number) => walFileName(lsn),
  minute: (m: number) => `minute ${m}`,
  chartTitle: 'WAL written per minute',
  records: 'WAL records',
  fpi: 'Full-page images',
  chartEmpty: 'Run the workload to see how much WAL each minute writes.',
  diskTitle: 'pg_wal on its 24 GB volume',
  diskAria: (used: string, max: string) => `pg_wal uses ${used}; max_wal_size is ${max}`,
  maxMark: 'max_wal_size',
  slotTitle: (name: string, status: string) => `Slot ${name}: wal_status = ${status}`,
  down: 'PANIC: the server stopped because pg_wal is full. Free space (here: drop the slot), then restart.',
  logTitle: 'Server log (log_checkpoints is on by default)',
  logEmpty: 'Nothing logged yet.',
  time: (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`,
  tableView: 'Show as a table',
  dbaSees: 'What a DBA would see',
}

const kb = (b: number) => Math.round(b / 1024).toLocaleString('en-US')
const reasonText: Record<CheckpointReason, string> = { time: 'time', wal: 'wal', immediate: 'immediate force wait' }

/** Server log lines, close to the real log_checkpoints and recovery output. */
export function walLogLine(e: WalLog): string {
  switch (e.kind) {
    case 'ckptStart':
      return `LOG:  checkpoint starting: ${reasonText[e.reason]}`
    case 'ckptDone':
      return (
        `LOG:  checkpoint complete: wrote ${e.buffers.toLocaleString('en-US')} buffers; ${e.added} WAL file(s) added, ${e.removed} removed, ${e.recycled} recycled; ` +
        `distance=${kb(e.distance)} kB; lsn=${lsnText(e.lsn)}, redo lsn=${lsnText(e.redo)}`
      )
    case 'tooFrequent':
      return `LOG:  checkpoints are occurring too frequently (${e.seconds} seconds apart)\nHINT:  Consider increasing the configuration parameter "max_wal_size".`
    case 'slotLost':
      return (
        `LOG:  invalidating obsolete replication slot "${e.slot}"\n` +
        `DETAIL:  The slot's restart_lsn ${lsnText(e.restartLsn)} exceeds the limit by ${e.over.toLocaleString('en-US')} bytes.\n` +
        `HINT:  You might need to increase "max_slot_wal_keep_size".`
      )
    case 'diskFull':
      return `PANIC:  could not write to file "pg_wal/xlogtemp.4127": No space left on device\nLOG:  WAL writer process (PID 4127) was terminated by signal 6: Aborted\nLOG:  terminating any other active server processes`
    case 'crash':
      return 'LOG:  received immediate shutdown request\nLOG:  database system is shut down\nLOG:  database system was interrupted; last known up at …\nLOG:  database system was not properly shut down; automatic recovery in progress'
    case 'recovery':
      return `LOG:  redo starts at ${lsnText(e.redo)}\nLOG:  redo done at ${lsnText(e.end)} ... elapsed: ${e.seconds}.00 s   -- ${kb(e.end - e.redo)} kB replayed\nLOG:  database system is ready to accept connections`
    case 'slot':
      return e.mode === 'active' ? `LOG:  standby "standby1" is now streaming from slot "${e.slot}"` : e.mode === 'inactive' ? `LOG:  standby "standby1" disconnected; slot "${e.slot}" is now inactive` : `replication slot "${e.slot}" dropped`
  }
}

export const walMonitors = {
  position: {
    title: 'Where WAL is now',
    sql: 'SELECT pg_current_wal_lsn(), pg_walfile_name(pg_current_wal_lsn()),\n       redo_lsn, pg_wal_lsn_diff(pg_current_wal_lsn(), redo_lsn) AS bytes_since_redo\n  FROM pg_control_checkpoint();',
    columns: ['pg_current_wal_lsn', 'pg_walfile_name', 'redo_lsn', 'bytes_since_redo'],
  },
  stat: {
    title: 'pg_stat_wal and pg_stat_checkpointer',
    sql: 'SELECT w.wal_records, w.wal_fpi, pg_size_pretty(w.wal_bytes) AS wal_bytes,\n       c.num_timed, c.num_requested, c.buffers_written\n  FROM pg_stat_wal w, pg_stat_checkpointer c;',
    columns: ['wal_records', 'wal_fpi', 'wal_bytes', 'num_timed', 'num_requested', 'buffers_written'],
  },
  slots: {
    title: 'Replication slots',
    sql: 'SELECT slot_name, active, restart_lsn, wal_status, pg_size_pretty(safe_wal_size) AS safe_wal_size,\n       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained\n  FROM pg_replication_slots;',
    columns: ['slot_name', 'active', 'restart_lsn', 'wal_status', 'safe_wal_size', 'retained'],
  },
  dir: {
    title: 'pg_wal on disk',
    sql: 'SELECT count(*) AS files, pg_size_pretty(sum(size)) AS total FROM pg_ls_waldir();',
    columns: ['files', 'total'],
  },
}

export interface WalChallenge {
  id: string
  flag: WalFlag
  prompt: string
  hint: string
  explanation: string
}

export const walChallenges: WalChallenge[] = [
  {
    id: 'fpi',
    flag: 'fpiSpike',
    prompt: 'See full-page images make WAL spike after a checkpoint.',
    hint: 'Run 10 minutes and compare the orange part of the bars right after each checkpoint.',
    explanation: 'After a checkpoint, the first change to each page writes all 8 KB of it. Later changes to the same page write only small records. That is why WAL volume follows a saw-tooth, and why checkpoints that come too often make WAL much bigger.',
  },
  {
    id: 'compress',
    flag: 'compressed',
    prompt: 'Make the full-page images smaller without turning off full_page_writes.',
    hint: 'Set wal_compression to lz4 or zstd and run a minute.',
    explanation: 'wal_compression compresses only full-page images, which are most of the WAL on many systems. Turning full_page_writes off would save more, but a torn page after a power cut could then corrupt data for good.',
  },
  {
    id: 'often',
    flag: 'tooFrequent',
    prompt: 'Get the "checkpoints are occurring too frequently" message.',
    hint: 'Choose the busy workload and max_wal_size = 256MB, then run a minute.',
    explanation: 'Checkpoints triggered by WAL volume less than checkpoint_warning (30 s) apart are logged with a hint to raise max_wal_size. In pg_stat_checkpointer, num_requested climbs instead of num_timed.',
  },
  {
    id: 'tune',
    flag: 'timedWhileBusy',
    prompt: 'Keep the busy workload, but make its checkpoints happen by time, not by WAL volume.',
    hint: 'Raise max_wal_size until a checkpoint starts with "checkpoint starting: time".',
    explanation: 'With enough max_wal_size, checkpoints come every checkpoint_timeout and each page writes one full-page image per cycle instead of several. The price is more disk in pg_wal and more WAL to replay after a crash.',
  },
  {
    id: 'slot',
    flag: 'slotExtended',
    prompt: 'Let a replication slot grow pg_wal past max_wal_size.',
    hint: 'Add a standby, stop it, and run the workload.',
    explanation: 'wal_status = extended: the slot keeps WAL beyond max_wal_size. Nothing in the log warns you until the disk is full. Monitor pg_replication_slots for inactive slots and for retained WAL.',
  },
  {
    id: 'full',
    flag: 'diskFull',
    prompt: 'Let pg_wal fill its volume.',
    hint: 'Keep the stopped standby\'s slot and the busy workload running.',
    explanation: 'When the WAL writer cannot write, the server PANICs and stops: no writes and no reads. The fix is to free space (drop the slot, or move files only if you are sure they are not needed) and restart. Never delete files from pg_wal by hand.',
  },
  {
    id: 'limit',
    flag: 'slotLost',
    prompt: 'Protect the primary from a dead standby.',
    hint: 'Set max_slot_wal_keep_size, then stop the standby and run the workload.',
    explanation: 'Once the slot is further behind than the limit, it is invalidated (wal_status = lost) and its WAL can be removed. The standby will need a new base backup, but the primary stays up.',
  },
  {
    id: 'recover',
    flag: 'recovered',
    prompt: 'Crash the server and see how long recovery takes.',
    hint: 'Try it right after a checkpoint, then again just before the next one.',
    explanation: 'Recovery replays everything from the REDO point. The bigger max_wal_size and checkpoint_timeout are, the more WAL there may be to replay. There is no undo phase: changes of transactions that never committed stay in the heap, marked aborted.',
  },
]
