import type { OracleBridge } from '../../../../types'
import type { LabInfo } from '../../../types'
import type { BloatFlag, LogEntry } from '../../../../sim/bloat'

/** Bloat & Vacuum Lab: every word the lab shows. The model lives in src/sim/bloat.ts. */
export const bloatInfo: LabInfo = {
  id: 'bloat',
  title: 'Bloat & Vacuum Lab',
  summary: 'Run an update-heavy workload on a 100,000-row table, tune autovacuum, hold back the xmin horizon with a forgotten transaction, and shrink the file with REPACK.',
  since: { since: 18, note: 'Uses autovacuum_vacuum_max_threshold (PG 18) and REPACK (PG 19).' },
}

export const bloatIntro =
  'orders has 100,000 rows in 1,250 pages of 8 KB. A workload updates 5,000 rows every minute, and every update leaves a dead row version behind. Autovacuum checks the table once a minute and turns dead rows into reusable space. Change the settings and watch whether the file keeps growing.'

export const bloatOracle: OracleBridge = {
  oracle: 'Undo segments expire on their own; ALTER TABLE ... SHRINK SPACE / MOVE',
  postgres: 'Dead row versions stay in the table until VACUUM; REPACK or VACUUM FULL to shrink',
  explanation:
    'Oracle keeps old row images in undo, which is reused automatically, so tables do not fill with old versions. PostgreSQL keeps them in the table itself. VACUUM makes their space reusable; if it runs too late or is held back, the table grows and stays big. That growth is bloat.',
  gotchas: [
    'A plain VACUUM almost never makes the file smaller. Plan for it to keep its high-water mark.',
    'VACUUM FULL and plain REPACK take an ACCESS EXCLUSIVE lock: no reads or writes on the table while they run. REPACK (CONCURRENTLY), new in PG 19, only takes it briefly at the end.',
  ],
}

export const bloatScaleFactors = [0.2, 0.1, 0.05, 0.02, 0.01]

export const bloatControls = {
  settingsTitle: 'Settings for orders',
  scaleFactor: 'autovacuum_vacuum_scale_factor',
  scaleFactorSql: (v: number) => `ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = ${v});`,
  autovacuum: 'autovacuum_enabled',
  autovacuumSql: (on: boolean) => `ALTER TABLE orders SET (autovacuum_enabled = ${on ? 'on' : 'off'});`,
  workload: 'Workload',
  workloadNote: (n: number) => `UPDATE orders SET status = ... on ${n.toLocaleString('en-US')} random rows every minute`,
  thresholdFormula: (t: number, sf: number, rel: number, result: number) =>
    `${t} + ${sf} × ${rel.toLocaleString('en-US')} = ${result.toLocaleString('en-US')} dead rows`,
  thresholdHelp:
    'Autovacuum vacuums the table when n_dead_tup exceeds autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor × reltuples, capped at autovacuum_vacuum_max_threshold (PG 18+, 100 million by default).',
}

export interface BloatAction {
  id: 'tick1' | 'tick10' | 'vacuum' | 'full' | 'repack' | 'hold' | 'release' | 'delete' | 'insert' | 'reset'
  label: string
  sql?: string
  explain: string
  since?: number
}

export const bloatActions: BloatAction[] = [
  { id: 'tick1', label: 'Run 1 minute', explain: 'The workload runs for one minute, then autovacuum checks the table.' },
  { id: 'tick10', label: 'Run 10 minutes', explain: 'Ten minutes of workload, with an autovacuum check after each one.' },
  { id: 'delete', label: 'DELETE 20,000 rows', sql: "DELETE FROM orders WHERE status = 'archived';", explain: 'Deleted rows become dead rows. The table does not get smaller.' },
  { id: 'insert', label: 'INSERT 20,000 rows', sql: 'INSERT INTO orders SELECT ... FROM generate_series(1, 20000);', explain: 'New rows go into free space first; only when there is none does the table grow.' },
  { id: 'vacuum', label: 'VACUUM orders', sql: 'VACUUM (VERBOSE) orders;', explain: 'Removes every dead row that no snapshot can still see, and records the free space. The file keeps its size.' },
  {
    id: 'full',
    label: 'VACUUM FULL orders',
    sql: 'VACUUM FULL orders;',
    explain: 'Copies the live rows into a new file and drops the old one. The file shrinks, but the table is locked (ACCESS EXCLUSIVE) for the whole copy.',
  },
  {
    id: 'repack',
    label: 'REPACK orders',
    sql: 'REPACK orders;',
    since: 19,
    explain:
      'New in PG 19: rewrites the table like VACUUM FULL, and with USING INDEX does what CLUSTER did. Plain REPACK holds ACCESS EXCLUSIVE for the whole rewrite. REPACK (CONCURRENTLY) does most of the work under SHARE UPDATE EXCLUSIVE and only locks the table briefly at the end; it needs a primary key or replica identity index and cannot run inside a transaction block.',
  },
  {
    id: 'hold',
    label: 'Open a forgotten transaction',
    sql: "-- another session\nBEGIN ISOLATION LEVEL REPEATABLE READ;\nSELECT count(*) FROM orders;\n-- ... and never commits",
    explain: 'Its snapshot holds back the xmin horizon: rows that die from now on may still be visible to it, so VACUUM must keep them.',
  },
  { id: 'release', label: 'End it (pg_terminate_backend)', sql: 'SELECT pg_terminate_backend(4377);', explain: 'The old snapshot is gone, so the dead rows it was protecting become removable.' },
  { id: 'reset', label: 'Reset the lab', explain: 'Back to 100,000 rows in 1,250 full pages, default settings.' },
]

