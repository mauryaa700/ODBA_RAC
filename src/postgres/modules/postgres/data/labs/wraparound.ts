import type { OracleBridge } from '../../../../types'
import type { LabInfo } from '../../../types'
import type { HolderKind, TableId, WrapFlag, WrapLog } from '../../../../sim/wraparound'

/**
 * XID Wraparound Lab: every word the lab shows. The model lives in src/sim/wraparound.ts.
 * Facts checked against the PG 19 docs, 24.1.5 "Preventing Transaction ID Wraparound Failures"
 * and 19.10 "Vacuuming" (autovacuum_freeze_max_age 200M, vacuum_freeze_min_age 50M,
 * vacuum_freeze_table_age 150M, vacuum_failsafe_age 1.6B; warnings from 100M XIDs left,
 * new XIDs refused below 3M left; recovery without single-user mode).
 */
export const wrapInfo: LabInfo = {
  id: 'wraparound',
  title: 'XID Wraparound Lab',
  summary: 'Burn through transaction IDs, watch age(datfrozenxid) climb, see autovacuum launch anti-wraparound vacuums, and bring a database back after it stops handing out XIDs.',
  since: { since: 14, note: 'The vacuum failsafe (vacuum_failsafe_age) arrived in PG 14; the recovery steps follow the PG 19 docs.' },
}

export const wrapIntro =
  'Every transaction that writes gets a 32-bit transaction ID (XID). There are only about 4 billion of them, so PostgreSQL reuses them in a circle: any XID more than about 2 billion behind the current one would suddenly look like it is "in the future". To stop old rows from vanishing, VACUUM freezes them: it marks them as visible to everyone, so their XID no longer matters. Each table records the oldest unfrozen XID it may still hold in relfrozenxid. This lab speeds up time so you can watch the clock run.'

export const wrapOracle: OracleBridge = {
  oracle: 'SCN: 48 bits, never reused',
  postgres: '32-bit XIDs, reused in a circle; old rows must be frozen',
  explanation:
    "Oracle's SCN is a 48-bit counter that in practice never runs out, so Oracle has nothing like freezing. PostgreSQL stores a 32-bit XID in every row header (t_xmin, t_xmax) to keep rows small. The price is that every table must be vacuumed at least once every 2 billion transactions. Autovacuum does it for you, unless something stops it.",
  gotchas: [
    'Turning autovacuum off does not turn off anti-wraparound vacuums: they start anyway when a table passes autovacuum_freeze_max_age.',
    'Old blog posts say to stop the server and use single-user mode. The PG 19 docs say not to: keep the server up and run a normal VACUUM.',
    'A forgotten session, an old prepared transaction or an unused replication slot stops VACUUM from freezing past it. That is the usual root cause.',
  ],
}

export const wrapTableNotes: Record<TableId, string> = {
  orders: 'orders · 16 GB · updated all day',
  events: 'events · 8 GB · insert-only, never updated',
  customers: 'customers · 80 MB · small and busy',
}

export const wrapRates = [
  { value: 10_000_000, label: '10 million XIDs / hour (busy OLTP)' },
  { value: 50_000_000, label: '50 million XIDs / hour (very busy)' },
  { value: 200_000_000, label: '200 million XIDs / hour (runaway batch job)' },
]

export interface WrapAction {
  id:
    | 'hour'
    | 'day'
    | 'vacOrders'
    | 'freezeEvents'
    | 'vacDb'
    | 'holdTx'
    | 'holdPrepared'
    | 'holdSlot'
    | 'release'
    | 'reset'
  label: string
  sql?: string
  explain: string
}

