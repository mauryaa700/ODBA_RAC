import { useState } from 'react'
import {
  walActions,
  walChallenges,
  walControls,
  walInfo,
  walIntro,
  walLabels,
  walLogLine,
  walMonitors,
  walOracle,
  walSize,
  walWorkloads,
  type WalAction,
} from '../../modules/postgres/data/labs/wal'
import {
  crashAndRecover,
  initialWal,
  lsnText,
  manualCheckpoint,
  pgWalBytes,
  safeWalSize,
  setSlot,
  setWalSettings,
  tickWal,
  walFileName,
  walStatus,
  checkpointDistance,
  DISK,
  SEGMENT,
  type Compression,
  type WalLog,
  type WalSettings,
  type WalState,
  type Workload,
} from '../../sim/wal'
import { ChallengeList, LabButton, LabShell, LastAction, MonitorTable, Panel, ServerLog, Stat, roundedTop } from './LabShell'

/** Validated dataviz pair (same as the Bloat Lab): records blue, full-page images orange. */
const SERIES = { records: '#338ced', fpi: '#e76624' } as const
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

function apply(s: WalState, id: WalAction['id']): WalState {
  switch (id) {
    case 'min1':
      return tickWal(s, 60)
    case 'min10':
      return tickWal(s, 600)
    case 'checkpoint':
      return manualCheckpoint(s)
    case 'crash':
      return crashAndRecover(s)
    case 'slotActive':
      return setSlot(s, 'active')
    case 'slotInactive':
      return setSlot(s, 'inactive')
    case 'slotDrop':
      return setSlot(s, 'none')
    case 'reset':
      return initialWal()
  }
}

