import { useEffect, useMemo, useRef, useState } from 'react'
import {
  mvccActions,
  mvccChallenges,
  mvccEvents,
  mvccInfo,
  mvccIntro,
  mvccIsoLabel,
  mvccLabels,
  mvccMessages,
  mvccMonitors,
  mvccOracle,
  mvccReasons,
  mvccRows,
  mvccSqlFor,
} from '../../modules/postgres/data/labs/mvcc'
import {
  initialState,
  promptFor,
  run,
  viewSnapshot,
  visibility,
  type MvccState,
  type Output,
  type Session,
  type SessionId,
  type Stmt,
  type XStatus,
} from '../../sim/mvcc'
import { ChallengeList, LabShell, MonitorTable, Panel } from './LabShell'
import { UI } from '../../modules/postgres/data/ui'

const SESSIONS: SessionId[] = ['A', 'B']
const SESSION_COLOR: Record<SessionId, string> = { A: 'text-sky-300', B: 'text-amber-300' }
const SESSION_BORDER: Record<SessionId, string> = { A: 'border-sky-400/40', B: 'border-amber-400/40' }

const STATUS_STYLE: Record<XStatus, string> = {
  'in progress': 'border-amber-400/50 bg-amber-500/15 text-amber-100',
  committed: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100',
  aborted: 'border-rose-400/50 bg-rose-500/15 text-rose-100',
}

function OutputView({ o }: { o: Output }) {
  switch (o.kind) {
    case 'rows':
      return (
        <div className="my-1 whitespace-pre">
          {/* i18n-ignore */}
          <div className="text-slate-400"> id | owner | balance</div>
          <div className="text-slate-500">----+-------+---------</div>
          {o.rows.map((r) => (
            <div key={r.id} className="text-slate-100">
              {String(r.id).padStart(3)} | {r.owner.padEnd(5)} | {String(r.balance).padStart(7)}
            </div>
          ))}
          <div className="text-slate-400">
            {UI.result.rowsSelected(o.rows.length)}
          </div>
        </div>
      )
    case 'tag':
      return <div className="text-emerald-300">{o.tag}</div>
    case 'error':
      return <div className="text-rose-300">{mvccMessages[o.code]}</div>
    case 'warning':
      return <div className="text-amber-300">{mvccMessages[o.code]}</div>
    case 'waiting':
      return <div className="animate-pulse text-amber-200">{mvccMessages.waiting(o.xid)}</div>
  }
}