export const wrapActions: WrapAction[] = [
  { id: 'hour', label: 'Run 1 hour', explain: 'The workload uses XIDs for an hour. Autovacuum checks every table once a minute (autovacuum_naptime).' },
  { id: 'day', label: 'Run 1 day', explain: 'Twenty-four hours of workload. Watch age(datfrozenxid) and the server log.' },
  { id: 'vacOrders', label: 'VACUUM orders', sql: 'VACUUM (VERBOSE) orders;', explain: 'A manual VACUUM has no cost delay, so it runs faster than autovacuum. It freezes rows older than vacuum_freeze_min_age (50 million XIDs) and moves relfrozenxid up.' },
  { id: 'freezeEvents', label: 'VACUUM (FREEZE) events', sql: 'VACUUM (FREEZE, VERBOSE) events;', explain: 'Freezes every row it can, now. Doing this at a quiet time on a big insert-only table means its anti-wraparound vacuum later has almost nothing to scan.' },
  { id: 'vacDb', label: 'VACUUM the whole database', sql: '-- connected to appdb as a superuser\nVACUUM;', explain: 'A database-wide VACUUM, oldest table first. This is the step the docs give once the cause is fixed. Do not use VACUUM FULL here: it takes much longer and needs extra disk.' },
  { id: 'holdTx', label: 'Forget a transaction', sql: "-- session 4377\nBEGIN;\nUPDATE orders SET note = 'x' WHERE id = 1;\n-- ... the app crashes, the connection stays open", explain: 'The open transaction keeps its XID. VACUUM cannot freeze anything newer than the oldest running XID, so relfrozenxid stops moving.' },
  { id: 'holdPrepared', label: 'Leave a prepared transaction', sql: "BEGIN;\nUPDATE orders SET note = 'x' WHERE id = 1;\nPREPARE TRANSACTION 'batch_42';\n-- the coordinator never sends COMMIT PREPARED", explain: 'A prepared transaction survives disconnects and even restarts. It holds back freezing exactly like an open transaction, but no session shows it.' },
  { id: 'holdSlot', label: 'Abandon a replication slot', sql: "SELECT pg_create_logical_replication_slot('old_cdc', 'pgoutput');\n-- the consumer is switched off and forgotten", explain: 'A logical slot keeps catalog_xmin, and a physical slot with hot_standby_feedback keeps xmin. Either one holds back freezing (and keeps WAL) until it is dropped.' },
  { id: 'release', label: 'Remove the cause', sql: '', explain: '' },
  { id: 'reset', label: 'Reset the lab', explain: 'Back to the start: three tables, default settings, nothing holding back the horizon.' },
]

/** The SQL that removes each kind of holder (PG 19 docs, recovery steps 1 to 3). */
export const wrapRelease: Record<HolderKind, { sql: string; explain: string }> = {
  transaction: { sql: 'SELECT pg_terminate_backend(4377);', explain: 'The session ends and its transaction rolls back. The next VACUUM can freeze up to the new oldest XID.' },
  prepared: { sql: "ROLLBACK PREPARED 'batch_42';", explain: 'The prepared transaction is gone. Check with the application team first: COMMIT PREPARED is the other choice.' },
  slot: { sql: "SELECT pg_drop_replication_slot('old_cdc');", explain: 'The slot no longer holds xmin or WAL. Anything still reading from it will have to be set up again.' },
}

export const wrapControls = {
  settingsTitle: 'Workload and settings',
  rate: 'XID consumption',
  autovacuum: 'autovacuum',
  autovacuumSql: (on: boolean) => `ALTER SYSTEM SET autovacuum = ${on ? 'on' : 'off'};\nSELECT pg_reload_conf();`,
  autovacuumHelp: 'Turning autovacuum off stops ordinary vacuums only. Anti-wraparound vacuums still start when a table passes autovacuum_freeze_max_age.',
  freezeMaxAge: 'autovacuum_freeze_max_age',
  freezeMaxAgeValues: [200_000_000, 500_000_000, 1_000_000_000],
  freezeMaxAgeSql: (v: number) => `ALTER SYSTEM SET autovacuum_freeze_max_age = ${v};\n-- context: postmaster, so it needs a restart`,
  freezeMaxAgeHelp: 'Default 200 million. Raising it means fewer anti-wraparound vacuums, but each one has more to do, and pg_xact keeps more history.',
  rateSql: (v: number) => `-- about ${(v / 3600).toLocaleString('en-US', { maximumFractionDigits: 0 })} writing transactions a second`,
  rateHelp: 'Only transactions that write use an XID. Read-only queries get a virtual transaction ID and do not age anything.',
}

export const wrapLabels = {
  meterTitle: 'How far the oldest unfrozen XID is from wraparound',
  meterAria: (age: string, left: string) => `age(datfrozenxid) is ${age}; ${left} XIDs left before the server stops assigning new ones`,
  age: 'age(datfrozenxid)',
  left: 'XIDs until the stop',
  nextXid: 'Next XID',
  hour: (h: number) => `hour ${h}`,
  marks: {
    freezeMaxAge: 'autovacuum_freeze_max_age',
    failsafe: 'vacuum_failsafe_age',
    warn: 'Warnings (100M left)',
    stop: 'Stop (3M left)',
  },
  tablesTitle: 'Tables',
  tableAge: 'age(relfrozenxid)',
  frozen: 'All-frozen pages',
  vacuuming: (kind: string, pct: string) => `${kind} · ${pct} scanned`,
  kind: { 'anti-wraparound': 'anti-wraparound autovacuum', manual: 'VACUUM', freeze: 'VACUUM (FREEZE)' } as Record<string, string>,
  failsafeOn: 'failsafe: no cost delay, indexes skipped',
  historyTitle: 'age(datfrozenxid) by hour',
  historyEmpty: 'Run the workload to see the age over time.',
  logTitle: 'Server log',
  logEmpty: 'Nothing logged yet.',
  stopped: 'appdb is refusing every command that needs a new XID. Reads still work.',
  holder: {
    transaction: 'Session 4377 has been idle in transaction since',
    prepared: "Prepared transaction 'batch_42' has been waiting since",
    slot: "Replication slot 'old_cdc' has had no consumer since",
  } as Record<HolderKind, string>,
  tableView: 'Show as a table',
  dbaSees: 'What a DBA would see',
}

