import { tp } from '../i18n/phrases'
/**
 * MAA orchestrator: one Maximum Availability Architecture deployment made of the EXISTING
 * simulators, plus a small model of the tools that protect against human error.
 *
 *   Primary - Mumbai      2-node RAC   (racSimulator)   ─┐
 *                                                        ├─ Data Guard redo transport (dataGuardSimulator)
 *   Standby - Hyderabad   2-node RAC   (racSimulator)   ─┘
 *   hyd2                  delayed-apply standby (DelayMins), modelled here
 *   Backup & Recovery     RMAN backups, Fast Recovery Area (flashback logs), recycle bin, restore points
 *
 * This file only COORDINATES: node crashes, evictions and instance recovery are decided by
 * racSimulator; redo shipping, lags, failover, FSFO and reinstatement by dataGuardSimulator.
 * The orchestrator decides which one reacts to a failure, moves the users between sites after
 * a role change, and keeps the logical layer (the ORDERS table, the recycle bin, restore
 * points, backups) that RAC and Data Guard replicate faithfully, mistakes included.
 *
 * Pure functions: state in, state out. Timings are SIMPLIFIED for teaching.
 */
import { applyRacAction, createRacState, tick as racTick, type NodeId, type RacState } from './racSimulator'
import {
  applyDgAction,
  createDgState,
  dbByName,
  fmtSec,
  linkOk,
  primaryDb,
  primaryOpen,
  replayDg,
  scnRate,
  standbyDb,
  tick as dgTick,
  type DgState,
} from './dataGuardSimulator'

export type MaaSite = 'mum' | 'hyd'
export type MaaWhere = MaaSite | 'hyd2'
export type MaaTech = 'RAC' | 'Data Guard' | 'Flashback' | 'RMAN'
export type MaaFailure = 'instance' | 'site' | 'corruption' | 'human' | 'maintenance'
export type RecoveryPath = 'flashbackDrop' | 'flashbackDb' | 'rman' | 'delayed'
export type MaaProtection = 'SYNC' | 'ASYNC'

export const MAA_SITES: MaaSite[] = ['mum', 'hyd']
export const MAA_TECHS: MaaTech[] = ['RAC', 'Data Guard', 'Flashback', 'RMAN']
export const MAA_FAILURES: MaaFailure[] = ['instance', 'site', 'corruption', 'human', 'maintenance']
export const SITE_LABEL: Record<MaaSite, string> = { mum: 'Mumbai', hyd: 'Hyderabad' }

/** A logical change in the primary's redo stream (what RAC and Data Guard copy faithfully). */
export interface MaaOp {
  scn: number
  t: number
  kind: 'dml' | 'drop' | 'restore'
  table: string
  rows: number
  purge?: boolean
  note: string
}

export interface MaaBadge {
  failure: MaaFailure
  by: string
  rpo: string
  rto: string
  detail: string
}

export interface MaaRecovery {
  path: RecoveryPath
  ok: boolean
  error: string | null
  commands: string[]
  /** What this path cost (data lost, downtime). */
  tradeOff: string
  /** Rows of other work thrown away (Flashback Database) or missing (delayed copy). */
  lostRows: number
}

export interface MaaEvent {
  t: number
  text: string
  level: 'info' | 'warn' | 'error' | 'ok'
}

export interface MaaState {
  t: number
  rac: Record<MaaSite, RacState>
  dg: DgState
  storageUp: Record<MaaSite, boolean>
  /** Number of application users (client avatars). */
  users: number
  ops: MaaOp[]
  delayed: { enabled: boolean; delayMins: number }
  recycleBin: { enabled: boolean; objects: { name: string; original: string; droppedScn: number; rows: number }[] }
  /** Flashback Database (flashback logging in the Fast Recovery Area) on the primary. */
  flashbackLogging: boolean
  restorePoints: { name: string; scn: number; t: number; guaranteed: boolean }[]
  backups: { valid: boolean; archivedLogsOk: boolean; lastLevel0: string }
  /** Primary was flashed back: SCN and the number of operations thrown away. */
  rewound: { toScn: number; lost: MaaOp[] } | null
  corrupt: { file: number; block: number } | null
  maintenance: { method: 'rolling' | 'standby-first'; patched: NodeId[] } | null
  /** ASYNC at peak load: the WAN carries redo a few seconds behind generation. */
  peakBacklogSec: number
  incident: { failure: MaaFailure; at: number; site: MaaSite; servedAt: number | null; resolved: boolean } | null
  recovery: MaaRecovery | null
  badges: MaaBadge[]
  /** Short headline for the scene (e.g. the "copied the mistake" banner). */
  headline: { text: string; level: 'error' | 'ok' | 'warn' } | null
  events: MaaEvent[]
}

export type MaaAction =
  | { type: 'tick'; seconds: number }
  | { type: 'crashNode'; site: MaaSite; node: NodeId }
  | { type: 'restartNode'; site: MaaSite; node: NodeId }
  | { type: 'siteDisaster'; site: MaaSite }
  | { type: 'restoreSite'; site: MaaSite }
  | { type: 'failover'; to: MaaSite }
  | { type: 'reinstate'; site: MaaSite }
  | { type: 'switchover'; to: MaaSite }
  | { type: 'setProtection'; protection: MaaProtection }
  | { type: 'setFsfo'; on: boolean }
  | { type: 'setRecycleBin'; on: boolean }
  | { type: 'setFlashbackLogging'; on: boolean }
  | { type: 'setBackups'; valid: boolean; archivedLogsOk?: boolean }
  | { type: 'setDelayed'; on: boolean; mins?: number }
  | { type: 'createRestorePoint'; name: string; guaranteed?: boolean }
  | { type: 'dml'; table: string; rows: number; note: string }
  | { type: 'dropTable'; table: string; purge?: boolean }
  | { type: 'recover'; path: RecoveryPath }
  | { type: 'corruptBlock' }
  | { type: 'repairBlock'; tech: MaaTech }
  | { type: 'rollingPatch'; tech: MaaTech }
  | { type: 'headline'; text: string | null; level?: 'error' | 'ok' | 'warn' }

