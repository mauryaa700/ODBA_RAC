/**
 * WAL Lab engine. Pure logic, no text: the lab's data file words the log lines.
 *
 * Time moves in 10-second steps. Each step the workload changes pages:
 * - every change writes a WAL record (about 300 bytes);
 * - the first change to a page after a checkpoint also writes a full-page image (8 KB, smaller with
 *   wal_compression) when full_page_writes is on, so a torn page can be repaired during recovery.
 * A checkpoint starts when checkpoint_timeout has passed ("time"), or when the WAL written since the
 * last REDO point passes max_wal_size / (1 + checkpoint_completion_target) ("wal"). The lab finishes a
 * checkpoint at once; the real one spreads its writes over checkpoint_completion_target × the interval.
 * pg_wal keeps every segment from the oldest of (REDO point, a slot's restart_lsn), and recycles old
 * ones up to max_wal_size. A slot further behind than max_slot_wal_keep_size is invalidated.
 * Not modelled: archiving, wal_keep_size, timelines, min_wal_size beyond a floor.
 */

export const MB = 1024 * 1024
export const SEGMENT = 16 * MB
export const PAGE = 8192
export const RECORD = 300
export const STEP_S = 10
export const CHECKPOINT_WARNING_S = 30
export const MIN_WAL = 80 * MB
export const DISK = 24 * 1024 * MB
export const REPLAY_BYTES_PER_S = 20 * MB

export type Workload = 'light' | 'busy'
export const WORKLOADS: Record<Workload, { changesPerMin: number; hotPages: number }> = {
  light: { changesPerMin: 6_000, hotPages: 50_000 },
  busy: { changesPerMin: 60_000, hotPages: 500_000 },
}

export type Compression = 'off' | 'pglz' | 'lz4' | 'zstd'
/** Rough share of an 8 KB image left after compression (lab estimate). */
export const COMPRESSION_RATIO: Record<Compression, number> = { off: 1, pglz: 0.45, lz4: 0.42, zstd: 0.35 }

export type SlotMode = 'none' | 'active' | 'inactive'

export interface WalSettings {
  workload: Workload
  maxWalSize: number
  checkpointTimeoutS: number
  completionTarget: number
  compression: Compression
  /** -1 = unlimited (the default). */
  maxSlotKeep: number
}

export interface Slot {
  name: string
  active: boolean
  restartLsn: number
  lost: boolean
}

export type CheckpointReason = 'time' | 'wal' | 'immediate'

export type WalLog =
  | { kind: 'ckptStart'; t: number; reason: CheckpointReason }
  | { kind: 'ckptDone'; t: number; buffers: number; added: number; removed: number; recycled: number; distance: number; lsn: number; redo: number }
  | { kind: 'tooFrequent'; t: number; seconds: number }
  | { kind: 'slotLost'; t: number; slot: string; restartLsn: number; over: number }
  | { kind: 'diskFull'; t: number; segno: number }
  | { kind: 'crash'; t: number }
  | { kind: 'recovery'; t: number; redo: number; end: number; seconds: number }
  | { kind: 'slot'; t: number; slot: string; mode: SlotMode }

export type WalFlag = 'fpiSpike' | 'compressed' | 'tooFrequent' | 'timedWhileBusy' | 'slotExtended' | 'slotLost' | 'diskFull' | 'recovered'

export interface WalState {
  t: number
  lsn: number
  redo: number
  lastCheckpointT: number
  /** Pages changed since the REDO point (they need no more full-page images). */
  dirtied: number
  settings: WalSettings
  slot: Slot | null
  /** Segments kept in pg_wal, including recycled ones waiting for reuse. */
  segments: number
  down: false | 'crashed' | 'diskFull'
  stats: { records: number; fpi: number; bytes: number; timed: number; requested: number; buffersWritten: number }
  /** WAL bytes per minute: records vs full-page images. */
  history: { minute: number; records: number; fpi: number; pgWal: number }[]
  log: WalLog[]
  flags: WalFlag[]
}

export const WAL_DEFAULTS: WalSettings = {
  workload: 'light',
  maxWalSize: 1024 * MB,
  checkpointTimeoutS: 300,
  completionTarget: 0.9,
  compression: 'off',
  maxSlotKeep: -1,
}

const START_LSN = 0x2_1a00_0000 + 0x2b40

