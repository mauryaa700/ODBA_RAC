import { clock, getUndoSimulation } from '../../simulation/undoSimulator'
import { getWorldState, useExplorerStore } from '../../store/useExplorerStore'
import type { UndoWorldState } from '../../types'
import { Toggle } from './Toggle'
import { tr } from '../../i18n'

const OTHER_ROWS: [string, string, number][] = [
  ['7369', 'SMITH', 800],
  ['7566', 'JONES', 2975],
]

/** Session A's view vs Session B's view of the EMP table, updated live per step. */
export function SessionCompareView() {
  const undo = useExplorerStore((s) => getWorldState(s).undo)
  const splitView = useExplorerStore((s) => s.splitView)
  const setSplitView = useExplorerStore((s) => s.setSplitView)
  if (!undo) return null
  return (
    <section aria-label={tr('sessionCompareView.sessionAAndSessionBViews')} className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('sessionCompareView.whatEachSessionSees')}</h3>
        <Toggle checked={splitView} onChange={setSplitView} label={tr('sessionCompareView.splitView')} />
      </div>
      {splitView && (
        <div className="grid grid-cols-2 gap-2">
          <SessionTable
            title={tr('sessionCompareView.sessionA')}
            subtitle={undo.snapshotScn ? tr('sessionCompareView.asOfScn', { snapshotScn: undo.snapshotScn }) : tr('sessionCompareView.noQueryYet')}
            color="#60a5fa"
            value={aValue(undo)}
            note={aNote(undo)}
          />
          <SessionTable title={tr('sessionCompareView.sessionB')} subtitle={bSubtitle(undo)} color="#f87171" value={bValue(undo)} note={bNote(undo)} />
        </div>
      )}
      {splitView && (
        <p className="text-[11px] leading-snug text-slate-400">
          {tr('sessionCompareView.currentBlockInTheBufferCache')} <b className={undo.dataSal === 5000 ? 'text-slate-200' : 'text-red-300'}>{undo.dataSal}</b>
          {undo.clone === 'applied' && (
            <>
              {' '}
              {tr('sessionCompareView.crCloneForASal')} <b className="text-sky-300">5000</b>
            </>
          )}
        </p>
      )}
    </section>
  )
}

function aValue(u: UndoWorldState): string {
  if (u.aSees === 'ORA-01555') return 'ORA-01555'
  if (u.aSees !== '?') return u.aSees
  return u.snapshotScn ? tr('sessionCompareView.notReadYet') : '—'
}
function aNote(u: UndoWorldState): string {
  if (u.aSees === 'ORA-01555') return tr('sessionCompareView.queryFailedTheUndoNeededFor')
  if (u.aSees === '5000') return tr('sessionCompareView.rebuiltFromUndoCrClone')
  if (u.warning) return tr('sessionCompareView.blockIsNewerThanScn1000')
  return u.snapshotScn ? tr('sessionCompareView.everyRowMustLookAsOf') : ''
}
function bValue(u: UndoWorldState): string {
  return u.bSees
}
function bSubtitle(u: UndoWorldState): string {
  return u.bTxn === 'active' ? tr('sessionCompareView.ownUncommittedChange') : u.bTxn === 'committed' ? 'after COMMIT (SCN 1005)' : tr('sessionCompareView.latestCommittedData')
}
function bNote(u: UndoWorldState): string {
  if (u.bTxn === 'active') return tr('sessionCompareView.bSeesItsOwnChangeOthers')
  if (u.bTxn === 'committed') return tr('sessionCompareView.committedNewQueriesSee9000')
  return ''
}