export interface MaaResult {
  state: MaaState
  error: string | null
  message: string | null
}

// ─────────────────────────────── constants (teaching values) ───────────────────────────────

/** ORDERS rows before the scenario starts. */
export const ORDERS_BASE_ROWS = 125_400
export const DEFAULT_DELAY_MINS = 60
export const PEAK_BACKLOG_SEC = 3
const USERS = 8
/** Wall clock of simulated second 0 (10:00:00). */
const CLOCK_BASE = 10 * 3600

export function clock(t: number): string {
  const s = Math.max(0, Math.round(CLOCK_BASE + t))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
}

export interface MaaInit {
  protection?: MaaProtection
  fsfo?: boolean
  recycleBin?: boolean
  flashbackLogging?: boolean
  backupsValid?: boolean
  delayMins?: number
}

export function createMaaState(init: MaaInit = {}): MaaState {
  let dg = createDgState({ mode: init.protection === 'ASYNC' ? 'MaxPerformance' : 'MaxAvailability', latencyMs: 8, txPerSec: 40, flashback: true })
  // Active Data Guard: the standby is open read-only with apply (real-time query, block repair).
  dg = replayDg(dg, [{ type: 'openReadOnly' }])
  if (init.fsfo) dg = replayDg(dg, [{ type: 'setObserver', on: true }, { type: 'setFsfo', on: true }])
  dg = { ...dg, events: [] }
  let mum = createRacState({ nodes: 2, workload: 'own', txPerSec: 200 })
  mum = applyRacAction(mum, { type: 'addClients', count: USERS / 2, service: 'OLTP' }).state
  mum = applyRacAction(mum, { type: 'addClients', count: USERS / 2, service: 'REPORTS' }).state
  mum = { ...mum, events: [] }
  // The standby cluster runs both instances (mounted / read-only) but no PRIMARY-role services.
  const hyd = createRacState({ nodes: 2, workload: 'idle' })
  hyd.services = hyd.services.map((v) => ({ ...v, running: [] }))
  return {
    t: 0,
    rac: { mum, hyd },
    dg,
    storageUp: { mum: true, hyd: true },
    users: USERS,
    ops: [],
    delayed: { enabled: (init.delayMins ?? DEFAULT_DELAY_MINS) > 0, delayMins: init.delayMins ?? DEFAULT_DELAY_MINS },
    recycleBin: { enabled: init.recycleBin ?? true, objects: [] },
    flashbackLogging: init.flashbackLogging ?? true,
    restorePoints: [],
    backups: { valid: init.backupsValid ?? true, archivedLogsOk: true, lastLevel0: 'Sunday 01:00 (level 0) + daily level 1' },
    rewound: null,
    corrupt: null,
    maintenance: null,
    peakBacklogSec: PEAK_BACKLOG_SEC,
    incident: null,
    recovery: null,
    badges: [],
    headline: null,
    events: [],
  }
}

// ─────────────────────────────── derived values ───────────────────────────────

/** Site of the current primary database (undefined if none). */
export function primarySite(s: MaaState): MaaSite | undefined {
  return primaryDb(s.dg)?.name as MaaSite | undefined
}
export function standbySite(s: MaaState): MaaSite | undefined {
  return standbyDb(s.dg)?.name as MaaSite | undefined
}
export const protectionOf = (s: MaaState): MaaProtection => (s.dg.transport === 'SYNC' ? 'SYNC' : 'ASYNC')

/** Instances of the RAC database that are open at a site. */
export function openInstances(s: MaaState, site: MaaSite): number {
  return s.rac[site].nodes.filter((n) => n.state === 'UP' && n.powered).length
}

/** Is the primary database open for users? */
export function serviceUp(s: MaaState): boolean {
  const p = primarySite(s)
  return !!p && primaryOpen(s.dg) && openInstances(s, p) > 0
}

export type UserState = 'ok' | 'moved' | 'lost'
/** One entry per user avatar: where it is connected and whether it is working. */
export function maaUsers(s: MaaState): { id: number; site: MaaSite; node: NodeId; state: UserState }[] {
  const p = primarySite(s)
  const open = serviceUp(s)
  const site: MaaSite = p && s.rac[p].sessions.length ? p : s.rac.mum.sessions.length ? 'mum' : 'hyd'
  const sessions = s.rac[site].sessions
  return Array.from({ length: s.users }, (_, i) => {
    const x = sessions[i]
    if (!x) return { id: i, site, node: 1 as NodeId, state: 'lost' as UserState }
    const state: UserState = !open ? 'lost' : x.status === 'ACTIVE' ? 'ok' : x.status === 'FAILED OVER' ? 'moved' : 'lost'
    return { id: i, site, node: x.node, state }
  })
}