/** Stacked bars per minute: WAL records and full-page images, with a legend and hover. */
function WalChart({ s }: { s: WalState }) {
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const data = s.history.filter((h) => h.minute > 0)
  if (data.length < 1) return <p className="text-sm text-slate-400">{walLabels.chartEmpty}</p>
  const W = 900
  const H = 220
  const padL = 52
  const padB = 20
  const max = Math.max(...data.map((d) => d.records + d.fpi)) * 1.1
  const bw = (W - padL) / Math.max(data.length, 20)
  const y = (v: number) => H - padB - (v / max) * (H - padB - 8)
  const ticks = [0, max / 2, max]
  const h = hover !== null ? data[hover] : null
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={walLabels.chartTitle}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.07)" />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
              {walSize(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * bw
          const yr = y(d.records)
          const yf = y(d.records + d.fpi)
          const op = hover === null || hover === i ? 1 : 0.5
          return (
            <g key={d.minute} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} opacity={op}>
              <rect x={x} y={0} width={bw} height={H - padB} fill="transparent" />
              <rect x={x + 1} y={yr} width={Math.max(1, bw - 2)} height={H - padB - yr} fill={SERIES.records} />
              {d.fpi > 0 && <path d={roundedTop(x + 1, yf, Math.max(1, bw - 2), Math.max(0, yr - yf - 2))} fill={SERIES.fpi} />}
            </g>
          )
        })}
        <text x={padL} y={H - 4} className="fill-slate-500 text-[10px]">
          {walLabels.minute(data[0].minute)}
        </text>
        <text x={W} y={H - 4} textAnchor="end" className="fill-slate-500 text-[10px]">
          {walLabels.minute(data[data.length - 1].minute)}
        </text>
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-white/15 bg-slate-950/95 px-2 py-1 text-[11px] text-slate-200 shadow"
          style={{ left: `${((padL + hover! * bw) / W) * 100}%`, transform: 'translateX(-50%)' }}
        >
          <div className="font-semibold">{walLabels.minute(h.minute)}</div>
          <div>
            {walLabels.records}: {walSize(h.records)}
          </div>
          <div>
            {walLabels.fpi}: {walSize(h.fpi)}
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-300">
        {(['records', 'fpi'] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[k] }} />
            {walLabels[k]}
          </span>
        ))}
        <button type="button" onClick={() => setAsTable(!asTable)} className="ml-auto text-sky-300 hover:text-sky-200" aria-expanded={asTable}>
          {walLabels.tableView}
        </button>
      </div>
      {asTable && (
        <table className="mt-2 w-full text-xs">
          <tbody>
            {data.map((d) => (
              <tr key={d.minute} className="border-t border-white/5">
                <th scope="row" className="py-1 text-left font-normal text-slate-300">
                  {walLabels.minute(d.minute)}
                </th>
                <td className="py-1 text-right font-mono text-slate-100">{walSize(d.records)}</td>
                <td className="py-1 text-right font-mono text-slate-100">{walSize(d.fpi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function DiskBar({ s }: { s: WalState }) {
  const used = pgWalBytes(s)
  const pct = (b: number) => `${Math.min(100, (b / DISK) * 100)}%`
  const st = walStatus(s)
  const bad = s.down === 'diskFull' || used > DISK * 0.8
  return (
    <div>
      <div className="relative h-5 rounded bg-white/10" role="img" aria-label={walLabels.diskAria(walSize(used), walSize(s.settings.maxWalSize))}>
        <div className={`h-5 rounded transition-[width] duration-500 ${bad ? 'bg-rose-500' : 'bg-sky-500'}`} style={{ width: pct(used), minWidth: 4 }} />
        <div className="absolute -top-1 h-7 w-0.5 bg-slate-200" style={{ left: pct(s.settings.maxWalSize) }} title={walLabels.maxMark} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span className="font-mono">
          {walSize(used)} · {fmt(used / SEGMENT)} × 16 MB
        </span>
        <span className="font-mono">
          {walLabels.maxMark} = {walSize(s.settings.maxWalSize)} · 24GB
        </span>
      </div>
      {st && s.slot && <p className={`mt-2 text-xs ${st === 'lost' || st === 'extended' ? 'text-amber-200' : 'text-slate-300'}`}>{walLabels.slotTitle(s.slot.name, st)}</p>}
    </div>
  )
}

function logTone(e: WalLog): 'muted' | 'warn' | 'bad' | 'good' | undefined {
  if (e.kind === 'diskFull' || e.kind === 'crash') return 'bad'
  if (e.kind === 'tooFrequent' || e.kind === 'slotLost') return 'warn'
  if (e.kind === 'recovery') return 'good'
  if (e.kind === 'ckptStart') return 'muted'
  return undefined
}

/** One WAL stream: records, full-page images, checkpoints, slots and recovery. */
export function WalLab() {
  const [s, setS] = useState<WalState>(() => initialWal())
  const [last, setLast] = useState<{ sql?: string; explain: string } | null>(null)
  const byId = (id: WalAction['id']) => walActions.find((a) => a.id === id)!
  const doAction = (id: WalAction['id']) => {
    const a = byId(id)
    setLast(id === 'reset' ? null : { sql: a.sql, explain: a.explain })
    setS((p) => apply(p, id))
  }
  const btn = (id: WalAction['id'], tone: 'sky' | 'amber' | 'rose' = 'sky', disabled = false) => {
    const a = byId(id)
    return <LabButton key={id} label={a.label} title={a.sql ?? a.explain} tone={tone} disabled={disabled} onClick={() => doAction(id)} />
  }
  const setting = <K extends keyof WalSettings>(key: K, v: WalSettings[K], sql: string, explain: string) => {
    setS((p) => setWalSettings(p, { [key]: v } as Partial<WalSettings>))
    setLast({ sql, explain })
  }
  const sel = 'mt-1 rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono text-sm text-white'
  const log = s.log
    .slice(-16)
    .reverse()
    .map((e, i) => ({ key: `${s.log.length}-${i}`, when: walLabels.time(e.t), text: walLogLine(e), tone: logTone(e) }))
  const st = walStatus(s)
  const safe = safeWalSize(s)

  return (
    <LabShell quizId="wal" title={walInfo.title} intro={walIntro} oracle={walOracle} since={walInfo.since} actions={btn('reset')}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Panel title={walControls.settingsTitle}>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
              <label className="text-xs text-slate-300">
                <span className="block">{walControls.workload}</span>
                <select value={s.settings.workload} onChange={(e) => setting('workload', e.target.value as Workload, '', walControls.workloadHelp)} className={sel.replace('font-mono ', '')}>
                  {walWorkloads.map((w) => (
                    <option key={w.value} value={w.value}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-300">
                <span className="block font-mono">{walControls.maxWalSize}</span>
                <select
                  value={s.settings.maxWalSize}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setting('maxWalSize', v, walControls.maxWalSizeSql(v), walControls.maxWalSizeHelp(walSize(checkpointDistance({ ...s.settings, maxWalSize: v }))))
                  }}
                  className={sel}
                >
                  {walControls.maxWalSizeValues.map((v) => (
                    <option key={v} value={v}>
                      {walSize(v)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-300">
                <span className="block font-mono">{walControls.timeout}</span>
                <select value={s.settings.checkpointTimeoutS} onChange={(e) => { const v = Number(e.target.value); setting('checkpointTimeoutS', v, walControls.timeoutSql(v), walControls.timeoutHelp) }} className={sel}>
                  {walControls.timeoutValues.map((v) => (
                    <option key={v} value={v}>
                      {`${v / 60}min`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-300">
                <span className="block font-mono">{walControls.compression}</span>
                <select value={s.settings.compression} onChange={(e) => { const v = e.target.value as Compression; setting('compression', v, walControls.compressionSql(v), walControls.compressionHelp) }} className={sel}>
                  {walControls.compressionValues.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-300">
                <span className="block font-mono">{walControls.slotKeep}</span>
                <select value={s.settings.maxSlotKeep} onChange={(e) => { const v = Number(e.target.value); setting('maxSlotKeep', v, walControls.slotKeepSql(v), walControls.slotKeepHelp) }} className={sel}>
                  {walControls.slotKeepValues.map((v) => (
                    <option key={v} value={v}>
                      {v < 0 ? walControls.unlimited : walSize(v)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
              {btn('min1', 'sky', !!s.down)}
              {btn('min10', 'sky', !!s.down)}
              {btn('checkpoint', 'sky', !!s.down)}
              {btn('crash', 'rose', !!s.down)}
              <span className="mx-1 w-px self-stretch bg-white/10" />
              {(!s.slot || s.slot.lost) && btn('slotActive', 'amber')}
              {s.slot && !s.slot.lost && s.slot.active && btn('slotInactive', 'amber')}
              {s.slot && !s.slot.active && !s.slot.lost && btn('slotActive', 'amber')}
              {s.slot && btn('slotDrop', 'amber')}
            </div>
            {last && <LastAction sql={last.sql || undefined} explain={last.explain} />}
          </Panel>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={walLabels.lsn} value={lsnText(s.lsn)} sub={walFileName(s.lsn)} />
            <Stat label={walLabels.redo} value={lsnText(s.redo)} sub={walLabels.time(s.t - s.lastCheckpointT)} />
            <Stat label={walLabels.sinceRedo} value={walSize(s.lsn - s.redo)} sub={`/ ${walSize(checkpointDistance(s.settings))}`} />
            <Stat label={walLabels.pgWal} value={walSize(pgWalBytes(s))} tone={s.down ? 'bad' : st === 'extended' ? 'warn' : undefined} />
          </div>

          {s.down && <p className="rounded-lg border border-rose-400/50 bg-rose-500/10 p-3 text-sm text-rose-100">{walLabels.down}</p>}

          <Panel title={walLabels.chartTitle}>
            <WalChart s={s} />
          </Panel>

          <Panel title={walLabels.diskTitle}>
            <DiskBar s={s} />
          </Panel>

          <Panel title={walLabels.logTitle}>
            <ServerLog lines={log} empty={walLabels.logEmpty} />
          </Panel>

          <Panel title={walLabels.dbaSees}>
            <div className="space-y-4">
              <MonitorTable {...walMonitors.position} rows={[[lsnText(s.lsn), walFileName(s.lsn), lsnText(s.redo), fmt(s.lsn - s.redo)]]} />
              <MonitorTable {...walMonitors.stat} rows={[[fmt(s.stats.records), fmt(s.stats.fpi), walSize(s.stats.bytes), s.stats.timed, s.stats.requested, fmt(s.stats.buffersWritten)]]} />
              <MonitorTable
                {...walMonitors.slots}
                rows={s.slot ? [[s.slot.name, s.slot.active ? 't' : 'f', s.slot.lost ? null : lsnText(s.slot.restartLsn), st, safe === null ? null : walSize(Math.max(0, safe)), s.slot.lost ? null : walSize(s.lsn - s.slot.restartLsn)]] : []}
              />
              <MonitorTable {...walMonitors.dir} rows={[[fmt(pgWalBytes(s) / SEGMENT), walSize(pgWalBytes(s))]]} />
            </div>
          </Panel>
        </div>

        <div className="min-w-0">
          <ChallengeList items={walChallenges.map((c) => ({ ...c, done: s.flags.includes(c.flag) }))} />
        </div>
      </div>
    </LabShell>
  )
}
