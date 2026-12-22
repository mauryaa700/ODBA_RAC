import { useState } from 'react'
import {
  bloatActions,
  bloatChallenges,
  bloatControls,
  bloatInfo,
  bloatIntro,
  bloatLabels,
  bloatLogLine,
  bloatMonitors,
  bloatOracle,
  bloatScaleFactors,
  type BloatAction,
} from '../../modules/postgres/data/labs/bloat'
import {
  autovacuumThreshold,
  bloatRatio,
  dead,
  deleteRows,
  free,
  initialBloat,
  insertRows,
  rewrite,
  setHold,
  setSettings,
  sizeBytes,
  tick,
  vacuum,
  ROWS_PER_PAGE,
  type BloatState,
} from '../../sim/bloat'
import { Toggle } from '../ui/Toggle'
import { VersionBadge } from '../ui/VersionBadge'
import { ChallengeList, LabShell, MonitorTable, Panel } from './LabShell'
import { UI } from '../../modules/postgres/data/ui'

/** Validated on the dark surface (dataviz validator: all checks pass). */
const SERIES = { live: '#338ced', dead: '#e76624', free: '#00a888' } as const

const fmt = (n: number) => n.toLocaleString('en-US')
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`
const pct = (x: number) => `${(x * 100).toFixed(1)}%`

/** A plausible XID for a given minute: each workload update is its own transaction. */
const xidAt = (minute: number) => 90_000 + minute * 5_000

function apply(s: BloatState, id: BloatAction['id']): BloatState {
  switch (id) {
    case 'tick1':
      return tick(s, 1)
    case 'tick10':
      return tick(s, 10)
    case 'delete':
      return deleteRows(s, 20_000)
    case 'insert':
      return insertRows(s, 20_000)
    case 'vacuum':
      return vacuum(s)
    case 'full':
      return rewrite(s, 'full')
    case 'repack':
      return rewrite(s, 'repack')
    case 'hold':
      return setHold(s, true)
    case 'release':
      return setHold(s, false)
    case 'reset':
      return initialBloat()
  }
}

/** Live / dead / free share of the table's row slots: one tall segmented bar with a legend. */
function SpaceBar({ s }: { s: BloatState }) {
  const [asTable, setAsTable] = useState(false)
  const cap = s.pages * ROWS_PER_PAGE
  const parts = [
    { key: 'live', label: bloatLabels.live, value: s.live, color: SERIES.live },
    { key: 'dead', label: bloatLabels.dead, value: dead(s), color: SERIES.dead },
    { key: 'free', label: bloatLabels.free, value: free(s), color: SERIES.free },
  ]
  return (
    <div>
      <div className="flex h-12 w-full gap-[2px]" role="img" aria-label={parts.map((p) => `${p.label} ${pct(p.value / cap)}`).join(', ')}>
        {parts
          .filter((p) => p.value > 0)
          .map((p, i, arr) => (
            <div
              key={p.key}
              title={UI.labs.segment(p.label, fmt(p.value), pct(p.value / cap))}
              className={`h-full transition-[flex-grow] duration-500 ${i === 0 ? 'rounded-l' : ''} ${i === arr.length - 1 ? 'rounded-r' : ''}`}
              style={{ flexGrow: p.value, flexBasis: 0, background: p.color, minWidth: 2 }}
            />
          ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-300">
        {parts.map((p) => (
          <span key={p.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            {p.label} <span className="font-mono text-slate-100">{pct(p.value / cap)}</span>
          </span>
        ))}
        <button type="button" onClick={() => setAsTable(!asTable)} className="ml-auto text-sky-300 hover:text-sky-200" aria-expanded={asTable}>
          {bloatLabels.tableView}
        </button>
      </div>
      {s.held && <p className="mt-2 text-xs text-amber-200">{bloatLabels.held}</p>}
      {asTable && (
        <table className="mt-2 w-full text-xs">
          <tbody>
            {parts.map((p) => (
              <tr key={p.key} className="border-t border-white/5">
                <th scope="row" className="py-1 text-left font-normal text-slate-300">
                  {p.label}
                </th>
                <td className="py-1 text-right font-mono text-slate-100">{UI.labs.rows(fmt(p.value))}</td>
                <td className="py-1 text-right font-mono text-slate-100">{pct(p.value / cap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** Table size per minute: one series, bars on a zero baseline, hover for the value. */
function HistoryChart({ s }: { s: BloatState }) {
  const [hover, setHover] = useState<number | null>(null)
  const data = s.history
  if (data.length < 2) return <p className="text-sm text-slate-400">{bloatLabels.historyEmpty}</p>
  const W = 900
  const H = 220
  const padL = 44
  const padB = 20
  const max = Math.max(...data.map((d) => d.pages)) * 1.1
  const bw = (W - padL) / data.length
  const y = (v: number) => H - padB - (v / max) * (H - padB - 8)
  const ticks = [0, max / 2, max].map((v) => Math.round(v))
  const h = hover !== null ? data[hover] : null
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={UI.labs.historyAria(bloatLabels.historyTitle, fmt(data[0].pages), fmt(data[data.length - 1].pages))}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.07)" />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
              {mb(t * 8192)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * bw
          return (
            <g key={d.minute} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x} y={0} width={bw} height={H - padB} fill="transparent" />
              <path
                d={roundedTop(x + 1, y(d.pages), Math.max(1, bw - 2), H - padB - y(d.pages))}
                fill={SERIES.live}
                opacity={hover === null || hover === i ? 1 : 0.5}
              />
            </g>
          )
        })}
        <text x={padL} y={H - 4} className="fill-slate-500 text-[10px]">
          {bloatLabels.minute(data[0].minute)}
        </text>
        <text x={W} y={H - 4} textAnchor="end" className="fill-slate-500 text-[10px]">
          {bloatLabels.minute(data[data.length - 1].minute)}
        </text>
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-white/15 bg-slate-950/95 px-2 py-1 text-[11px] text-slate-200 shadow"
          style={{ left: `${((padL + hover! * bw) / W) * 100}%`, transform: 'translateX(-50%)' }}
        >
          <div className="font-semibold">{bloatLabels.minute(h.minute)}</div>
          <div>
            {UI.labs.sizePages(mb(h.pages * 8192), fmt(h.pages))}
          </div>
          <div className="text-slate-400">
            {UI.labs.deadFree(fmt(h.dead), fmt(h.free))}
          </div>
        </div>
      )}
    </div>
  )
}

function roundedTop(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="text-[11px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-0.5 font-mono text-xl font-semibold text-white">{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  )
}

/** Update-heavy workload on one table; tune autovacuum and watch the file. */
export function BloatLab() {
  const [s, setS] = useState<BloatState>(() => initialBloat())
  const [last, setLast] = useState<BloatAction | null>(null)
  const threshold = autovacuumThreshold(s)
  const cap = s.pages * ROWS_PER_PAGE

  const doAction = (a: BloatAction) => {
    setS((prev) => apply(prev, a.id))
    setLast(a.id === 'reset' ? null : a)
  }
  const byId = (id: BloatAction['id']) => bloatActions.find((a) => a.id === id)!
  const btn = (id: BloatAction['id'], disabled = false, tone = 'sky') => {
    const a = byId(id)
    return (
      <button
        key={id}
        type="button"
        disabled={disabled}
        onClick={() => doAction(a)}
        title={a.sql ?? a.explain}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
          tone === 'amber' ? 'border-amber-400/40 text-amber-100 hover:bg-amber-400/15' : tone === 'rose' ? 'border-rose-400/40 text-rose-100 hover:bg-rose-400/15' : 'border-sky-400/40 text-sky-100 hover:bg-sky-400/15'
        }`}
      >
        {a.label}
        {a.since && <VersionBadge tag={{ since: a.since }} />}
      </button>
    )
  }

  const log = s.log.filter((e) => e.kind !== 'workload').slice(-12).reverse()
  const lastAv = s.lastAutovacuum
  const holdEntry = s.held ? [...s.log].reverse().find((e) => e.kind === 'hold' && e.on) : undefined
  const holdMinute = holdEntry ? holdEntry.minute : null

  return (
    <LabShell
      title={bloatInfo.title}
      intro={bloatIntro}
      oracle={bloatOracle}
      since={bloatInfo.since}
      actions={btn('reset')}
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Panel title={bloatControls.settingsTitle}>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <label className="text-xs text-slate-300">
                <span className="block font-mono">{bloatControls.scaleFactor}</span>
                <select
                  value={s.settings.scaleFactor}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setS((p) => setSettings(p, { scaleFactor: v }))
                    setLast({ id: 'tick1', label: '', sql: bloatControls.scaleFactorSql(v), explain: bloatControls.thresholdHelp })
                  }}
                  className="mt-1 rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono text-sm text-white"
                >
                  {bloatScaleFactors.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <div className="text-xs text-slate-300">
                <span className="block font-mono">{bloatControls.autovacuum}</span>
                <div className="mt-1.5">
                  <Toggle
                    checked={s.settings.autovacuum}
                    onChange={(on) => {
                      setS((p) => setSettings(p, { autovacuum: on }))
                      setLast({ id: 'tick1', label: '', sql: bloatControls.autovacuumSql(on), explain: bloatControls.thresholdHelp })
                    }}
                    label={s.settings.autovacuum ? 'on' : 'off'}
                  />
                </div>
              </div>
              <div className="w-full min-w-0 text-xs text-slate-400 [overflow-wrap:anywhere] md:w-auto md:flex-1">
                <div className="font-mono text-slate-200">{bloatControls.thresholdFormula(s.settings.threshold, s.settings.scaleFactor, s.reltuples, threshold)}</div>
                <p className="mt-0.5">{bloatControls.thresholdHelp}</p>
              </div>
            </div>
            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="text-xs text-slate-400">
                <span className="font-semibold text-slate-200">{bloatControls.workload}: </span>
                {bloatControls.workloadNote(s.settings.updatesPerMinute)}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {btn('tick1')}
                {btn('tick10')}
                {btn('delete', s.live < 20_000)}
                {btn('insert')}
                <span className="mx-1 w-px self-stretch bg-white/10" />
                {btn('vacuum')}
                {btn('full', false, 'rose')}
                {btn('repack', false, 'rose')}
                <span className="mx-1 w-px self-stretch bg-white/10" />
                {s.held ? btn('release', false, 'amber') : btn('hold', false, 'amber')}
              </div>
            </div>
            {last && (
              <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3" aria-live="polite">
                {last.sql && <pre className="whitespace-pre-wrap font-mono text-[12px] text-sky-200">{last.sql}</pre>}
                <p className="mt-1 text-[13px] text-slate-300">{last.explain}</p>
              </div>
            )}
          </Panel>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={bloatLabels.size} value={mb(sizeBytes(s))} sub={`${fmt(s.pages)} pages`} />
            <Stat label={bloatLabels.deadTup} value={fmt(dead(s))} sub={s.deadHeld > 0 ? `${fmt(s.deadHeld)} not yet removable` : undefined} />
            <Stat label={bloatLabels.threshold} value={fmt(threshold)} sub={s.settings.autovacuum ? undefined : 'autovacuum off'} />
            <Stat label={bloatLabels.bloat} value={pct(bloatRatio(s))} sub={`${fmt(cap - s.live)} of ${fmt(cap)} slots`} />
          </div>

          <Panel title={bloatLabels.barTitle}>
            <SpaceBar s={s} />
          </Panel>

          <Panel title={bloatLabels.historyTitle}>
            <HistoryChart s={s} />
          </Panel>

          <Panel title={bloatLabels.logTitle}>
            {log.length === 0 ? (
              <p className="text-sm text-slate-400">{bloatLabels.logEmpty}</p>
            ) : (
              <ul className="scroll-thin max-h-72 space-y-1.5 overflow-y-auto font-mono text-[11px] leading-snug">
                {log.map((e, i) => (
                  <li key={`${s.log.length}-${i}`} className={`whitespace-pre-wrap ${e.kind === 'skip' ? 'text-slate-500' : e.kind === 'rewrite' ? 'text-rose-200' : 'text-slate-200'}`}>
                    <span className="text-slate-500">[{bloatLabels.minute(e.minute)}] </span>
                    {bloatLogLine(e)}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={UI.labs.dbaSees}>
            <div className="space-y-4">
              <MonitorTable
                {...bloatMonitors.stats}
                rows={[[s.live, dead(s), lastAv === null ? null : `minute ${lastAv}`, s.autovacuumCount, s.vacuumCount]]}
              />
              <MonitorTable
                {...bloatMonitors.tuple}
                rows={[[sizeBytes(s), (s.live / cap * 100).toFixed(2), (dead(s) / cap * 100).toFixed(2), (free(s) / cap * 100).toFixed(2)]]}
              />
              <MonitorTable {...bloatMonitors.activity} rows={holdMinute === null ? [] : [[4377, 'idle in transaction', xidAt(holdMinute), `${s.minute - holdMinute} min`]]} />
            </div>
          </Panel>
        </div>

        <div className="min-w-0">
          <ChallengeList items={bloatChallenges.map((c) => ({ ...c, done: s.flags.includes(c.flag) }))} />
        </div>
      </div>
    </LabShell>
  )
}