/** The ORDERS table as one database sees it (null = that database is not reachable). */
export function ordersAt(s: MaaState, where: MaaWhere): { present: boolean; rows: number } | null {
  let ops: MaaOp[]
  if (where === 'hyd2') {
    if (!s.delayed.enabled || !s.storageUp.hyd) return null
    const cutoff = s.t - s.delayed.delayMins * 60
    ops = s.ops.filter((o) => o.t <= cutoff && o.scn <= s.dg.receivedScn)
  } else {
    const db = dbByName(s.dg, where)
    if (!db || !db.siteUp || db.needsReinstate || !s.storageUp[where]) return null
    ops = db.role === 'PRIMARY' ? s.ops : s.ops.filter((o) => o.scn <= s.dg.appliedScn)
  }
  return foldOrders(ops)
}

function foldOrders(ops: MaaOp[]): { present: boolean; rows: number } {
  let present = true
  let rows = ORDERS_BASE_ROWS
  for (const o of ops) {
    if (o.table !== 'ORDERS') continue
    if (o.kind === 'drop') present = false
    else if (o.kind === 'restore') {
      present = true
      rows = o.rows
    } else if (present) rows += o.rows
  }
  return { present, rows }
}

/** The DROP that is waiting to be undone (the last drop of ORDERS, if the table is gone on the primary). */
export function pendingDrop(s: MaaState): MaaOp | undefined {
  const p = primarySite(s)
  if (!p || ordersAt(s, p)?.present !== false) return undefined
  return [...s.ops].reverse().find((o) => o.kind === 'drop' && o.table === 'ORDERS')
}

/** Data the current incident would cost: redo the standby has not received yet. */
export function currentRpoSec(s: MaaState): number {
  if (s.dg.lastFailover && primarySite(s) === s.dg.lastFailover.to) return s.dg.lastFailover.lostSec
  if (s.dg.disaster) return s.dg.disaster.lostSec
  return Math.max(0, (s.dg.primaryScn - s.dg.receivedScn) / scnRate(s.dg))
}

export function applyLagSecMaa(s: MaaState): number {
  if (!standbyDb(s.dg)) return 0
  return Math.max(0, (s.dg.primaryScn - s.dg.appliedScn) / scnRate(s.dg))
}

// ─────────────────────────────── helpers ───────────────────────────────

const clone = (s: MaaState): MaaState => ({
  ...s,
  storageUp: { ...s.storageUp },
  ops: [...s.ops],
  delayed: { ...s.delayed },
  recycleBin: { ...s.recycleBin, objects: [...s.recycleBin.objects] },
  restorePoints: [...s.restorePoints],
  backups: { ...s.backups },
  rac: { ...s.rac },
  badges: [...s.badges],
  incident: s.incident ? { ...s.incident } : null,
  events: s.events.slice(-80),
})
const log = (s: MaaState, text: string, level: MaaEvent['level'] = 'info') => s.events.push({ t: Math.round(s.t * 10) / 10, text: tp(text), level })
const ok = (state: MaaState, message: string | null = null): MaaResult => ({ state, error: null, message: tp(message) })
const fail = (state: MaaState, error: string): MaaResult => ({ state, error: tp(error), message: null })
const sql = (t: string) => `SQL> ${t}`

/** Put the users on the new primary site: role-based services start there; clients reconnect through its SCAN. */
function moveUsers(s: MaaState, to: MaaSite) {
  const from: MaaSite = to === 'mum' ? 'hyd' : 'mum'
  const src = { ...s.rac[from], sessions: [], services: s.rac[from].services.map((v) => ({ ...v, running: [] })) }
  let dst: RacState = { ...s.rac[to], services: s.rac[to].services.map((v) => ({ ...v, running: v.preferred.filter((x) => s.rac[to].nodes.some((n) => n.id === x && n.state === 'UP')) })) }
  // A preferred instance that is down: the service starts on an available one.
  dst.services = dst.services.map((v) => (v.running.length ? v : { ...v, running: v.available.filter((x) => dst.nodes.some((n) => n.id === x && n.state === 'UP')) }))
  dst = { ...dst, sessions: [] }
  dst = applyRacAction(dst, { type: 'addClients', count: s.users / 2, service: 'OLTP' }).state
  dst = applyRacAction(dst, { type: 'addClients', count: s.users / 2, service: 'REPORTS' }).state
  s.rac = { ...s.rac, [from]: src, [to]: { ...dst, workload: 'own' } } as Record<MaaSite, RacState>
  s.rac[from] = { ...s.rac[from], workload: 'idle' }
  log(s, `Role-based services OLTP and REPORTS started on ${SITE_LABEL[to]} (PRIMARY role). FAN tells the clients; they reconnect through ${SITE_LABEL[to]}'s SCAN (the connect string lists both SCAN names).`, 'ok')
}

function addOp(s: MaaState, op: Omit<MaaOp, 'scn' | 't'>): MaaOp {
  s.dg = applyDgAction(s.dg, { type: 'generate', scn: 3 }).state
  const full: MaaOp = { ...op, scn: s.dg.primaryScn, t: s.t }
  s.ops.push(full)
  return full
}

// ─────────────────────────────── time ───────────────────────────────

export function tickMaa(state: MaaState, seconds: number): MaaState {
  let s = clone(state)
  let left = seconds
  while (left > 1e-9) {
    const dt = Math.min(1, left)
    s = step(s, dt)
    left -= dt
  }
  return s
}