export function initialWal(): WalState {
  return {
    t: 0,
    lsn: START_LSN,
    redo: START_LSN,
    lastCheckpointT: 0,
    dirtied: 0,
    settings: { ...WAL_DEFAULTS },
    slot: null,
    segments: MIN_WAL / SEGMENT,
    down: false,
    stats: { records: 0, fpi: 0, bytes: 0, timed: 0, requested: 0, buffersWritten: 0 },
    history: [{ minute: 0, records: 0, fpi: 0, pgWal: MIN_WAL }],
    log: [],
    flags: [],
  }
}

const clone = (s: WalState): WalState => structuredClone(s)
function flag(s: WalState, f: WalFlag) {
  if (!s.flags.includes(f)) s.flags.push(f)
}

export const segno = (lsn: number) => Math.floor(lsn / SEGMENT)
/** The WAL written since the REDO point that triggers a "wal" checkpoint. */
export const checkpointDistance = (st: WalSettings) => st.maxWalSize / (1 + st.completionTarget)
/** Oldest LSN pg_wal must keep. */
export const keepFrom = (s: WalState) => (s.slot && !s.slot.lost ? Math.min(s.redo, s.slot.restartLsn) : s.redo)
/** Size of pg_wal on disk. */
export const pgWalBytes = (s: WalState) => s.segments * SEGMENT
export function walStatus(s: WalState): 'reserved' | 'extended' | 'unreserved' | 'lost' | null {
  if (!s.slot) return null
  if (s.slot.lost) return 'lost'
  const behind = s.lsn - s.slot.restartLsn
  if (behind <= s.settings.maxWalSize) return 'reserved'
  if (s.settings.maxSlotKeep >= 0 && behind > s.settings.maxSlotKeep) return 'unreserved'
  return 'extended'
}
export const safeWalSize = (s: WalState) => (s.slot && !s.slot.lost && s.settings.maxSlotKeep >= 0 ? s.settings.maxSlotKeep - (s.lsn - s.slot.restartLsn) : null)

/** Recompute how many segments pg_wal holds: everything needed, plus recycled files up to max_wal_size. */
function resizePgWal(s: WalState, afterCheckpoint: boolean) {
  const needed = segno(s.lsn) - segno(keepFrom(s)) + 1
  const cap = Math.max(MIN_WAL, s.settings.maxWalSize) / SEGMENT
  if (afterCheckpoint) {
    const before = s.segments
    const target = Math.max(needed, Math.min(before, cap), MIN_WAL / SEGMENT)
    s.segments = Math.ceil(target)
    return { removed: Math.max(0, before - s.segments), recycled: Math.max(0, Math.min(before, s.segments) - needed) }
  }
  s.segments = Math.max(s.segments, needed)
  return { removed: 0, recycled: 0 }
}

function checkpoint(s: WalState, reason: CheckpointReason) {
  const prevT = s.lastCheckpointT
  s.log.push({ kind: 'ckptStart', t: s.t, reason })
  if (reason === 'wal' && s.t - prevT < CHECKPOINT_WARNING_S && s.t > 0) {
    s.log.push({ kind: 'tooFrequent', t: s.t, seconds: Math.max(1, s.t - prevT) })
    flag(s, 'tooFrequent')
  }
  if (reason === 'time') {
    s.stats.timed++
    if (s.settings.workload === 'busy') flag(s, 'timedWhileBusy')
  } else s.stats.requested++
  const buffers = Math.min(s.dirtied, 131_072)
  const distance = s.lsn - s.redo
  const segsBefore = s.segments
  s.redo = s.lsn
  s.lastCheckpointT = s.t
  s.dirtied = 0
  s.stats.buffersWritten += buffers
  s.lsn += 120 // the checkpoint record itself
  const { removed, recycled } = resizePgWal(s, true)
  s.log.push({ kind: 'ckptDone', t: s.t, buffers, added: Math.max(0, s.segments - segsBefore), removed, recycled, distance, lsn: s.lsn - 120, redo: s.redo })
}

