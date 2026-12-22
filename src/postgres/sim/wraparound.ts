/**
 * XID Wraparound Lab engine. Pure logic, no text: the lab's data file words the log codes.
 *
 * Model (hours of simulated time):
 * - The cluster consumes XIDs at a steady rate. age(relfrozenxid) = next XID − relfrozenxid,
 *   age(datfrozenxid) = the oldest table's age.
 * - A table whose age passes autovacuum_freeze_max_age gets an aggressive (anti-wraparound)
 *   autovacuum, even when autovacuum is off. It scans every page that is not all-frozen.
 * - When a vacuum ends, relfrozenxid moves up to the oldest XID still running (OldestXmin):
 *   a forgotten transaction, prepared transaction or replication slot keeps it old.
 * - Past vacuum_failsafe_age the vacuum drops its cost delay and skips index vacuuming.
 * - With fewer than 100 million XIDs left the server warns; with fewer than 3 million it
 *   refuses to assign new XIDs (PG 19 docs, "Preventing Transaction ID Wraparound Failures").
 * Not modelled: multixacts, eager freezing, per-database differences.
 */

export const XID_HALF = 2 ** 31 // wraparound point is 2^31 transactions ahead of the oldest XID
export const WARN_LEFT = 100_000_000
export const STOP_LEFT = 3_000_000
export const FREEZE_MIN_AGE = 50_000_000

export type TableId = 'orders' | 'events' | 'customers'
export type HolderKind = 'transaction' | 'prepared' | 'slot'

export interface WrapTable {
  id: TableId
  pages: number
  /** Pages marked all-frozen in the visibility map (a vacuum can skip them). */
  frozenPages: number
  relfrozenxid: number
  /** Share of pages changed per hour (they lose all-frozen). */
  churn: number
  /** New pages per hour (append-only growth). */
  growth: number
}

export interface WrapSettings {
  autovacuum: boolean
  freezeMaxAge: number
  failsafeAge: number
  xidsPerHour: number
  /** Pages an autovacuum worker scans per hour with the default cost delay. */
  vacuumPagesPerHour: number
}

export interface RunningVacuum {
  table: TableId
  pagesLeft: number
  /** Pages this vacuum must scan (those not all-frozen when it started). */
  pagesTotal: number
  kind: 'anti-wraparound' | 'manual' | 'freeze'
  failsafe: boolean
  /** OldestXmin when it started: where relfrozenxid can move to. */
  oldestXmin: number
  /** Set when an old transaction, prepared transaction or slot caps how far it can freeze. */
  limitedBy: HolderKind | null
  startHour: number
}

export type WrapLog =
  | { kind: 'start'; hour: number; table: TableId; vacuum: RunningVacuum['kind']; age: number }
  | { kind: 'done'; hour: number; table: TableId; vacuum: RunningVacuum['kind']; oldFrozen: number; newFrozen: number; scanned: number; held: boolean; cutoff: number; cutoffAge: number }
  | { kind: 'failsafe'; hour: number; table: TableId }
  | { kind: 'warning'; hour: number; left: number }
  | { kind: 'stopped'; hour: number }
  | { kind: 'refused'; hour: number }
  | { kind: 'resumed'; hour: number }
  | { kind: 'holder'; hour: number; holder: HolderKind; on: boolean; xmin: number }

export type WrapFlag = 'antiWraparound' | 'forcedWhileOff' | 'heldBack' | 'failsafe' | 'warning' | 'stopped' | 'recovered' | 'frozenEarly'

export interface WrapState {
  hour: number
  nextXid: number
  tables: WrapTable[]
  settings: WrapSettings
  holder: { kind: HolderKind; xmin: number } | null
  running: RunningVacuum | null
  queue: { table: TableId; kind: 'manual' | 'freeze' }[]
  stopped: boolean
  warned: boolean
  log: WrapLog[]
  history: { hour: number; age: number }[]
  flags: WrapFlag[]
}

export const WRAP_DEFAULTS: WrapSettings = {
  autovacuum: true,
  freezeMaxAge: 200_000_000,
  failsafeAge: 1_600_000_000,
  xidsPerHour: 10_000_000,
  vacuumPagesPerHour: 400_000,
}