const n = (x: number) => x.toLocaleString('en-US')
/** XIDs are 32-bit and skip 0 to 2 (invalid, bootstrap, frozen). */
export const xid32 = (x: number) => {
  const v = x % 2 ** 32
  return v < 3 ? v + 3 : v
}

/** Server log lines, close to the real VACUUM VERBOSE / log_autovacuum_min_duration output and the docs' messages. */
export function wrapLogLine(e: WrapLog): string {
  const tbl = (t: string) => `"appdb.public.${t}"`
  switch (e.kind) {
    case 'start':
      return e.vacuum === 'anti-wraparound'
        ? `pg_stat_activity: autovacuum: VACUUM public.${e.table} (to prevent wraparound)   -- age ${n(e.age)}`
        : `${e.vacuum === 'freeze' ? 'VACUUM (FREEZE)' : 'VACUUM'} ${e.table} started   -- age ${n(e.age)}`
    case 'done':
      return (
        `${e.vacuum === 'anti-wraparound' ? 'LOG:  automatic aggressive vacuum to prevent wraparound of table' : 'INFO:  finished vacuuming'} ${tbl(e.table)}\n` +
        `      pages: ${n(e.scanned)} scanned\n` +
        `      removable cutoff: ${n(xid32(e.cutoff))}, which was ${n(e.cutoffAge)} XIDs old when operation ended\n` +
        (e.newFrozen > e.oldFrozen
          ? `      new relfrozenxid: ${n(xid32(e.newFrozen))}, which is ${n(e.newFrozen - e.oldFrozen)} XIDs ahead of previous value`
          : `      relfrozenxid unchanged: an older transaction is still running`)
      )
    case 'failsafe':
      return (
        `WARNING:  bypassing nonessential maintenance of table ${tbl(e.table)} as a failsafe after 0 index scans\n` +
        `DETAIL:  The table's relfrozenxid or relminmxid is too far in the past.\n` +
        `HINT:  Consider increasing configuration parameter "maintenance_work_mem" or "autovacuum_work_mem".`
      )
    case 'warning':
      return (
        `WARNING:  database "appdb" must be vacuumed within ${n(e.left)} transactions\n` +
        `DETAIL:  Approximately ${((e.left / 2 ** 31) * 100).toFixed(2)}% of transaction ID space remains before wraparound.\n` +
        `HINT:  To avoid transaction ID assignment failures, execute a database-wide VACUUM in that database.`
      )
    case 'stopped':
    case 'refused':
      return (
        `ERROR:  database is not accepting commands that assign new transaction IDs to avoid wraparound data loss in database "appdb"\n` +
        `HINT:  Execute a database-wide VACUUM in that database.`
      )
    case 'resumed':
      return 'appdb is assigning XIDs again: age(datfrozenxid) is back under the stop limit.'
    case 'holder':
      return e.on
        ? { transaction: 'session 4377: BEGIN; UPDATE ... (now idle in transaction)', prepared: "PREPARE TRANSACTION 'batch_42'", slot: "replication slot 'old_cdc' created; its consumer is never started" }[e.holder]
        : { transaction: 'FATAL:  terminating connection due to administrator command (session 4377)', prepared: "ROLLBACK PREPARED 'batch_42'", slot: "replication slot 'old_cdc' dropped" }[e.holder]
  }
}