export const bloatLabels = {
  barTitle: 'Where the table\'s space goes',
  live: 'Live rows',
  dead: 'Dead rows',
  free: 'Free (reusable) space',
  size: 'Table size',
  deadTup: 'n_dead_tup',
  threshold: 'Autovacuum threshold',
  bloat: 'Not live data',
  historyTitle: 'Table size by minute',
  historyEmpty: 'Run the workload to see the table size over time.',
  logTitle: 'Server log',
  logEmpty: 'Nothing logged yet.',
  minute: (m: number) => `minute ${m}`,
  held: 'A transaction opened at this point is still open: dead rows created since then cannot be removed.',
  tableView: 'Show as a table',
}

/** Server log lines, close to the real log_autovacuum_min_duration / VACUUM VERBOSE output. */
export function bloatLogLine(e: LogEntry): string {
  switch (e.kind) {
    case 'autovacuum':
    case 'vacuum':
      return (
        `${e.kind === 'autovacuum' ? 'LOG:  automatic vacuum' : 'INFO:  vacuuming'} of table "appdb.public.orders": index scans: 0\n` +
        `      pages: 0 removed, ${e.pages} remain\n` +
        `      tuples: ${e.removed} removed, ${e.remain} remain, ${e.notRemovable} are dead but not yet removable\n` +
        `      elapsed: ${e.seconds} s`
      )
    case 'rewrite':
      return `${e.how === 'repack' ? 'REPACK' : 'VACUUM FULL'}: orders rewritten, ${e.before.toLocaleString('en-US')} → ${e.after.toLocaleString('en-US')} pages; ACCESS EXCLUSIVE lock held for about ${e.seconds} s`
    case 'skip':
      return `autovacuum: orders skipped, n_dead_tup ${e.dead.toLocaleString('en-US')} ≤ threshold ${e.threshold.toLocaleString('en-US')}`
    case 'workload':
      return `workload: ${e.updates.toLocaleString('en-US')} rows updated`
    case 'hold':
      return e.on ? 'session 4377: BEGIN; SELECT ... (now idle in transaction)' : 'FATAL:  terminating connection due to administrator command (session 4377)'
  }
}

export const bloatMonitors = {
  stats: {
    title: 'pg_stat_user_tables',
    sql: "SELECT n_live_tup, n_dead_tup, last_autovacuum, autovacuum_count, vacuum_count\n  FROM pg_stat_user_tables WHERE relname = 'orders';",
    columns: ['n_live_tup', 'n_dead_tup', 'last_autovacuum', 'autovacuum_count', 'vacuum_count'],
  },
  tuple: {
    title: 'pgstattuple',
    sql: "SELECT table_len, tuple_percent, dead_tuple_percent, free_percent\n  FROM pgstattuple('orders');   -- needs the pgstattuple extension",
    columns: ['table_len', 'tuple_percent', 'dead_tuple_percent', 'free_percent'],
  },
  activity: {
    title: 'Who holds back the horizon',
    sql: "SELECT pid, state, backend_xmin, now() - xact_start AS open_for\n  FROM pg_stat_activity WHERE backend_xmin IS NOT NULL ORDER BY age(backend_xmin) DESC;",
    columns: ['pid', 'state', 'backend_xmin', 'open_for'],
  },
}

export interface BloatChallenge {
  id: string
  flag: BloatFlag
  prompt: string
  hint: string
  explanation: string
}

export const bloatChallenges: BloatChallenge[] = [
  {
    id: 'auto',
    flag: 'autovacuumRan',
    prompt: 'Let autovacuum clean the table on its own.',
    hint: 'Run the workload for a few minutes and watch n_dead_tup climb past the threshold.',
    explanation: 'With the default scale factor of 0.2, autovacuum waits until about 20% of the table is dead. The table grows to hold those dead rows before VACUUM frees the space.',
  },
  {
    id: 'tune',
    flag: 'tunedAndRan',
    prompt: 'Make autovacuum start much earlier, and see it run.',
    hint: 'Lower autovacuum_vacuum_scale_factor to 0.05 or less, then run the workload.',
    explanation: 'A lower scale factor means smaller, more frequent vacuums. That is the usual fix for big, busy tables, set per table with ALTER TABLE ... SET (autovacuum_vacuum_scale_factor = ...).',
  },
  {
    id: 'low',
    flag: 'lowBloat',
    prompt: 'Run 10 minutes of workload and keep the table under 10% bloat, without VACUUM FULL or REPACK.',
    hint: 'Reset, lower the scale factor first, then run 10 minutes.',
    explanation: 'Freed space is reused by the next updates, so a table that is vacuumed often stays near its live size. Bloat is cheaper to prevent than to fix.',
  },
  {
    id: 'held',
    flag: 'heldBack',
    prompt: 'Watch VACUUM run and still leave dead rows behind.',
    hint: 'Open a forgotten transaction, run the workload a few minutes, and read the log.',
    explanation: '"are dead but not yet removable": the old snapshot might still need those rows. Autovacuum keeps running and achieves nothing until the session ends. Look for old backend_xmin values in pg_stat_activity.',
  },
  {
    id: 'shrink',
    flag: 'shrunk',
    prompt: 'Give the space back to the operating system.',
    hint: 'After the table has grown, use VACUUM FULL or REPACK.',
    explanation: 'Only a rewrite shrinks the file, and it blocks the table while it runs. In production on PG 19, REPACK (CONCURRENTLY) keeps the table usable during the rewrite (on older releases, the pg_repack extension). Then fix the vacuum settings so it does not happen again.',
  },
]