const START_XID = 2_400_000_000

export function initialWrap(): WrapState {
  const st: WrapState = {
    hour: 0,
    nextXid: START_XID,
    tables: [
      { id: 'orders', pages: 2_000_000, frozenPages: 1_200_000, relfrozenxid: START_XID - 150_000_000, churn: 0.02, growth: 0 },
      { id: 'events', pages: 1_000_000, frozenPages: 0, relfrozenxid: START_XID - 192_000_000, churn: 0, growth: 4_000 },
      { id: 'customers', pages: 10_000, frozenPages: 9_000, relfrozenxid: START_XID - 20_000_000, churn: 0.05, growth: 0 },
    ],
    settings: { ...WRAP_DEFAULTS },
    holder: null,
    running: null,
    queue: [],
    stopped: false,
    warned: false,
    log: [],
    history: [],
    flags: [],
  }
  record(st)
  return st
}

const clone = (s: WrapState): WrapState => structuredClone(s)
function flag(s: WrapState, f: WrapFlag) {
  if (!s.flags.includes(f)) s.flags.push(f)
}

export const tableAge = (s: WrapState, t: WrapTable) => s.nextXid - t.relfrozenxid
export const datfrozenxid = (s: WrapState) => Math.min(...s.tables.map((t) => t.relfrozenxid))
export const datAge = (s: WrapState) => s.nextXid - datfrozenxid(s)
export const xidsLeft = (s: WrapState) => XID_HALF - datAge(s)
/** The XID a new vacuum may freeze up to: the oldest XID some session or slot still needs. */
export const oldestXmin = (s: WrapState) => (s.holder ? Math.min(s.holder.xmin, s.nextXid) : s.nextXid)

function record(s: WrapState) {
  const last = s.history[s.history.length - 1]
  const point = { hour: s.hour, age: datAge(s) }
  if (last && last.hour === s.hour) s.history[s.history.length - 1] = point
  else s.history.push(point)
  if (s.history.length > 96) s.history.shift()
}

function startVacuum(s: WrapState, table: TableId, kind: RunningVacuum['kind']) {
  const t = s.tables.find((x) => x.id === table)!
  const limitedBy = s.holder && s.nextXid - s.holder.xmin > s.settings.xidsPerHour ? s.holder.kind : null
  s.running = { table, pagesLeft: t.pages - t.frozenPages, pagesTotal: t.pages - t.frozenPages, kind, failsafe: false, oldestXmin: oldestXmin(s), limitedBy, startHour: s.hour }
  s.log.push({ kind: 'start', hour: s.hour, table, vacuum: kind, age: tableAge(s, t) })
  if (kind === 'anti-wraparound') {
    flag(s, 'antiWraparound')
    if (!s.settings.autovacuum) flag(s, 'forcedWhileOff')
  }
  if (kind === 'freeze' && tableAge(s, t) < s.settings.freezeMaxAge) flag(s, 'frozenEarly')
}

function finishVacuum(s: WrapState) {
  const r = s.running!
  const t = s.tables.find((x) => x.id === r.table)!
  const oldFrozen = t.relfrozenxid
  const scanned = t.pages - t.frozenPages
  // VACUUM freezes rows older than vacuum_freeze_min_age (50 million); VACUUM (FREEZE) freezes everything it can.
  const target = r.kind === 'freeze' ? r.oldestXmin : r.oldestXmin - FREEZE_MIN_AGE
  const newFrozen = Math.max(oldFrozen, target)
  const held = r.limitedBy !== null
  t.relfrozenxid = newFrozen
  t.frozenPages = held ? Math.round(t.pages * 0.9) : t.pages
  s.log.push({ kind: 'done', hour: s.hour, table: r.table, vacuum: r.kind, oldFrozen, newFrozen, scanned, held, cutoff: r.oldestXmin, cutoffAge: s.nextXid - r.oldestXmin })
  if (held) flag(s, 'heldBack')
  s.running = null
}