export const wrapMonitors = {
  database: {
    title: 'Database age',
    sql: 'SELECT datname, age(datfrozenxid), 2^31 - 3000000 - age(datfrozenxid) AS xids_left\n  FROM pg_database ORDER BY 2 DESC;',
    columns: ['datname', 'age', 'xids_left'],
  },
  tables: {
    title: 'Oldest tables',
    sql: "SELECT c.oid::regclass AS table, age(c.relfrozenxid), pg_size_pretty(pg_table_size(c.oid)) AS size\n  FROM pg_class c WHERE c.relkind IN ('r', 'm', 't')\n  ORDER BY age(c.relfrozenxid) DESC LIMIT 3;",
    columns: ['table', 'age', 'size'],
  },
  progress: {
    title: 'Vacuum in progress',
    sql: 'SELECT p.pid, p.relid::regclass, p.phase, p.heap_blks_total, p.heap_blks_scanned, a.query\n  FROM pg_stat_progress_vacuum p JOIN pg_stat_activity a USING (pid);',
    columns: ['pid', 'relid', 'phase', 'heap_blks_total', 'heap_blks_scanned', 'query'],
  },
  holders: {
    transaction: {
      title: 'Old transactions',
      sql: 'SELECT pid, state, backend_xid, age(backend_xid), now() - xact_start AS open_for\n  FROM pg_stat_activity WHERE backend_xid IS NOT NULL OR backend_xmin IS NOT NULL\n  ORDER BY greatest(age(backend_xid), age(backend_xmin)) DESC;',
      columns: ['pid', 'state', 'backend_xid', 'age', 'open_for'],
    },
    prepared: {
      title: 'Prepared transactions',
      sql: 'SELECT gid, transaction, age(transaction), prepared\n  FROM pg_prepared_xacts ORDER BY age(transaction) DESC;',
      columns: ['gid', 'transaction', 'age', 'prepared'],
    },
    slot: {
      title: 'Replication slots',
      sql: 'SELECT slot_name, slot_type, active, age(xmin), age(catalog_xmin)\n  FROM pg_replication_slots;',
      columns: ['slot_name', 'slot_type', 'active', 'age_xmin', 'age_catalog_xmin'],
    },
  } as Record<HolderKind, { title: string; sql: string; columns: string[] }>,
  holdersTitle: 'What is holding back freezing (the docs check all three)',
}

export interface WrapChallenge {
  id: string
  flag: WrapFlag
  prompt: string
  hint: string
  explanation: string
}

export const wrapChallenges: WrapChallenge[] = [
  {
    id: 'anti',
    flag: 'antiWraparound',
    prompt: 'Watch autovacuum start an anti-wraparound vacuum.',
    hint: 'events is at 192 million. Run 1 hour and look at the log.',
    explanation: 'When age(relfrozenxid) passes autovacuum_freeze_max_age (200 million), autovacuum vacuums the table "to prevent wraparound", whatever else is going on. It scans every page not already marked all-frozen, which for a big insert-only table can mean all of it.',
  },
  {
    id: 'off',
    flag: 'forcedWhileOff',
    prompt: 'Turn autovacuum off and show that freezing still happens.',
    hint: 'Switch autovacuum off, then run a day.',
    explanation: 'Anti-wraparound vacuums are launched even with autovacuum = off. PostgreSQL will not let you switch off the one job that protects your data. Turning autovacuum off only lets bloat build up between them.',
  },
  {
    id: 'early',
    flag: 'frozenEarly',
    prompt: 'Freeze the insert-only table before autovacuum has to.',
    hint: 'Reset, then run VACUUM (FREEZE) on events while its age is still under 200 million.',
    explanation: 'Freezing at a quiet time means the forced vacuum later finds every page all-frozen and finishes in seconds. Since PG 13, autovacuum_vacuum_insert_threshold also vacuums insert-only tables on its own, which helps the same way.',
  },
  {
    id: 'held',
    flag: 'heldBack',
    prompt: 'See VACUUM finish without moving relfrozenxid forward.',
    hint: 'Leave something holding the horizon (a transaction, a prepared transaction or a slot), then run a day.',
    explanation: 'VACUUM cannot freeze an XID that a running transaction might still need. The log shows "removable cutoff ... XIDs old": the cutoff is stuck at the holder. Autovacuum keeps restarting on the same table and gets nowhere until you remove the cause.',
  },
  {
    id: 'failsafe',
    flag: 'failsafe',
    prompt: 'Push a table past vacuum_failsafe_age.',
    hint: 'Keep the holder, raise the XID rate, and run a few days.',
    explanation: 'Past 1.6 billion, VACUUM drops its cost delay, skips index vacuuming and may use all of shared_buffers: it only cares about freezing. It cannot help while the holder is still there.',
  },
  {
    id: 'stop',
    flag: 'stopped',
    prompt: 'Let the database stop assigning XIDs.',
    hint: 'Keep going after the failsafe. Watch the warnings start at 100 million left.',
    explanation: 'With fewer than 3 million XIDs left, every INSERT, UPDATE, DELETE and DDL fails. SELECTs still work. This is an outage, and the warnings had been in the log for a long time.',
  },
  {
    id: 'recover',
    flag: 'recovered',
    prompt: 'Bring appdb back, without restarting the server.',
    hint: 'First remove whatever is holding the horizon, then VACUUM the whole database and run an hour.',
    explanation: 'The order matters: vacuuming while the holder is still there changes nothing. The PG 19 docs list it as: resolve old prepared transactions, end long-running transactions, drop old replication slots, then run a database-wide VACUUM as a superuser. No single-user mode needed.',
  },
]
