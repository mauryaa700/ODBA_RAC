import { useState } from 'react'
import {
  wrapActions,
  wrapChallenges,
  wrapControls,
  wrapInfo,
  wrapIntro,
  wrapLabels,
  wrapLogLine,
  wrapMonitors,
  wrapOracle,
  wrapRates,
  wrapRelease,
  wrapTableNotes,
  xid32,
  type WrapAction,
} from '../../modules/postgres/data/labs/wraparound'
import {
  datAge,
  datfrozenxid,
  initialWrap,
  manualVacuum,
  setHolder,
  setWrapSettings,
  tableAge,
  tickWrap,
  vacuumDatabase,
  xidsLeft,
  STOP_LEFT,
  WARN_LEFT,
  XID_HALF,
  type WrapLog,
  type WrapState,
} from '../../sim/wraparound'
import { Toggle } from '../ui/Toggle'
import { ChallengeList, LabButton, LabShell, LastAction, MonitorTable, Panel, ServerLog, Stat, roundedTop } from './LabShell'

/** Single-series magnitude colour (validated dataviz blue); status colours only for the warn/stop zones. */
const AGE = '#338ced'
const WARN = '#e5a50a'
const BAD = '#e5484d'

const fmt = (n: number) => n.toLocaleString('en-US')
const mil = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : `${Math.round(n / 1e6)}M`)

function apply(s: WrapState, id: WrapAction['id']): WrapState {
  switch (id) {
    case 'hour':
      return tickWrap(s, 1)
    case 'day':
      return tickWrap(s, 24)
    case 'vacOrders':
      return manualVacuum(s, 'orders', false)
    case 'freezeEvents':
      return manualVacuum(s, 'events', true)
    case 'vacDb':
      return vacuumDatabase(s)
    case 'holdTx':
      return setHolder(s, 'transaction')
    case 'holdPrepared':
      return setHolder(s, 'prepared')
    case 'holdSlot':
      return setHolder(s, 'slot')
    case 'release':
      return setHolder(s, null)
    case 'reset':
      return initialWrap()
  }
}