function SessionPane({ s, onRun }: { s: Session; onRun: (stmt: Stmt) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [s.console.length, s.console[s.console.length - 1]?.output.length])
  const waiting = s.waitingFor !== null
  return (
    <section className={`flex min-w-0 flex-col rounded-xl border bg-surface/80 p-3 ${SESSION_BORDER[s.id]}`} aria-label={mvccLabels.sessionTitle(s.id, s.pid)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <h3 className={`text-sm font-semibold ${SESSION_COLOR[s.id]}`}>{mvccLabels.sessionTitle(s.id, s.pid)}</h3>
        <span className="text-slate-400">{s.inTx ? mvccIsoLabel[s.iso] : 'autocommit'}</span>
        <span className="text-slate-400">
          XID: <span className="font-mono text-slate-200">{s.xid ?? (s.inTx ? UI.labs.noXid(s.vxid) : '—')}</span>
        </span>
        {s.snapshot && s.inTx && (
          <span className="text-slate-400" title={UI.labs.snapshotTitle}>
            {UI.labs.snapshot} <span className="font-mono text-slate-200">{`${s.snapshot.xmin}:${s.snapshot.xmax}:${s.snapshot.xip.join(',')}`}</span>
          </span>
        )}
        {waiting && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-100">{mvccLabels.waiting(s.waitingFor!)}</span>}
      </div>
      <div
        ref={ref}
        className="scroll-thin mt-2 h-56 overflow-y-auto rounded-md bg-black/50 p-2 font-mono text-[11.5px] leading-snug"
        role="log"
        aria-live="polite"
      >
        <div className="text-slate-500">{UI.labs.psqlBanner}</div>
        {s.console.map((l, i) => (
          <div key={i} className="mt-1">
            <div>
              <span className="text-slate-500">{l.prompt} </span>
              <span className="text-slate-100">{mvccSqlFor(s.id, l.sql)}</span>
            </div>
            {l.output.map((o, j) => (
              <OutputView key={j} o={o} />
            ))}
          </div>
        ))}
        {!waiting && <div className="mt-1 text-slate-500">{promptFor(s)} ▍</div>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {mvccActions
          .filter((a) => !a.when || (a.when === 'inTx') === s.inTx)
          .map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={waiting}
              onClick={() => onRun(a.stmt[s.id])}
              title={a.sql[s.id]}
              className="rounded border border-white/15 bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-100 hover:border-sky-400/50 hover:bg-sky-400/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {a.label}
            </button>
          ))}
      </div>
    </section>
  )
}

function HeapTable({ st }: { st: MvccState }) {
  const snaps = { A: viewSnapshot(st, 'A'), B: viewSnapshot(st, 'B') }
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-slate-400">
            {/* i18n-ignore */}
            <th scope="col" className="px-2 py-1 font-semibold">lp</th>
            {/* i18n-ignore */}
            <th scope="col" className="px-2 py-1 font-semibold">xmin</th>
            {/* i18n-ignore */}
            <th scope="col" className="px-2 py-1 font-semibold">xmax</th>
            {/* i18n-ignore */}
            <th scope="col" className="px-2 py-1 font-semibold">t_ctid</th>
            <th scope="col" className="px-2 py-1 font-semibold">{UI.labs.row}</th>
            {SESSIONS.map((id) => (
              <th key={id} scope="col" className={`px-2 py-1 font-semibold ${SESSION_COLOR[id]}`} title={mvccLabels.seenByHelp(id)}>
                {mvccLabels.seenBy(id)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {st.versions.map((v) => {
            const xs = (x: number): XStatus => st.xact[x] ?? 'aborted'
            return (
              <tr key={v.lp} className="border-t border-white/5 align-top">
                <td className="px-2 py-1.5 font-mono text-slate-300">{v.lp}</td>
                <td className="px-2 py-1.5">
                  <span className={`rounded border px-1 font-mono ${STATUS_STYLE[xs(v.xmin)]}`}>{v.xmin}</span>
                </td>
                <td className="px-2 py-1.5">
                  {v.xmax === 0 ? (
                    <span className="font-mono text-slate-500">0</span>
                  ) : (
                    <span className={`rounded border px-1 font-mono ${STATUS_STYLE[xs(v.xmax)]}`}>{v.xmax}</span>
                  )}
                </td>
                <td className="px-2 py-1.5 font-mono text-slate-400">(0,{v.next ?? v.lp})</td>
                <td className="whitespace-nowrap px-2 py-1.5 font-mono text-slate-100">
                  {v.row.id} · {v.row.owner} · {v.row.balance}
                </td>
                {SESSIONS.map((id) => {
                  const s = st.sessions[id]
                  const vis = visibility(st, v, s.xid, snaps[id])
                  return (
                    <td key={id} className="min-w-44 px-2 py-1.5">
                      <span className={vis.visible ? 'font-semibold text-emerald-300' : 'font-semibold text-slate-500'}>{vis.visible ? UI.labs.visible : UI.labs.hidden}</span>
                      <ul className="mt-0.5 text-[11px] leading-snug text-slate-400">
                        {vis.reasons.map((r, i) => (
                          <li key={i}>{mvccReasons[r.code](r.xid)}</li>
                        ))}
                      </ul>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function activityRows(st: MvccState) {
  return SESSIONS.map((id) => {
    const s = st.sessions[id]
    const state = s.waitingFor !== null ? 'active' : s.inTx ? (s.failed ? 'idle in transaction (aborted)' : 'idle in transaction') : 'idle'
    const xmin = s.inTx && s.snapshot && (s.iso === 'repeatable read' || s.waitingFor !== null) ? s.snapshot.xmin : null
    return [
      s.pid,
      state,
      s.waitingFor !== null ? 'Lock' : 'Client',
      s.waitingFor !== null ? 'transactionid' : 'ClientRead',
      s.xid,
      xmin,
      s.lastStmt ? mvccSqlFor(id, s.lastStmt) : '',
    ]
  })
}

function lockRows(st: MvccState) {
  const rows: (string | number | null)[][] = []
  for (const id of SESSIONS) {
    const s = st.sessions[id]
    if (!s.inTx) continue
    for (const l of s.locks) rows.push([s.pid, 'relation', 'accounts', null, null, l, 't'])
    rows.push([s.pid, 'virtualxid', null, s.vxid, null, 'ExclusiveLock', 't'])
    if (s.xid !== null) rows.push([s.pid, 'transactionid', null, null, s.xid, 'ExclusiveLock', 't'])
    if (s.waitingFor !== null) {
      rows.push([s.pid, 'tuple', 'accounts', null, null, 'ExclusiveLock', 't'])
      rows.push([s.pid, 'transactionid', null, null, s.waitingFor, 'ShareLock', 'f'])
    }
  }
  return rows
}

/** Two psql sessions, one table, every row version visible. */
export function MvccLab() {
  const [st, setSt] = useState<MvccState>(() => initialState(mvccRows))
  const exec = (id: SessionId, stmt: Stmt) => setSt((prev) => run(prev, id, stmt))
  const xids = useMemo(() => Object.entries(st.xact).sort(([a], [b]) => Number(a) - Number(b)), [st.xact])

  return (
    <LabShell quizId="mvcc"
      title={mvccInfo.title}
      intro={mvccIntro}
      oracle={mvccOracle}
      actions={
        <button
          type="button"
          onClick={() => setSt(initialState(mvccRows))}
          className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
        >
          {mvccLabels.reset}
        </button>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {SESSIONS.map((id) => (
              <SessionPane key={id} s={st.sessions[id]} onRun={(stmt) => exec(id, stmt)} />
            ))}
          </div>

          <Panel title={mvccLabels.explainTitle}>
            {st.events.length === 0 ? (
              <p className="text-sm text-slate-400">{mvccLabels.explainEmpty}</p>
            ) : (
              <ul className="space-y-1.5 text-[13px] leading-relaxed text-slate-200" aria-live="polite">
                {st.events.map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={`shrink-0 font-semibold ${SESSION_COLOR[e.session]}`}>{e.session}</span>
                    <span>{mvccEvents[e.code](e.session, e.xid, e.other)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={mvccLabels.heapTitle} note={mvccLabels.heapNote}>
            <HeapTable st={st} />
            <pre className="scroll-thin mt-3 overflow-x-auto rounded bg-black/40 px-2 py-1.5 font-mono text-[11px] text-sky-200">{mvccMonitors.heapSql}</pre>
          </Panel>

          <Panel title={UI.labs.dbaSees}>
            <div className="space-y-4">
              <MonitorTable {...mvccMonitors.activity} rows={activityRows(st)} />
              <MonitorTable {...mvccMonitors.locks} rows={lockRows(st)} />
            </div>
          </Panel>
        </div>

        <div className="min-w-0 space-y-4">
          <ChallengeList items={mvccChallenges.map((c) => ({ ...c, done: st.flags.includes(c.flag) }))} />
          <Panel title={mvccLabels.xactTitle}>
            <ul className="flex flex-wrap gap-1.5">
              {xids.map(([x, status]) => (
                <li key={x} className={`rounded border px-2 py-1 font-mono text-[11px] ${STATUS_STYLE[status]}`}>
                  {x}: {status}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </LabShell>
  )
}