function step(s: MaaState, dt: number): MaaState {
  s.t += dt
  const before = primarySite(s)
  // RAC: each cluster decides on its own (heartbeats, eviction, VIPs, instance recovery).
  s.rac = { mum: racTick(s.rac.mum, dt), hyd: racTick(s.rac.hyd, dt) }

  // The whole primary database is unavailable (no open instance at its site): this is what
  // Data Guard and the FSFO observer react to. One surviving RAC instance is enough to stay put.
  const p = primarySite(s)
  if (p && primaryOpen(s.dg) && openInstances(s, p) === 0 && s.rac[p].nodes.every((n) => n.state !== 'STARTING')) {
    s.dg = applyDgAction(s.dg, { type: 'disaster' }).state
    log(s, `No instance of the primary database is open in ${SITE_LABEL[p]}: Data Guard now sees the primary as lost.`, 'error')
  }

  // Data Guard: redo transport, apply, observer / FSFO.
  const prevReceived = s.dg.receivedScn
  s.dg = dgTick(s.dg, dt)
  if (s.dg.transport === 'ASYNC' && linkOk(s.dg) && s.peakBacklogSec > 0) {
    const cap = s.dg.primaryScn - scnRate(s.dg) * s.peakBacklogSec
    const received = Math.max(prevReceived, Math.min(s.dg.receivedScn, cap))
    s.dg = { ...s.dg, receivedScn: received, appliedScn: Math.min(s.dg.appliedScn, received) }
  }
  s.dg = { ...s.dg, events: s.dg.events.slice(-60) }

  // A role change (FSFO, or the observer's automatic actions) moves the users.
  const after = primarySite(s)
  if (after && after !== before && s.dg.lastFailover && s.dg.lastFailover.to === after) afterFailover(s, after, true)

  // Chapter 1: an instance failure is resolved by RAC alone.
  const inc = s.incident
  if (inc && inc.failure === 'instance' && !inc.resolved) {
    const sessions = s.rac[inc.site].sessions
    if (inc.servedAt === null && sessions.length && sessions.every((x) => x.status === 'ACTIVE' || x.status === 'FAILED OVER')) inc.servedAt = s.t
    const r = s.rac[inc.site].recovery
    if (inc.servedAt !== null && r && r.phase === 'done') {
      inc.resolved = true
      const rto = inc.servedAt - inc.at
      s.badges.push({
        failure: 'instance',
        by: 'RAC',
        rpo: '0 (no committed data lost)',
        rto: `${Math.round(rto)} s for orcl${r.failed}'s users; 0 for the others`,
        detail: `orcl${r.by}'s SMON recovered orcl${r.failed} from redo thread ${r.thread}. Data Guard did nothing: no failover was needed.`,
      })
      log(s, `Saved by RAC: orcl${r.failed}'s users reconnected to orcl${r.by} in ${Math.round(rto)} s and instance recovery finished. The standby kept applying redo; no failover.`, 'ok')
    }
  }
  return s
}

function afterFailover(s: MaaState, to: MaaSite, automatic: boolean) {
  moveUsers(s, to)
  const fo = s.dg.lastFailover
  if (!fo) return
  const rto = (fo.rtoSec ?? 0) + 5
  s.badges.push({
    failure: 'site',
    by: 'Data Guard',
    rpo: fo.lostSec < 0.001 ? '0 (SYNC: every commit was on the standby)' : `${fmtSec(fo.lostSec)} of commits (ASYNC)`,
    rto: `${fmtSec(rto)} (${automatic ? 'Fast-Start Failover' : 'manual FAILOVER'} + reconnect)`,
    detail: `${SITE_LABEL[to]} became the primary. RAC could not help: the whole Mumbai cluster and its storage were gone.`,
  })
  if (s.incident && s.incident.failure === 'site') s.incident.resolved = true
  log(s, `Saved by Data Guard: ${SITE_LABEL[to]} is now the primary. Data lost: ${fo.lostSec < 0.001 ? 'none' : fmtSec(fo.lostSec)}.`, fo.lostSec < 0.001 ? 'ok' : 'warn')
}

// ─────────────────────────────── actions ───────────────────────────────