/** Picks the next vacuum: queued manual ones first, then the oldest table past autovacuum_freeze_max_age. */
function schedule(s: WrapState) {
  if (s.running) return
  const q = s.queue.shift()
  if (q) return startVacuum(s, q.table, q.kind)
  const due = s.tables
    .filter((t) => tableAge(s, t) > s.settings.freezeMaxAge)
    .sort((a, b) => tableAge(s, b) - tableAge(s, a))[0]
  if (due) startVacuum(s, due.id, 'anti-wraparound')
}

function checkLimits(s: WrapState) {
  const left = xidsLeft(s)
  if (left < STOP_LEFT) {
    if (!s.stopped) {
      s.stopped = true
      s.log.push({ kind: 'stopped', hour: s.hour })
      flag(s, 'stopped')
    }
  } else if (s.stopped) {
    s.stopped = false
    s.log.push({ kind: 'resumed', hour: s.hour })
    flag(s, 'recovered')
  }
  if (left < WARN_LEFT && !s.stopped) {
    // The real server warns on every XID assignment; the lab logs it once every 6 hours.
    if (!s.warned || s.hour % 6 === 0) s.log.push({ kind: 'warning', hour: s.hour, left })
    s.warned = true
    flag(s, 'warning')
  } else if (left >= WARN_LEFT) s.warned = false
}

function hour(s: WrapState) {
  s.hour++
  if (s.stopped) {
    if (s.hour % 6 === 0) s.log.push({ kind: 'refused', hour: s.hour })
  }
  else {
    // Never let the simulation run past the stop limit within one hour.
    const room = Math.max(0, XID_HALF - STOP_LEFT + 1 - datAge(s))
    s.nextXid += Math.min(s.settings.xidsPerHour, room)
    for (const t of s.tables) {
      t.frozenPages = Math.max(0, Math.round(t.frozenPages * (1 - t.churn)))
      t.pages += t.growth
    }
  }
  schedule(s)
  if (s.running) {
    const r = s.running
    const t = s.tables.find((x) => x.id === r.table)!
    if (!r.failsafe && tableAge(s, t) > s.settings.failsafeAge) {
      r.failsafe = true
      s.log.push({ kind: 'failsafe', hour: s.hour, table: r.table })
      flag(s, 'failsafe')
    }
    const speed = s.settings.vacuumPagesPerHour * (r.failsafe ? 4 : r.kind === 'anti-wraparound' ? 1 : 2)
    r.pagesLeft -= speed
    if (r.pagesLeft <= 0) {
      finishVacuum(s)
      schedule(s)
    }
  }
  checkLimits(s)
  record(s)
}

export function tickWrap(prev: WrapState, hours: number): WrapState {
  const s = clone(prev)
  for (let i = 0; i < hours; i++) hour(s)
  if (s.log.length > 300) s.log = s.log.slice(-300)
  return s
}

/** VACUUM or VACUUM (FREEZE) on one table, run by the DBA (no cost delay, so twice as fast). */
export function manualVacuum(prev: WrapState, table: TableId, freeze: boolean): WrapState {
  const s = clone(prev)
  const kind = freeze ? 'freeze' : 'manual'
  if (s.running?.table === table || s.queue.some((q) => q.table === table)) return prev
  s.queue.push({ table, kind })
  schedule(s)
  return s
}

/** A database-wide VACUUM: every table, oldest first. */
export function vacuumDatabase(prev: WrapState): WrapState {
  let s = prev
  const order = [...prev.tables].sort((a, b) => a.relfrozenxid - b.relfrozenxid)
  for (const t of order) s = manualVacuum(s, t.id, false)
  return s
}

export function setHolder(prev: WrapState, kind: HolderKind | null): WrapState {
  const s = clone(prev)
  if (kind && !s.holder) {
    s.holder = { kind, xmin: s.nextXid }
    s.log.push({ kind: 'holder', hour: s.hour, holder: kind, on: true, xmin: s.nextXid })
  } else if (!kind && s.holder) {
    s.log.push({ kind: 'holder', hour: s.hour, holder: s.holder.kind, on: false, xmin: s.holder.xmin })
    s.holder = null
  } else return prev
  return s
}

export function setWrapSettings(prev: WrapState, patch: Partial<WrapSettings>): WrapState {
  const s = clone(prev)
  s.settings = { ...s.settings, ...patch }
  return s
}