function step(s: WalState) {
  s.t += STEP_S
  const w = WORKLOADS[s.settings.workload]
  const changes = (w.changesPerMin * STEP_S) / 60
  const firstTouches = Math.round(changes * Math.max(0, 1 - s.dirtied / w.hotPages))
  s.dirtied = Math.min(w.hotPages, s.dirtied + firstTouches)
  const fpiBytes = firstTouches * PAGE * COMPRESSION_RATIO[s.settings.compression]
  const recBytes = changes * RECORD
  s.lsn += Math.round(recBytes + fpiBytes)
  s.stats.records += changes
  s.stats.fpi += firstTouches
  s.stats.bytes += recBytes + fpiBytes
  const m = Math.ceil(s.t / 60)
  const h = s.history[s.history.length - 1]
  if (h.minute === m) {
    h.records += recBytes
    h.fpi += fpiBytes
  } else s.history.push({ minute: m, records: recBytes, fpi: fpiBytes, pgWal: 0 })
  if (s.history.length > 60) s.history.shift()
  if (s.settings.compression !== 'off' && fpiBytes > 0) flag(s, 'compressed')

  if (s.slot && !s.slot.lost && s.slot.active) s.slot.restartLsn = Math.max(s.slot.restartLsn, s.lsn - 2 * MB)

  if (s.t - s.lastCheckpointT >= s.settings.checkpointTimeoutS) checkpoint(s, 'time')
  else if (s.lsn - s.redo >= checkpointDistance(s.settings)) checkpoint(s, 'wal')
  else resizePgWal(s, false)

  // a slot too far behind is invalidated by the checkpointer
  if (s.slot && !s.slot.lost && s.settings.maxSlotKeep >= 0 && s.lsn - s.slot.restartLsn > s.settings.maxSlotKeep) {
    s.log.push({ kind: 'slotLost', t: s.t, slot: s.slot.name, restartLsn: s.slot.restartLsn, over: s.lsn - s.slot.restartLsn - s.settings.maxSlotKeep })
    s.slot.lost = true
    s.slot.active = false
    flag(s, 'slotLost')
    resizePgWal(s, true)
  }
  if (walStatus(s) === 'extended') flag(s, 'slotExtended')

  if (pgWalBytes(s) >= DISK) {
    s.segments = DISK / SEGMENT
    s.down = 'diskFull'
    s.log.push({ kind: 'diskFull', t: s.t, segno: segno(s.lsn) })
    flag(s, 'diskFull')
  }
  s.history[s.history.length - 1].pgWal = pgWalBytes(s)
}

/** The FPI share of the WAL written in the minute after the last checkpoint. */
function checkSpike(s: WalState) {
  const last = s.history[s.history.length - 1]
  if (s.log.some((e) => e.kind === 'ckptDone') && last.fpi > last.records * 2) flag(s, 'fpiSpike')
}

export function tickWal(prev: WalState, seconds: number): WalState {
  if (prev.down) return prev
  const s = clone(prev)
  for (let i = 0; i < seconds / STEP_S && !s.down; i++) {
    step(s)
    checkSpike(s)
  }
  if (s.log.length > 200) s.log = s.log.slice(-200)
  return s
}

export function manualCheckpoint(prev: WalState): WalState {
  if (prev.down) return prev
  const s = clone(prev)
  checkpoint(s, 'immediate')
  return s
}

/** pg_ctl stop -m immediate (or a power cut), then start: replay from the REDO point to the end of WAL. */
export function crashAndRecover(prev: WalState): WalState {
  if (prev.down === 'diskFull') return prev
  const s = clone(prev)
  s.log.push({ kind: 'crash', t: s.t })
  const seconds = Math.max(1, Math.round((s.lsn - s.redo) / REPLAY_BYTES_PER_S))
  s.log.push({ kind: 'recovery', t: s.t, redo: s.redo, end: s.lsn, seconds })
  s.t += seconds
  flag(s, 'recovered')
  // the end-of-recovery checkpoint
  checkpoint(s, 'immediate')
  s.down = false
  return s
}

export function setSlot(prev: WalState, mode: SlotMode): WalState {
  const s = clone(prev)
  if (mode === 'none') {
    s.slot = null
    resizePgWal(s, true)
    if (s.down === 'diskFull' && pgWalBytes(s) < DISK) s.down = false
  } else if (!s.slot || s.slot.lost) s.slot = { name: 'standby1', active: mode === 'active', restartLsn: s.lsn, lost: false }
  else s.slot.active = mode === 'active'
  s.log.push({ kind: 'slot', t: s.t, slot: 'standby1', mode })
  return s
}

export function setWalSettings(prev: WalState, patch: Partial<WalSettings>): WalState {
  const s = clone(prev)
  s.settings = { ...s.settings, ...patch }
  return s
}

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0')
/** LSN text as PG 19 prints it: high 32 bits, slash, low 32 bits zero-padded to 8 hex digits. */
export const lsnText = (lsn: number) => `${hex(Math.floor(lsn / 2 ** 32), 1)}/${hex(lsn % 2 ** 32, 8)}`
/** pg_walfile_name() for timeline 1 and 16 MB segments. */
export const walFileName = (lsn: number) => {
  const seg = segno(lsn)
  const perId = 2 ** 32 / SEGMENT
  return `00000001${hex(Math.floor(seg / perId), 8)}${hex(seg % perId, 8)}`
}