export function applyMaaAction(state: MaaState, a: MaaAction): MaaResult {
  if (a.type === 'tick') return ok(tickMaa(state, a.seconds))
  const s = clone(state)
  switch (a.type) {
    case 'crashNode': {
      const r = applyRacAction(s.rac[a.site], { type: 'killNode', node: a.node })
      if (r.error) return fail(s, r.error)
      s.rac = { ...s.rac, [a.site]: r.state }
      s.incident = { failure: 'instance', at: s.t, site: a.site, servedAt: null, resolved: false }
      log(s, `${SITE_LABEL[a.site]} node${a.node} crashed (power loss): instance orcl${a.node} is gone. RAC handles it; Data Guard only acts if the WHOLE primary database is lost.`, 'error')
      return ok(s)
    }
    case 'restartNode': {
      const r = applyRacAction(s.rac[a.site], { type: 'restartNode', node: a.node })
      if (r.error) return fail(s, r.error)
      s.rac = { ...s.rac, [a.site]: r.state }
      log(s, `${SITE_LABEL[a.site]} node${a.node} repaired and powered on: it rejoins the cluster.`, 'info')
      return ok(s)
    }
    case 'siteDisaster': {
      if (!s.storageUp[a.site]) return fail(s, `${SITE_LABEL[a.site]} is already down.`)
      let rac = s.rac[a.site]
      for (const n of rac.nodes) if (n.powered) rac = applyRacAction(rac, { type: 'killNode', node: n.id }).state
      s.rac = { ...s.rac, [a.site]: rac }
      s.storageUp[a.site] = false
      const db = dbByName(s.dg, a.site)
      if (db?.role === 'PRIMARY') s.dg = applyDgAction(s.dg, { type: 'disaster' }).state
      else if (db) s.dg = { ...s.dg, dbs: s.dg.dbs.map((d) => (d.name === a.site ? { ...d, siteUp: false, openMode: 'DOWN' as const } : d)) }
      s.incident = { failure: 'site', at: s.t, site: a.site, servedAt: null, resolved: false }
      log(s, `DISASTER in ${SITE_LABEL[a.site]} (simulated flood / fire): both RAC nodes AND the shared ASM storage are gone. RAC cannot help: there is no surviving node to recover from.`, 'error')
      return ok(s)
    }
    case 'restoreSite': {
      if (s.storageUp[a.site]) return fail(s, `${SITE_LABEL[a.site]} is already up.`)
      s.storageUp[a.site] = true
      s.dg = applyDgAction(s.dg, { type: 'restoreSite', name: a.site }).state
      let rac = s.rac[a.site]
      for (const n of rac.nodes) if (!n.powered) rac = applyRacAction(rac, { type: 'restartNode', node: n.id }).state
      s.rac = { ...s.rac, [a.site]: { ...rac, sessions: [] } }
      log(s, `${SITE_LABEL[a.site]} rebuilt: power, servers and storage are back. The old primary must be reinstated before it can be a standby.`, 'info')
      return ok(s)
    }
    case 'failover': {
      const r = applyDgAction(s.dg, { type: 'failover', to: a.to })
      if (r.error) return fail(s, r.error)
      s.dg = r.state
      afterFailover(s, a.to, false)
      return ok(s, r.message)
    }
    case 'reinstate': {
      const r = applyDgAction(s.dg, { type: 'reinstate', name: a.site })
      if (r.error) return fail(s, r.error)
      s.dg = r.state
      return ok(s, r.message)
    }
    case 'switchover': {
      const r = applyDgAction(s.dg, { type: 'switchover', to: a.to })
      if (r.error) return fail(s, r.error)
      s.dg = r.state
      const other: MaaSite = a.to === 'mum' ? 'hyd' : 'mum'
      if (dbByName(s.dg, other)?.role === 'PHYSICAL STANDBY') s.dg = replayDg(s.dg, [{ type: 'openReadOnly' }])
      moveUsers(s, a.to)
      log(s, `Switchover: ${SITE_LABEL[a.to]} is the primary again, no data lost.`, 'ok')
      return ok(s, r.message)
    }
    case 'setProtection': {
      const mode = a.protection === 'SYNC' ? 'MaxAvailability' : 'MaxPerformance'
      const r = applyDgAction(s.dg, { type: 'setProtection', mode })
      if (r.error) return fail(s, r.error)
      s.dg = r.state
      return ok(s)
    }
    case 'setFsfo': {
      s.dg = replayDg(s.dg, a.on ? [{ type: 'setObserver', on: true }, { type: 'setFsfo', on: true }] : [{ type: 'setFsfo', on: false }, { type: 'setObserver', on: false }])
      return ok(s)
    }
    case 'setRecycleBin':
      s.recycleBin.enabled = a.on
      log(s, `RECYCLEBIN=${a.on ? 'ON' : 'OFF'}.`)
      return ok(s)
    case 'setFlashbackLogging':
      s.flashbackLogging = a.on
      log(s, `Flashback Database ${a.on ? 'ON (flashback logs in the Fast Recovery Area)' : 'OFF'}.`)
      return ok(s)
    case 'setBackups':
      s.backups.valid = a.valid
      if (a.archivedLogsOk !== undefined) s.backups.archivedLogsOk = a.archivedLogsOk
      return ok(s)
    case 'setDelayed':
      s.delayed = { enabled: a.on, delayMins: a.mins ?? s.delayed.delayMins }
      return ok(s)
    case 'createRestorePoint': {
      s.dg = applyDgAction(s.dg, { type: 'generate', scn: 3 }).state
      if (a.guaranteed && !s.flashbackLogging) log(s, 'Guaranteed restore point created without flashback logging: you can only flash back to exactly this point.', 'info')
      s.restorePoints.push({ name: a.name.toUpperCase(), scn: s.dg.primaryScn, t: s.t, guaranteed: !!a.guaranteed })
      log(s, `Restore point ${a.name.toUpperCase()} created at SCN ${Math.round(s.dg.primaryScn)} (${clock(s.t)}).`, 'ok')
      return ok(s)
    }
    case 'dml': {
      if (!serviceUp(s)) return fail(s, 'ORA-01034: ORACLE not available')
      addOp(s, { kind: 'dml', table: a.table.toUpperCase(), rows: a.rows, note: a.note })
      log(s, `${clock(s.t)} ${a.note} (${a.rows} rows) committed.`)
      return ok(s)
    }
    case 'dropTable': {
      const p = primarySite(s)
      if (!p || !serviceUp(s)) return fail(s, 'ORA-01034: ORACLE not available')
      const now = ordersAt(s, p)
      if (a.table.toUpperCase() === 'ORDERS' && !now?.present) return fail(s, 'ORA-00942: table or view does not exist')
      const op = addOp(s, { kind: 'drop', table: a.table.toUpperCase(), rows: now?.rows ?? 0, purge: !!a.purge, note: `DROP TABLE ${a.table.toLowerCase()}${a.purge ? ' PURGE' : ''}` })
      if (s.recycleBin.enabled && !a.purge)
        s.recycleBin.objects.push({ name: `BIN$x3Lq9eTmQyWZ1M8==$0`, original: op.table, droppedScn: op.scn, rows: op.rows })
      s.incident = { failure: 'human', at: s.t, site: p, servedAt: null, resolved: false }
      s.recovery = null
      log(s, `${clock(s.t)} A user ran DROP TABLE ${a.table.toLowerCase()}${a.purge ? ' PURGE' : ''}; on the primary. ${s.recycleBin.enabled && !a.purge ? 'The table went to the recycle bin.' : 'The table is NOT in the recycle bin.'}`, 'error')
      return ok(s)
    }
    case 'recover':
      return recover(s, a.path)
    case 'corruptBlock': {
      s.corrupt = { file: 7, block: 1234 }
      s.incident = { failure: 'corruption', at: s.t, site: primarySite(s) ?? 'mum', servedAt: null, resolved: false }
      log(s, 'ORA-01578: ORACLE data block corrupted (file # 7, block # 1234) — a bad write on the shared storage. Every RAC instance reads the same bad block.', 'error')
      return ok(s)
    }
    case 'repairBlock': {
      if (!s.corrupt) return fail(s, 'No corrupt block.')
      if (a.tech === 'Data Guard') {
        const sb = standbyDb(s.dg)
        if (!sb || !sb.siteUp) return fail(s, 'No standby is available to supply a good copy of the block.')
        log(s, 'Automatic Block Media Repair: the primary fetched a good copy of block 1234 from the Active Data Guard standby. Users never saw the error again.', 'ok')
      } else if (a.tech === 'RMAN') {
        if (!s.backups.valid) return fail(s, 'RMAN-06023: no backup or copy of datafile 7 found to restore')
        log(s, 'RMAN> RECOVER DATAFILE 7 BLOCK 1234; restored the block from backup and applied redo. The rest of the file stayed online.', 'ok')
      } else return fail(s, `${a.tech} cannot repair a physically corrupt block.`)
      s.corrupt = null
      s.badges.push({ failure: 'corruption', by: a.tech, rpo: '0', rto: 'seconds (only the bad block is repaired)', detail: a.tech === 'Data Guard' ? 'Automatic Block Media Repair from the standby.' : 'RMAN block media recovery.' })
      if (s.incident) s.incident.resolved = true
      return ok(s)
    }
    case 'rollingPatch': {
      if (a.tech === 'RAC') {
        s.maintenance = { method: 'rolling', patched: [1, 2] }
        log(s, 'Rolling patch: services drained from node1, node1 patched and restarted, then the same for node2. Users stayed connected to the other instance the whole time.', 'ok')
      } else if (a.tech === 'Data Guard') {
        s.maintenance = { method: 'standby-first', patched: [1, 2] }
        log(s, 'Standby-First Patch Apply: Hyderabad patched first while Mumbai served users, then a switchover (about a minute of downtime), then Mumbai patched.', 'ok')
      } else return fail(s, `${a.tech} does not keep users online during patching.`)
      s.badges.push({ failure: 'maintenance', by: a.tech, rpo: '0', rto: a.tech === 'RAC' ? '0 (rolling)' : 'about 1 min (switchover)', detail: s.events[s.events.length - 1].text })
      return ok(s)
    }
    case 'headline':
      s.headline = a.text ? { text: a.text, level: a.level ?? 'error' } : null
      return ok(s)
  }
}