/** The XID circle unrolled: 0 to 2^31 with the four limits marked. */
function AgeMeter({ s }: { s: WrapState }) {
  const age = datAge(s)
  const W = 900
  const x = (v: number) => (Math.min(v, XID_HALF) / XID_HALF) * W
  const color = s.stopped ? BAD : xidsLeft(s) < WARN_LEFT || age > s.settings.failsafeAge ? WARN : AGE
  const marks = [
    { v: s.settings.freezeMaxAge, label: wrapLabels.marks.freezeMaxAge, up: false },
    { v: s.settings.failsafeAge, label: wrapLabels.marks.failsafe, up: true },
    { v: XID_HALF - WARN_LEFT, label: wrapLabels.marks.warn, up: false },
    { v: XID_HALF - STOP_LEFT, label: wrapLabels.marks.stop, up: true },
  ]
  return (
    <svg viewBox={`0 0 ${W} 86`} className="w-full overflow-visible" role="img" aria-label={wrapLabels.meterAria(fmt(age), fmt(Math.max(0, xidsLeft(s) - STOP_LEFT)))}>
      <rect x={0} y={30} width={W} height={22} rx={4} className="fill-white/10" />
      <rect x={0} y={30} width={Math.max(4, x(age))} height={22} rx={4} fill={color} className="transition-[width] duration-500" />
      {marks.map((m) => (
        <g key={m.label}>
          <line x1={x(m.v)} x2={x(m.v)} y1={m.up ? 18 : 30} y2={m.up ? 52 : 64} className="stroke-slate-300" strokeWidth={1.5} />
          <text
            x={x(m.v) + (m.v > XID_HALF * 0.6 ? -4 : 4)}
            y={m.up ? 14 : 76}
            textAnchor={m.v > XID_HALF * 0.6 ? 'end' : 'start'}
            className="fill-slate-300 text-[11px]"
            style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.6)', strokeWidth: 3 }}
          >
            {m.label} · {mil(m.v)}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** age(datfrozenxid) per hour on the full 0–2^31 scale, so the limits stay in place. */
function AgeHistory({ s }: { s: WrapState }) {
  const [hover, setHover] = useState<number | null>(null)
  const data = s.history
  if (data.length < 2) return <p className="text-sm text-slate-400">{wrapLabels.historyEmpty}</p>
  const W = 900
  const H = 200
  const padL = 44
  const padB = 20
  const bw = (W - padL) / Math.max(data.length, 24)
  const y = (v: number) => H - padB - (Math.min(v, XID_HALF) / XID_HALF) * (H - padB - 8)
  const refs = [s.settings.freezeMaxAge, s.settings.failsafeAge, XID_HALF - STOP_LEFT]
  const h = hover !== null ? data[hover] : null
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${wrapLabels.historyTitle}: ${fmt(data[0].age)} → ${fmt(data[data.length - 1].age)}`}>
        {refs.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.12)" strokeDasharray="4 4" />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
              {mil(t)}
            </text>
          </g>
        ))}
        <line x1={padL} x2={W} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.2)" />
        {data.map((d, i) => {
          const bx = padL + i * bw
          const c = d.age > XID_HALF - STOP_LEFT - 1 ? BAD : d.age > s.settings.failsafeAge ? WARN : AGE
          return (
            <g key={d.hour} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={bx} y={0} width={bw} height={H - padB} fill="transparent" />
              <path d={roundedTop(bx + 1, y(d.age), Math.max(1, bw - 2), H - padB - y(d.age))} fill={c} opacity={hover === null || hover === i ? 1 : 0.5} />
            </g>
          )
        })}
        <text x={padL} y={H - 4} className="fill-slate-500 text-[10px]">
          {wrapLabels.hour(data[0].hour)}
        </text>
        <text x={W} y={H - 4} textAnchor="end" className="fill-slate-500 text-[10px]">
          {wrapLabels.hour(data[data.length - 1].hour)}
        </text>
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-white/15 bg-slate-950/95 px-2 py-1 text-[11px] text-slate-200 shadow"
          style={{ left: `${((padL + hover! * bw) / W) * 100}%`, transform: 'translateX(-50%)' }}
        >
          <div className="font-semibold">{wrapLabels.hour(h.hour)}</div>
          <div className="font-mono">
            {wrapLabels.age}: {fmt(h.age)}
          </div>
        </div>
      )}
    </div>
  )
}

function TableRows({ s }: { s: WrapState }) {
  return (
    <div className="space-y-3">
      {s.tables.map((t) => {
        const age = tableAge(s, t)
        const run = s.running?.table === t.id ? s.running : null
        const scannedPct = run ? `${Math.max(0, Math.min(100, Math.round((1 - run.pagesLeft / Math.max(1, run.pagesTotal)) * 100)))}%` : ''
        return (
          <div key={t.id} className="text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-slate-200">{wrapTableNotes[t.id]}</span>
              <span className="font-mono text-slate-300">
                {wrapLabels.tableAge} <span className="text-white">{fmt(age)}</span> · {wrapLabels.frozen} {Math.round((t.frozenPages / t.pages) * 100)}%
              </span>
            </div>
            <div className="relative mt-1 h-3 rounded bg-white/10">
              <div className="h-3 rounded transition-[width] duration-500" style={{ width: `${Math.max(1, (Math.min(age, XID_HALF) / XID_HALF) * 100)}%`, background: age > s.settings.failsafeAge ? WARN : AGE }} />
              <div className="absolute -top-0.5 h-4 w-0.5 bg-slate-300" style={{ left: `${(s.settings.freezeMaxAge / XID_HALF) * 100}%` }} title={wrapLabels.marks.freezeMaxAge} />
            </div>
            {run && (
              <div className="mt-1 text-[11px] text-sky-200">
                {wrapLabels.vacuuming(wrapLabels.kind[run.kind], scannedPct)}
                {run.failsafe && <span className="ml-2 text-amber-200">{wrapLabels.failsafeOn}</span>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function logTone(e: WrapLog): 'muted' | 'warn' | 'bad' | 'good' | undefined {
  if (e.kind === 'stopped' || e.kind === 'refused') return 'bad'
  if (e.kind === 'warning' || e.kind === 'failsafe' || (e.kind === 'done' && e.held)) return 'warn'
  if (e.kind === 'resumed') return 'good'
  if (e.kind === 'start') return 'muted'
  return undefined
}

/** Speed up time and watch transaction IDs run out. */
export function WraparoundLab() {
  const [s, setS] = useState<WrapState>(() => initialWrap())
  const [last, setLast] = useState<{ sql?: string; explain: string } | null>(null)
  const byId = (id: WrapAction['id']) => wrapActions.find((a) => a.id === id)!

  const doAction = (id: WrapAction['id']) => {
    const a = byId(id)
    if (id === 'release' && s.holder) setLast(wrapRelease[s.holder.kind])
    else setLast(id === 'reset' ? null : { sql: a.sql, explain: a.explain })
    setS((prev) => apply(prev, id))
  }
  const btn = (id: WrapAction['id'], tone: 'sky' | 'amber' | 'rose' = 'sky', disabled = false) => {
    const a = byId(id)
    const label = id === 'release' && s.holder ? `${a.label}: ${wrapRelease[s.holder.kind].sql}` : a.label
    return <LabButton key={id} label={label} title={a.sql || a.explain} tone={tone} disabled={disabled} onClick={() => doAction(id)} />
  }

  const age = datAge(s)
  const left = Math.max(0, xidsLeft(s) - STOP_LEFT)
  const holdHour = s.holder ? [...s.log].reverse().find((e) => e.kind === 'holder' && e.on)?.hour ?? 0 : null
  const log = s.log
    .slice(-14)
    .reverse()
    .map((e, i) => ({ key: `${s.log.length}-${i}`, when: wrapLabels.hour(e.hour), text: wrapLogLine(e), tone: logTone(e) }))
  const run = s.running
  const holderRows = (): (string | number | null)[][] => {
    if (!s.holder || holdHour === null) return []
    const hAge = s.nextXid - s.holder.xmin
    if (s.holder.kind === 'transaction') return [[4377, 'idle in transaction', xid32(s.holder.xmin), hAge, `${s.hour - holdHour} h`]]
    if (s.holder.kind === 'prepared') return [['batch_42', xid32(s.holder.xmin), hAge, wrapLabels.hour(holdHour)]]
    return [['old_cdc', 'logical', 'f', null, hAge]]
  }

  return (
    <LabShell quizId="wraparound" title={wrapInfo.title} intro={wrapIntro} oracle={wrapOracle} since={wrapInfo.since} actions={btn('reset')}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Panel title={wrapControls.settingsTitle}>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
              <label className="text-xs text-slate-300">
                <span className="block">{wrapControls.rate}</span>
                <select
                  value={s.settings.xidsPerHour}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setS((p) => setWrapSettings(p, { xidsPerHour: v }))
                    setLast({ sql: wrapControls.rateSql(v), explain: wrapControls.rateHelp })
                  }}
                  className="mt-1 rounded border border-white/15 bg-slate-900 px-2 py-1 text-sm text-white"
                >
                  {wrapRates.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-300">
                <span className="block font-mono">{wrapControls.freezeMaxAge}</span>
                <select
                  value={s.settings.freezeMaxAge}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setS((p) => setWrapSettings(p, { freezeMaxAge: v }))
                    setLast({ sql: wrapControls.freezeMaxAgeSql(v), explain: wrapControls.freezeMaxAgeHelp })
                  }}
                  className="mt-1 rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono text-sm text-white"
                >
                  {wrapControls.freezeMaxAgeValues.map((v) => (
                    <option key={v} value={v}>
                      {fmt(v)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="text-xs text-slate-300">
                <span className="block font-mono">{wrapControls.autovacuum}</span>
                <div className="mt-1.5">
                  <Toggle
                    checked={s.settings.autovacuum}
                    onChange={(on) => {
                      setS((p) => setWrapSettings(p, { autovacuum: on }))
                      setLast({ sql: wrapControls.autovacuumSql(on), explain: wrapControls.autovacuumHelp })
                    }}
                    label={s.settings.autovacuum ? 'on' : 'off'} // i18n-ignore
                  />
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
              {btn('hour')}
              {btn('day')}
              <span className="mx-1 w-px self-stretch bg-white/10" />
              {btn('vacOrders')}
              {btn('freezeEvents')}
              {btn('vacDb')}
              <span className="mx-1 w-px self-stretch bg-white/10" />
              {s.holder ? (
                btn('release', 'amber')
              ) : (
                <>
                  {btn('holdTx', 'amber')}
                  {btn('holdPrepared', 'amber')}
                  {btn('holdSlot', 'amber')}
                </>
              )}
            </div>
            {last && <LastAction sql={last.sql} explain={last.explain} />}
          </Panel>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={wrapLabels.age} value={mil(age)} sub={fmt(age)} tone={s.stopped ? 'bad' : xidsLeft(s) < WARN_LEFT ? 'warn' : undefined} />
            <Stat label={wrapLabels.left} value={mil(left)} sub={fmt(left)} tone={s.stopped ? 'bad' : xidsLeft(s) < WARN_LEFT ? 'warn' : undefined} />
            <Stat label={wrapLabels.nextXid} value={fmt(xid32(s.nextXid))} sub={`datfrozenxid ${fmt(xid32(datfrozenxid(s)))}`} />
            <Stat label={wrapLabels.hour(s.hour)} value={run ? wrapLabels.kind[run.kind] : '—'} sub={run ? `public.${run.table}` : undefined} />
          </div>

          {s.stopped && <p className="rounded-lg border border-rose-400/50 bg-rose-500/10 p-3 text-sm text-rose-100">{wrapLabels.stopped}</p>}
          {s.holder && holdHour !== null && (
            <p className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-sm text-amber-100">
              {wrapLabels.holder[s.holder.kind]} {wrapLabels.hour(holdHour)}.
            </p>
          )}

          <Panel title={wrapLabels.meterTitle}>
            <AgeMeter s={s} />
          </Panel>

          <Panel title={wrapLabels.tablesTitle}>
            <TableRows s={s} />
          </Panel>

          <Panel title={wrapLabels.historyTitle}>
            <AgeHistory s={s} />
          </Panel>

          <Panel title={wrapLabels.logTitle}>
            <ServerLog lines={log} empty={wrapLabels.logEmpty} />
          </Panel>

          <Panel title={wrapLabels.dbaSees}>
            <div className="space-y-4">
              <MonitorTable {...wrapMonitors.database} rows={[['appdb', age, Math.max(0, xidsLeft(s) - STOP_LEFT)]]} />
              <MonitorTable
                {...wrapMonitors.tables}
                rows={[...s.tables].sort((a, b) => tableAge(s, b) - tableAge(s, a)).map((t) => [t.id, tableAge(s, t), wrapTableNotes[t.id].split(' · ')[1]])}
              />
              <MonitorTable
                {...wrapMonitors.progress}
                rows={
                  run
                    ? [[
                        run.kind === 'anti-wraparound' ? 5120 : 4410,
                        run.table,
                        'scanning heap',
                        run.pagesTotal,
                        run.pagesTotal - Math.max(0, run.pagesLeft),
                        run.kind === 'anti-wraparound' ? `autovacuum: VACUUM public.${run.table} (to prevent wraparound)` : run.kind === 'freeze' ? `VACUUM (FREEZE) ${run.table};` : `VACUUM ${run.table};`,
                      ]]
                    : []
                }
              />
              <div className="text-xs font-semibold text-slate-300">{wrapMonitors.holdersTitle}</div>
              {(['transaction', 'prepared', 'slot'] as const).map((k) => (
                <MonitorTable key={k} {...wrapMonitors.holders[k]} rows={s.holder?.kind === k ? holderRows() : []} />
              ))}
            </div>
          </Panel>
        </div>

        <div className="min-w-0">
          <ChallengeList items={wrapChallenges.map((c) => ({ ...c, done: s.flags.includes(c.flag) }))} />
        </div>
      </div>
    </LabShell>
  )
}
