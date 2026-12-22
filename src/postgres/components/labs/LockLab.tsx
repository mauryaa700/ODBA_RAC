import { useEffect, useRef, useState } from 'react'
import {
  deadlockDetail,
  lockChallenges,
  lockInfo,
  lockIntro,
  lockLabels,
  lockLogLine,
  lockModes,
  lockMonitors,
  lockOracle,
  lockOutput,
  lockSql,
  lockStatements,
  rowModeNames,
} from '../../modules/postgres/data/labs/locks'
import {
  blockers,
  cancel,
  initialLocks,
  pgLocks,
  run,
  setLockTimeout,
  tableConflict,
  PIDS,
  SESSIONS,
  TABLE_MODES,
  type LockEvent,
  type LockState,
  type Session,
  type SessionId,
  type StatementId,
  type TableMode,
} from '../../sim/locks'
import { ChallengeList, LabButton, LabShell, LastAction, MonitorTable, Panel, ServerLog } from './LabShell'
import { UI } from '../../modules/postgres/data/ui'

const SESSION_COLOR: Record<SessionId, string> = { A: 'text-sky-300', B: 'text-amber-300', C: 'text-fuchsia-300' }
const SESSION_BORDER: Record<SessionId, string> = { A: 'border-sky-400/40', B: 'border-amber-400/40', C: 'border-fuchsia-400/40' }

function waitText(st: LockState, ss: Session): string | null {
  const w = ss.wait
  if (!w) return null
  if (w.kind === 'row') return lockLabels.waitingFor('ShareLock', 'transaction', w.xid)
  const lock = pgLocks(st).find((l) => l.s === ss.id && !l.granted)
  return lockLabels.waitingFor(lock?.mode ?? '', 'relation')
}

function Transcript({ st, ss }: { st: LockState; ss: Session }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [ss.transcript.length, ss.status])
  const lastDeadlock = [...st.log].reverse().find((e): e is Extract<LockEvent, { kind: 'deadlock' }> => e.kind === 'deadlock' && e.victim === ss.id)
  const prompt = ss.status === 'idle' ? 'appdb=#' : ss.status === 'aborted' ? 'appdb=!#' : 'appdb=*#' // i18n-ignore
  return (
    <div ref={ref} className="scroll-thin mt-2 h-52 overflow-y-auto rounded-md bg-black/50 p-2 font-mono text-[11.5px] leading-snug" role="log" aria-live="polite">
      <div className="text-slate-500">{lockLabels.banner}</div>
      {ss.transcript.map((l, i) => {
        if (l.kind === 'sql')
          return (
            <div key={i} className="mt-1">
              <span className="text-slate-500">appdb=# </span> {/* i18n-ignore */}
              <span className="text-slate-100">{lockSql(l.code, l.arg)}</span>
            </div>
          )
        if (l.kind === 'error')
          return (
            <div key={i} className="whitespace-pre-wrap text-rose-300">
              {lockOutput[l.code]}
              {l.code === 'deadlock' && lastDeadlock ? `\n${deadlockDetail(lastDeadlock)}` : ''}
            </div>
          )
        if (l.kind === 'notice') return <div key={i} className="text-amber-300">{lockOutput[l.code]}</div>
        if (l.code === 'rows' || l.code === 'rowsOne') {
          const note = l.arg?.note === 1
          const rows = l.code === 'rows' ? String(l.arg!.rows).split(';').map((r) => r.split('|')) : [[String(l.arg!.id), String(l.arg!.balance)]]
          return (
            <div key={i} className="my-1 whitespace-pre">
              <div className="text-slate-400">{lockLabels.rowsHeader(note)}</div>
              <div className="text-slate-500">{lockLabels.rowsRule(note)}</div>
              {rows.map((r) => (
                <div key={r[0]} className="text-slate-100">
                  {r[0].padStart(3)} | {r[1].padStart(7)}
                  {note ? ' |' : ''}
                </div>
              ))}
              <div className="text-slate-400">{UI.result.rowsSelected(rows.length)}</div>
            </div>
          )
        }
        return (
          <div key={i} className="text-emerald-300">
            {lockOutput[l.code]}
          </div>
        )
      })}
      {ss.status === 'waiting' ? <div className="mt-1 animate-pulse text-amber-200">{waitText(st, ss)} …</div> : <div className="mt-1 text-slate-500">{prompt} ▍</div>}
    </div>
  )
}