/** Undo the DROP with one of the four recovery paths. */
function recover(s: MaaState, path: RecoveryPath): MaaResult {
  const drop = pendingDrop(s)
  const p = primarySite(s)
  if (!drop || !p) return fail(s, 'ORDERS is not missing: nothing to recover.')
  const rowsAtDrop = drop.rows
  const done = (r: Omit<MaaRecovery, 'path' | 'ok' | 'error'>, by: string) => {
    s.recovery = { path, ok: true, error: null, ...r }
    s.badges.push({ failure: 'human', by, rpo: r.lostRows ? `${r.lostRows.toLocaleString('en-US')} rows of other work` : '0', rto: RTO_TEXT[path], detail: r.tradeOff })
    if (s.incident) s.incident.resolved = true
    s.headline = { text: `ORDERS is back: saved by ${by}`, level: 'ok' }
    log(s, `Saved by ${by}: ORDERS is back on the primary; the standby gets it through redo.`, 'ok')
    return ok(s)
  }
  const failWith = (error: string, commands: string[]) => {
    s.recovery = { path, ok: false, error, commands, tradeOff: '', lostRows: 0 }
    log(s, error, 'error')
    return { state: s, error, message: null }
  }

  if (path === 'flashbackDrop') {
    const commands = [sql("SELECT object_name, original_name, droptime FROM user_recyclebin;"), sql('FLASHBACK TABLE orders TO BEFORE DROP;')]
    if (!s.recycleBin.enabled) return failWith('ORA-38305: object not in RECYCLE BIN (RECYCLEBIN was OFF when the table was dropped)', commands)
    const obj = s.recycleBin.objects.find((o) => o.original === 'ORDERS')
    if (!obj) return failWith('ORA-38305: object not in RECYCLE BIN (the table was dropped with PURGE, so it skipped the recycle bin)', commands)
    s.recycleBin.objects = s.recycleBin.objects.filter((o) => o !== obj)
    addOp(s, { kind: 'restore', table: 'ORDERS', rows: obj.rows, note: 'FLASHBACK TABLE orders TO BEFORE DROP' })
    return done(
      {
        commands,
        lostRows: 0,
        tradeOff: 'Nothing lost and no downtime: the table comes back with all its rows in seconds. Indexes and triggers keep their BIN$ names until you rename them; foreign keys that referenced other tables are not restored.',
      },
      'Flashback Drop',
    )
  }
  if (path === 'flashbackDb') {
    const rp = [...s.restorePoints].reverse().find((r) => r.scn < drop.scn)
    const target = rp ? rp.scn : drop.scn - 1
    const commands = [
      '$ srvctl stop database -db mum',
      sql('STARTUP MOUNT'),
      sql(rp ? `FLASHBACK DATABASE TO RESTORE POINT ${rp.name};` : `FLASHBACK DATABASE TO SCN ${Math.round(target)};`),
      sql('ALTER DATABASE OPEN RESETLOGS;'),
      '$ srvctl start database -db mum',
    ]
    if (!s.flashbackLogging && !rp?.guaranteed) return failWith('ORA-38726: Flashback Database logging is not on. (It must be enabled BEFORE the mistake: ALTER DATABASE FLASHBACK ON.)', commands)
    const lost = s.ops.filter((o) => o.scn > target && o.kind === 'dml')
    const lostRows = lost.reduce((n, o) => n + o.rows, 0)
    s.ops = s.ops.filter((o) => o.scn <= target)
    s.rewound = { toScn: target, lost }
    return done(
      {
        commands,
        lostRows,
        tradeOff: `The WHOLE database went back to ${rp ? `restore point ${rp.name} (${clock(rp.t)})` : `SCN ${Math.round(target)}`}: ${lost.length ? lost.map((o) => `${o.note} (${o.rows} rows)`).join(', ') : 'no other work'} ${lost.length ? 'are lost too' : 'was lost'}. Every instance is down during the flashback (minutes); the standby follows the new incarnation (19c+ flashes it back automatically).`,
      },
      'Flashback Database',
    )
  }
  if (path === 'rman') {
    const until = clock(drop.t - 1)
    const commands = [
      `RMAN> RECOVER TABLE sales.orders UNTIL TIME "TO_DATE('${until}','HH24:MI:SS')" AUXILIARY DESTINATION '/u01/aux' REMAP TABLE sales.orders:orders_rec;`,
      sql('-- check ORDERS_REC, then rename it (or omit REMAP TABLE to import as ORDERS)'),
    ]
    if (!s.backups.valid) return failWith('RMAN-06023: no backup or copy of datafile 7 found to restore (RMAN needs a valid backup taken before the mistake)', commands)
    if (!s.backups.archivedLogsOk) return failWith('RMAN-06054: media recovery requesting unknown archived log (every archived log from the backup to the UNTIL TIME is needed)', commands)
    addOp(s, { kind: 'restore', table: 'ORDERS', rows: rowsAtDrop, note: 'RMAN RECOVER TABLE orders' })
    return done(
      {
        commands,
        lostRows: 0,
        tradeOff: `Only ORDERS goes back to ${until}; the rest of the database is untouched and stays open. Slower: RMAN restores SYSTEM, SYSAUX, UNDO and the table's tablespace into a temporary auxiliary instance, then imports the table with Data Pump (tens of minutes or more).`,
      },
      'RMAN',
    )
  }
  // Delayed-apply standby.
  const commands = [
    "DGMGRL> EDIT DATABASE hyd2 SET STATE='APPLY-OFF';",
    sql('-- on hyd2: ALTER DATABASE OPEN READ ONLY;'),
    '$ impdp system NETWORK_LINK=hyd2_link TABLES=sales.orders',
    "DGMGRL> EDIT DATABASE hyd2 SET STATE='APPLY-ON';",
  ]
  if (!s.delayed.enabled) return failWith('No delayed standby is configured (DelayMins = 0): every standby has already applied the DROP.', commands)
  const copy = ordersAt(s, 'hyd2')
  if (!copy?.present) return failWith(`Too late: hyd2 has already applied the DROP (it was more than ${s.delayed.delayMins} minutes ago).`, commands)
  addOp(s, { kind: 'restore', table: 'ORDERS', rows: copy.rows, note: 'Data Pump import of ORDERS from hyd2' })
  const missing = Math.max(0, rowsAtDrop - copy.rows)
  return done(
    {
      commands,
      lostRows: missing,
      tradeOff: `hyd2 is ${s.delayed.delayMins} minutes behind, so it still had ORDERS. The copy is as of about ${clock(s.t - s.delayed.delayMins * 60)}: ${missing ? `${missing.toLocaleString('en-US')} orders entered after that are missing and must be re-entered (or mined from redo with LogMiner)` : 'no recent orders are missing'}. No downtime on the primary.`,
    },
    'a delayed standby (Data Guard DelayMins)',
  )
}

