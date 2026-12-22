/**
 * Bloat & Vacuum Lab engine. Pure logic, no user-facing text (the lab data words it).
 *
 * The table is counted in row slots: every 8 KB page holds ROWS_PER_PAGE rows.
 * Live rows, dead rows and free slots always add up to pages × ROWS_PER_PAGE.
 * - INSERT and the new version of an UPDATE take a free slot, or extend the table.
 * - UPDATE and DELETE turn a live row into a dead one.
 * - VACUUM turns removable dead rows into free slots (the file does not shrink).
 * - Dead rows created while an old transaction is open are not removable until it ends.
 * - VACUUM FULL / REPACK rewrite the table to its live size (plus rows still visible to someone).
 * Autovacuum: every simulated minute (autovacuum_naptime) it checks
 *   n_dead_tup > min(autovacuum_vacuum_threshold + scale_factor × reltuples, autovacuum_vacuum_max_threshold).
 */

export const ROWS_PER_PAGE = 80
export const PAGE_BYTES = 8192

export interface BloatSettings {
  scaleFactor: number
  threshold: number
  maxThreshold: number
  autovacuum: boolean
  /** UPDATEs per simulated minute in the workload. */
  updatesPerMinute: number
}

export type LogEntry =
  | { kind: 'autovacuum' | 'vacuum'; minute: number; removed: number; remain: number; notRemovable: number; pages: number; seconds: number }
  | { kind: 'rewrite'; minute: number; how: 'full' | 'repack'; before: number; after: number; seconds: number }
  | { kind: 'skip'; minute: number; dead: number; threshold: number }
  | { kind: 'workload'; minute: number; updates: number; inserts: number; deletes: number }
  | { kind: 'hold'; minute: number; on: boolean }

export type BloatFlag = 'autovacuumRan' | 'heldBack' | 'tunedAndRan' | 'shrunk' | 'lowBloat'

export interface BloatState {
  minute: number
  pages: number
  live: number
  /** Dead rows VACUUM may remove now. */
  deadRemovable: number
  /** Dead rows an open old transaction may still need. */
  deadHeld: number
  held: boolean
  /** reltuples as of the last VACUUM / ANALYZE (what autovacuum uses). */
  reltuples: number
  settings: BloatSettings
  lastAutovacuum: number | null
  autovacuumCount: number
  vacuumCount: number
  rewrites: number
  /** Minutes of workload run since the last reset (for the challenge). */
  workloadMinutes: number
  history: { minute: number; pages: number; live: number; dead: number; free: number }[]
  log: LogEntry[]
  flags: BloatFlag[]
}

export const DEFAULT_SETTINGS: BloatSettings = {
  scaleFactor: 0.2,
  threshold: 50,
  maxThreshold: 100_000_000,
  autovacuum: true,
  updatesPerMinute: 5_000,
}

export function initialBloat(liveRows = 100_000): BloatState {
  const pages = Math.ceil(liveRows / ROWS_PER_PAGE)
  const st: BloatState = {
    minute: 0,
    pages,
    live: liveRows,
    deadRemovable: 0,
    deadHeld: 0,
    held: false,
    reltuples: liveRows,
    settings: { ...DEFAULT_SETTINGS },
    lastAutovacuum: null,
    autovacuumCount: 0,
    vacuumCount: 0,
    rewrites: 0,
    workloadMinutes: 0,
    history: [],
    log: [],
    flags: [],
  }
  snapshot(st)
  return st
}

export const dead = (s: BloatState) => s.deadRemovable + s.deadHeld
export const capacity = (s: BloatState) => s.pages * ROWS_PER_PAGE
export const free = (s: BloatState) => capacity(s) - s.live - dead(s)
/** Share of the table that is not live data (dead rows + free space), 0..1. */
export const bloatRatio = (s: BloatState) => (capacity(s) === 0 ? 0 : (dead(s) + free(s)) / capacity(s))
export const sizeBytes = (s: BloatState) => s.pages * PAGE_BYTES
export function autovacuumThreshold(s: BloatState): number {
  return Math.min(Math.round(s.settings.threshold + s.settings.scaleFactor * s.reltuples), s.settings.maxThreshold)
}

const clone = (s: BloatState): BloatState => structuredClone(s)

function flag(s: BloatState, f: BloatFlag) {
  if (!s.flags.includes(f)) s.flags.push(f)
}

function snapshot(s: BloatState) {
  const point = { minute: s.minute, pages: s.pages, live: s.live, dead: dead(s), free: free(s) }
  const last = s.history[s.history.length - 1]
  if (last && last.minute === s.minute) s.history[s.history.length - 1] = point
  else s.history.push(point)
  if (s.history.length > 60) s.history.shift()
}