function SessionTable({ title, subtitle, color, value, note }: { title: string; subtitle: string; color: string; value: string; note: string }) {
  const isError = value.startsWith('ORA')
  return (
    <div className="rounded-md border p-2" style={{ borderColor: `${color}66`, background: `${color}0d` }}>
      <div className="text-xs font-semibold" style={{ color }}>
        {title}
      </div>
      <div className="mb-1 text-[10px] text-slate-400">{subtitle}</div>
      <table className="w-full font-mono text-[10.5px] text-slate-300">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="font-normal">EMPNO</th>
            <th className="font-normal">SAL</th>
          </tr>
        </thead>
        <tbody>
          {OTHER_ROWS.map(([no, , sal]) => (
            <tr key={no}>
              <td>{no}</td>
              <td>{sal}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td>7839</td>
            <td className={isError ? 'text-red-400' : value === '5000' ? 'text-emerald-300' : value.startsWith('9000') ? 'text-red-300' : 'text-slate-400'}>{value}</td>
          </tr>
        </tbody>
      </table>
      {note && <div className="mt-1 text-[10px] leading-snug text-slate-400">{note}</div>}
    </div>
  )
}

/** Final split-screen card: what A saw vs what B saw. */
export function ReadConsistencySummary() {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 text-[12px]">
        <div className="rounded-md border border-sky-400/50 bg-sky-500/10 p-2.5">
          <div className="font-semibold text-sky-300">{tr('sessionCompareView.sessionASaw')}</div>
          <div className="mt-1 font-mono text-lg font-bold text-white">SAL 5000</div>
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-300">
            <li>{tr('sessionCompareView.dataAsOfScn1000')}</li>
            <li>{tr('sessionCompareView.fromACrCloneBuiltWith')}</li>
            <li>{tr('sessionCompareView.neverWaitedForB')}</li>
          </ul>
        </div>
        <div className="rounded-md border border-red-400/50 bg-red-500/10 p-2.5">
          <div className="font-semibold text-red-300">{tr('sessionCompareView.sessionBSaw')}</div>
          <div className="mt-1 font-mono text-lg font-bold text-white">SAL 9000</div>
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-300">
            <li>{tr('sessionCompareView.itsOwnChangeThenCommittedAt')}</li>
            <li>{tr('sessionCompareView.theCurrentBlock')}</li>
            <li>{tr('sessionCompareView.neverWaitedForA')}</li>
          </ul>
        </div>
      </div>
      <p className="rounded-md bg-emerald-500/10 px-2.5 py-1.5 text-[12px] text-emerald-200">
        {tr('sessionCompareView.sessionASawConsistentDataAs')}
      </p>
    </div>
  )
}

/** Causes & fixes card for ORA-01555, using the actual simulation numbers. */
export function Ora01555Summary() {
  const lab = useExplorerStore((s) => s.undoLab)
  const sim = getUndoSimulation(lab)
  const lostAt = sim.beforeImageLostAt
  const reason =
    lostAt === null
      ? ''
      : lostAt - 10 >= sim.effectiveRetention
        ? tr('sessionCompareView.bSUndoHadAlreadyExpired', { v0: clock(sim.effectiveRetention), v1: clock(lab.queryDuration), v2: clock(lostAt) })
        : tr('sessionCompareView.theTablespaceWasFullSoOracle', { v0: clock(lostAt) })
  return (
    <div className="space-y-2 text-[12px]">
      <div className="rounded-md border border-red-400/40 bg-red-500/10 p-2.5 text-slate-200">
        <div className="mb-1 font-semibold text-red-300">{tr('sessionCompareView.whatHappenedInThisRun')}</div>
        {reason}
      </div>
      <div className="rounded-md border border-emerald-400/30 bg-emerald-500/[0.07] p-2.5">
        <div className="mb-1 font-semibold text-emerald-300">{tr('sessionCompareView.fixesTryThemInTheUndo')}</div>
        <ul className="space-y-1 text-slate-200">
          <li>• <b>{tr('sessionCompareView.increaseTheUndoTablespace')}</b> {tr('sessionCompareView.orEnable')} <b>AUTOEXTEND</b> {tr('sessionCompareView.soCommittedUndoIsNotReused')}</li>
          <li>• <b>Increase UNDO_RETENTION</b> {tr('sessionCompareView.toAtLeastTheLongestQuery')} <b>RETENTION GUARANTEE</b> {tr('sessionCompareView.ifNeededNewTransactionsMayThen')}</li>
          <li>• <b>{tr('sessionCompareView.tuneTheLongQuery')}</b> {tr('sessionCompareView.soItFinishesFasterAndNeeds')}</li>
          <li>
            • <b>{tr('sessionCompareView.avoidFetchAcrossCommit')}</b>{tr('sessionCompareView.donTCommitInsideALoop')}
          </li>
        </ul>
      </div>
    </div>
  )
}