const RTO_TEXT: Record<RecoveryPath, string> = {
  flashbackDrop: 'seconds',
  flashbackDb: 'minutes, with a full outage',
  rman: 'tens of minutes (auxiliary instance)',
  delayed: 'minutes (Data Pump over a DB link)',
}

/** Apply actions one after the other, ignoring errors (used to build Learn steps). */
export function replayMaa(state: MaaState, actions: MaaAction[]): MaaState {
  return actions.reduce((st, a) => applyMaaAction(st, a).state, state)
}

// ─────────────────────────────── the MAA matrix ───────────────────────────────

export type Verdict = 'yes' | 'no' | 'partial'
export interface MatrixCell {
  verdict: Verdict
  reason: string
}

export const FAILURE_LABEL: Record<MaaFailure, string> = {
  instance: 'Instance / server crash',
  site: 'Site disaster',
  corruption: 'Storage corruption',
  human: 'Human error (DROP TABLE)',
  maintenance: 'Planned maintenance',
}

/** Which chapter replays each failure (undefined = explained only). */
export const FAILURE_CHAPTER: Partial<Record<MaaFailure, 1 | 2 | 3>> = { instance: 1, site: 2, human: 3 }

export const MAA_MATRIX: Record<MaaFailure, Record<MaaTech, MatrixCell>> = {
  instance: {
    RAC: { verdict: 'yes', reason: 'A surviving instance recovers the failed one from its redo thread; users reconnect in seconds.' },
    'Data Guard': { verdict: 'partial', reason: 'It could fail over, but that moves the whole database in minutes. With RAC it is not needed.' },
    Flashback: { verdict: 'no', reason: 'Nothing to rewind: no data was damaged.' },
    RMAN: { verdict: 'no', reason: 'The files are fine; restoring backups would only add downtime.' },
  },
  site: {
    RAC: { verdict: 'no', reason: 'All nodes and the shared storage are in the same site: the whole cluster is gone.' },
    'Data Guard': { verdict: 'yes', reason: 'The standby in another region becomes primary: RPO 0 with SYNC, RTO minutes (less with FSFO).' },
    Flashback: { verdict: 'no', reason: 'The flashback logs were in the lost site\'s Fast Recovery Area.' },
    RMAN: { verdict: 'partial', reason: 'Off-site backups can rebuild the database, but RTO is hours and recent redo may be lost.' },
  },
  corruption: {
    RAC: { verdict: 'no', reason: 'Every instance reads the same shared disks, so all of them hit ORA-01578.' },
    'Data Guard': { verdict: 'yes', reason: 'A separate physical copy: Active Data Guard repairs the block automatically (ABMR), or you fail over.' },
    Flashback: { verdict: 'no', reason: 'Flashback rewinds logical changes; it cannot repair a physically bad block.' },
    RMAN: { verdict: 'yes', reason: 'Block media recovery (RECOVER … BLOCK) restores just the bad block from backup plus redo.' },
  },
  human: {
    RAC: { verdict: 'no', reason: 'Both instances open the same database: the table is gone everywhere at once.' },
    'Data Guard': { verdict: 'partial', reason: 'Redo Apply replays the DROP on the standby; only a delayed-apply standby (DelayMins) still has it.' },
    Flashback: { verdict: 'yes', reason: 'FLASHBACK TABLE … TO BEFORE DROP, or FLASHBACK DATABASE to a point before the mistake.' },
    RMAN: { verdict: 'yes', reason: 'RECOVER TABLE … UNTIL TIME (12c+) or point-in-time recovery from backups.' },
  },
  maintenance: {
    RAC: { verdict: 'yes', reason: 'Rolling patching: one node at a time while the other serves users.' },
    'Data Guard': { verdict: 'yes', reason: 'Standby-First Patch Apply or a rolling upgrade, then a switchover: about a minute of downtime.' },
    Flashback: { verdict: 'partial', reason: 'A guaranteed restore point lets you undo a failed upgrade, but it does not keep users online.' },
    RMAN: { verdict: 'no', reason: 'A backup before maintenance is a safety net; it does not keep users online.' },
  },
}