/** Finds room for n new row versions: free slots first, then new pages at the end. */
function allocate(s: BloatState, n: number) {
  const short = n - free(s)
  if (short > 0) s.pages += Math.ceil(short / ROWS_PER_PAGE)
}

function addDead(s: BloatState, n: number) {
  if (s.held) s.deadHeld += n
  else s.deadRemovable += n
}

export function updateRows(prev: BloatState, n: number): BloatState {
  const s = clone(prev)
  const k = Math.min(n, s.live)
  allocate(s, k)
  addDead(s, k)
  snapshot(s)
  return s
}

export function deleteRows(prev: BloatState, n: number): BloatState {
  const s = clone(prev)
  const k = Math.min(n, s.live)
  s.live -= k
  addDead(s, k)
  snapshot(s)
  return s
}

export function insertRows(prev: BloatState, n: number): BloatState {
  const s = clone(prev)
  allocate(s, n)
  s.live += n
  snapshot(s)
  return s
}

function doVacuum(s: BloatState, kind: 'autovacuum' | 'vacuum') {
  const removed = s.deadRemovable
  s.deadRemovable = 0
  s.reltuples = s.live
  const seconds = Math.max(0.1, Math.round(s.pages * 0.0012 * 10) / 10)
  s.log.push({ kind, minute: s.minute, removed, remain: s.live, notRemovable: s.deadHeld, pages: s.pages, seconds })
  if (kind === 'autovacuum') {
    s.autovacuumCount++
    s.lastAutovacuum = s.minute
    if (removed > 0) flag(s, 'autovacuumRan')
    if (removed > 0 && s.settings.scaleFactor <= 0.05) flag(s, 'tunedAndRan')
  } else s.vacuumCount++
  if (s.held && s.deadHeld > 0) flag(s, 'heldBack')
}

export function vacuum(prev: BloatState): BloatState {
  const s = clone(prev)
  doVacuum(s, 'vacuum')
  snapshot(s)
  return s
}

/** VACUUM FULL or REPACK: copy the rows still needed into a new file. */
export function rewrite(prev: BloatState, how: 'full' | 'repack'): BloatState {
  const s = clone(prev)
  const before = s.pages
  // Rows an old snapshot may still see are copied too.
  s.pages = Math.max(1, Math.ceil((s.live + s.deadHeld) / ROWS_PER_PAGE))
  s.deadRemovable = 0
  s.reltuples = s.live
  s.rewrites++
  const seconds = Math.max(0.5, Math.round(before * 0.004 * 10) / 10)
  s.log.push({ kind: 'rewrite', minute: s.minute, how, before, after: s.pages, seconds })
  if (s.pages < before) flag(s, 'shrunk')
  snapshot(s)
  return s
}

export function setHold(prev: BloatState, on: boolean): BloatState {
  const s = clone(prev)
  if (s.held === on) return prev
  s.held = on
  if (!on) {
    // The old snapshot is gone: everything dead is removable now.
    s.deadRemovable += s.deadHeld
    s.deadHeld = 0
  }
  s.log.push({ kind: 'hold', minute: s.minute, on })
  return s
}

export function setSettings(prev: BloatState, patch: Partial<BloatSettings>): BloatState {
  const s = clone(prev)
  s.settings = { ...s.settings, ...patch }
  return s
}

/** One minute of time: the workload runs, then autovacuum checks the table. */
export function tick(prev: BloatState, minutes = 1, withWorkload = true): BloatState {
  let s = clone(prev)
  for (let i = 0; i < minutes; i++) {
    s.minute++
    if (withWorkload && s.settings.updatesPerMinute > 0) {
      s = updateRows(s, s.settings.updatesPerMinute)
      s.workloadMinutes++
      s.log.push({ kind: 'workload', minute: s.minute, updates: s.settings.updatesPerMinute, inserts: 0, deletes: 0 })
    }
    const threshold = autovacuumThreshold(s)
    if (s.settings.autovacuum && dead(s) > threshold) doVacuum(s, 'autovacuum')
    else if (s.settings.autovacuum) s.log.push({ kind: 'skip', minute: s.minute, dead: dead(s), threshold })
    if (s.workloadMinutes >= 10 && s.rewrites === 0 && bloatRatio(s) < 0.1) flag(s, 'lowBloat')
    snapshot(s)
  }
  if (s.log.length > 200) s.log = s.log.slice(-200)
  return s
}