function SessionPane({
  st,
  ss,
  onRun,
  onCancel,
  onTimeout,
}: {
  st: LockState
  ss: Session
  onRun: (id: StatementId, mode?: TableMode) => void
  onCancel: () => void
  onTimeout: (on: boolean) => void
}) {
  const [mode, setMode] = useState<TableMode>('ShareLock')
  const waiting = ss.status === 'waiting'
  const by = blockers(st, ss.id)
  return (
    <section className={`flex min-w-0 flex-col rounded-xl border bg-surface/80 p-3 ${SESSION_BORDER[ss.id]}`} aria-label={lockLabels.sessionTitle(ss.id)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <h3 className={`text-sm font-semibold ${SESSION_COLOR[ss.id]}`}>{lockLabels.sessionTitle(ss.id)}</h3>
        <span className="text-slate-400">{lockLabels.status[ss.status]}</span>
        <span className="text-slate-400">
          XID: <span className="font-mono text-slate-200">{ss.xid ?? (ss.status === 'idle' ? '—' : UI.labs.noXid(`${ss.vxid}/…`))}</span>
        </span>
        {waiting && by.length > 0 && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-100">{lockLabels.blockedBy(by.map((b) => PIDS[b]).join(', '))}</span>}
      </div>
      <Transcript st={st} ss={ss} />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {lockStatements
          .filter((s) => s.id !== 'lock')
          .map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={waiting}
              onClick={() => onRun(s.id)}
              title={s.sql}
              className="rounded border border-white/15 bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-100 hover:border-sky-400/50 hover:bg-sky-400/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {s.label}
            </button>
          ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
        <label className="flex items-center gap-1">
          <span className="sr-only">{lockLabels.lockMode}</span>
          <select
            value={mode}
            disabled={waiting}
            onChange={(e) => setMode(e.target.value as TableMode)}
            className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-white disabled:opacity-40"
          >
            {TABLE_MODES.map((m) => (
              <option key={m} value={m}>
                {lockModes[m].sql}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={waiting}
          onClick={() => onRun('lock', mode)}
          className="rounded border border-white/15 bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-100 hover:border-sky-400/50 hover:bg-sky-400/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {lockStatements.find((s) => s.id === 'lock')!.label}
        </button>
        <label className="ml-auto flex items-center gap-1.5 font-mono">
          <input type="checkbox" checked={ss.lockTimeout} disabled={waiting} onChange={(e) => onTimeout(e.target.checked)} className="accent-sky-400" />
          {lockLabels.lockTimeout}
        </label>
        {waiting && <LabButton label={lockLabels.cancel} tone="rose" onClick={onCancel} />}
      </div>
    </section>
  )
}

/** The 8×8 conflict table, with the last request and the other sessions' held modes highlighted. */
function ConflictMatrix({ st }: { st: LockState }) {
  const req = st.lastRequest
  const heldByOthers = new Set<TableMode>(req ? SESSIONS.filter((s) => s !== req.s).flatMap((s) => st.sessions[s].tableLocks) : [])
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full border-separate border-spacing-[2px] text-[11px]">
        <thead>
          <tr>
            <th scope="col" className="px-1 text-left font-normal text-slate-400">
              {lockLabels.requested} ↓ · {lockLabels.held} →
            </th>
            {TABLE_MODES.map((m) => (
              <th key={m} scope="col" className={`px-1 py-1 text-center font-mono font-normal leading-tight ${heldByOthers.has(m) ? 'text-amber-200' : 'text-slate-400'}`} title={lockModes[m].takenBy}>
                {lockModes[m].sql}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TABLE_MODES.map((r) => {
            const isReq = req?.mode === r
            return (
              <tr key={r}>
                <th scope="row" className={`whitespace-nowrap px-1 text-left font-mono font-normal ${isReq ? 'text-sky-200' : 'text-slate-300'}`} title={`${lockLabels.takenBy}: ${lockModes[r].takenBy}`}>
                  {lockModes[r].sql}
                </th>
                {TABLE_MODES.map((c) => {
                  const x = tableConflict(r, c)
                  const hot = isReq && heldByOthers.has(c)
                  return (
                    <td
                      key={c}
                      className={`h-6 min-w-8 rounded text-center ${
                        hot ? (x ? 'bg-rose-500/40 text-rose-50 ring-1 ring-rose-300' : 'bg-emerald-500/30 text-emerald-50 ring-1 ring-emerald-300') : isReq ? (x ? 'bg-rose-500/20 text-rose-100' : 'bg-sky-400/10 text-slate-300') : x ? 'bg-white/[0.07] text-slate-300' : 'bg-transparent text-slate-600'
                      }`}
                      aria-label={`${lockModes[r].sql} / ${lockModes[c].sql}: ${x ? lockLabels.conflict : lockLabels.ok}`}
                    >
                      {x ? '✕' : '·'}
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

/** Three sessions, one table: table locks, row locks, the lock queue and deadlocks. */
export function LockLab() {
  const [st, setSt] = useState<LockState>(() => initialLocks())
  const [last, setLast] = useState<{ sql?: string; explain: string } | null>(null)

  const onRun = (s: SessionId, id: StatementId, mode?: TableMode) => {
    const info = lockStatements.find((x) => x.id === id)!
    setLast({ sql: lockSql(id, mode ? { mode } : undefined), explain: mode ? `${info.explain} ${lockLabels.takenBy}: ${lockModes[mode].takenBy}.` : info.explain })
    setSt((p) => run(p, s, { id, mode }))
  }

  const locks = pgLocks(st)
  const statWaits = (w: 'relation' | 'transaction') => st.log.filter((e) => e.kind === 'acquired' && e.what === w).length
  const log = st.log
    .slice(-14)
    .reverse()
    .map((e, i) => ({ key: `${st.log.length}-${i}`, when: `#${st.log.length - i}`, text: lockLogLine(e), tone: e.kind === 'deadlock' ? ('bad' as const) : e.kind === 'lockWait' ? ('warn' as const) : undefined }))

  return (
    <LabShell quizId="locks"
      title={lockInfo.title}
      intro={lockIntro}
      oracle={lockOracle}
      since={lockInfo.since}
      actions={<LabButton label={lockLabels.reset} onClick={() => { setSt(initialLocks()); setLast(null) }} />}
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 lg:grid-cols-3">
            {SESSIONS.map((id) => (
              <SessionPane
                key={id}
                st={st}
                ss={st.sessions[id]}
                onRun={(sid, mode) => onRun(id, sid, mode)}
                onCancel={() => setSt((p) => cancel(p, id))}
                onTimeout={(on) => {
                  setLast({ sql: lockSql(on ? 'setTimeout' : 'resetTimeout'), explain: lockChallenges.find((c) => c.id === 'timeout')!.explanation })
                  setSt((p) => setLockTimeout(p, id, on))
                }}
              />
            ))}
          </div>
          {last && <LastAction sql={last.sql} explain={last.explain} />}

          <Panel title={lockLabels.matrixTitle} note={lockLabels.matrixNote}>
            <ConflictMatrix st={st} />
          </Panel>

          <Panel title={lockLabels.logTitle}>
            <ServerLog lines={log} empty={lockLabels.logEmpty} />
          </Panel>

          <Panel title={lockLabels.dbaSees}>
            <div className="space-y-4">
              <MonitorTable {...lockMonitors.locks} rows={locks.map((l) => [PIDS[l.s], l.locktype, l.target, l.mode, l.granted ? 't' : 'f'])} />
              <MonitorTable
                {...lockMonitors.activity}
                rows={SESSIONS.map((id) => {
                  const ss = st.sessions[id]
                  const w = ss.wait
                  return [
                    PIDS[id],
                    ss.status === 'waiting' ? 'active' : lockLabels.status[ss.status],
                    w ? 'Lock' : 'Client',
                    w ? (w.kind === 'row' ? 'transactionid' : 'relation') : 'ClientRead',
                    `{${blockers(st, id).map((b) => PIDS[b]).join(',')}}`,
                  ]
                })}
              />
              <MonitorTable
                {...lockMonitors.rowlocks}
                rows={st.rows
                  .filter((r) => r.lockers.length)
                  .map((r) => [
                    `(0,${r.id})`,
                    r.multi ?? st.sessions[r.lockers[0].by].xid,
                    r.multi ? 't' : 'f',
                    `{${r.lockers.map((l) => st.sessions[l.by].xid).join(',')}}`,
                    `{${r.lockers.map((l) => `"${rowModeNames[l.mode]}"`).join(',')}}`,
                    `{${r.lockers.map((l) => PIDS[l.by]).join(',')}}`,
                  ])}
              />
              <MonitorTable {...lockMonitors.stat} rows={[['relation', statWaits('relation')], ['transactionid', statWaits('transaction')]]} />
            </div>
          </Panel>
        </div>

        <div className="min-w-0">
          <ChallengeList items={lockChallenges.map((c) => ({ ...c, done: st.flags.includes(c.flag) }))} />
        </div>
      </div>
    </LabShell>
  )
}