export const isRightTech = (f: MaaFailure, tech: MaaTech) => MAA_MATRIX[f][tech].verdict === 'yes'

// ─────────────────────────────── challenge mode ───────────────────────────────

/** A healthy deployment with a few minutes of history (restore point, some work). */
export function challengeBase(): MaaState {
  return replayMaa(createMaaState({ protection: 'SYNC' }), [
    { type: 'tick', seconds: 2 },
    { type: 'createRestorePoint', name: 'before_batch' },
    { type: 'dml', table: 'ORDERS', rows: 60, note: 'INSERT INTO orders' },
    { type: 'tick', seconds: 2 },
  ])
}

/** The failure, without labels: the scene shows the symptoms only. */
export function challengeWorld(f: MaaFailure): MaaState {
  const base = challengeBase()
  switch (f) {
    case 'instance':
      return replayMaa(base, [{ type: 'crashNode', site: 'mum', node: 1 }, { type: 'tick', seconds: 3 }])
    case 'site':
      return replayMaa(base, [{ type: 'siteDisaster', site: 'mum' }, { type: 'tick', seconds: 3 }])
    case 'corruption':
      return replayMaa(base, [{ type: 'corruptBlock' }, { type: 'tick', seconds: 1 }])
    case 'human':
      return replayMaa(base, [{ type: 'dropTable', table: 'orders' }, { type: 'tick', seconds: 5 }])
    case 'maintenance':
      return replayMaa(base, [{ type: 'headline', text: 'Release Update 19.24 must be applied this week. Users must stay online.', level: 'warn' }])
  }
}

/** What happens when the student picks a technology for the failure. */
export function challengeAnswer(world: MaaState, f: MaaFailure, tech: MaaTech): { right: boolean; reason: string; world: MaaState } {
  const cell = MAA_MATRIX[f][tech]
  if (cell.verdict !== 'yes') return { right: false, reason: `This won't help because: ${cell.reason}`, world }
  let w = world
  switch (f) {
    case 'instance':
      w = replayMaa(w, [{ type: 'tick', seconds: 45 }])
      break
    case 'site':
      w = replayMaa(w, [{ type: 'failover', to: 'hyd' }, { type: 'tick', seconds: 3 }])
      break
    case 'corruption':
      w = replayMaa(w, [{ type: 'repairBlock', tech }])
      break
    case 'human':
      w = replayMaa(w, [{ type: 'recover', path: tech === 'RMAN' ? 'rman' : 'flashbackDrop' }, { type: 'tick', seconds: 3 }])
      break
    case 'maintenance':
      w = replayMaa(w, [{ type: 'headline', text: null }, { type: 'rollingPatch', tech }])
      break
  }
  return { right: true, reason: cell.reason, world: w }
}

/** Five rounds: each failure once, in random order. */
export function challengeOrder(random: () => number = Math.random): MaaFailure[] {
  const a = [...MAA_FAILURES]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
