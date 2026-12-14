import { vLock, vSession } from '../../simulation/lockSimulator'
import { getLockState, useExplorerStore } from '../../store/useExplorerStore'
import { SESSION_COLOR } from '../3d/locks/lockUi'
import { tr } from '../../i18n'

/** Live lock monitor that mimics V$SESSION and V$LOCK, rendered from the lock simulator. */
export function LockMonitor() {
  const lock = useExplorerStore((s) => getLockState(s))
  const sessions = vSession(lock)
  const locks = vLock(lock)
  return (
    <section aria-label={tr('lockMonitor.lockMonitor')} className="space-y-2 rounded-lg border border-white/10 bg-black/30 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('lockMonitor.lockMonitor')}</h3>
        <span className="font-mono text-[10px] text-slate-500">{tr('lockMonitor.simClockS', { v1: lock.t.toFixed(1) })}</span>
      </div>
      <div className="overflow-x-auto">
        <div className="mb-0.5 font-mono text-[10px] text-emerald-300">V$SESSION</div>
        <table className="w-full font-mono text-[10px] text-slate-300">
          <thead className="text-left text-slate-500">
            <tr>
              <th className="pr-2 font-normal">SID</th>
              <th className="pr-2 font-normal">STATUS</th>
              <th className="pr-2 font-normal">EVENT</th>
              <th className="pr-2 font-normal">BLOCKING_SESSION</th>
              <th className="font-normal">SECONDS_IN_WAIT</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((r) => (
              <tr key={r.sid} className={r.blockingSession ? 'text-red-300' : ''}>
                <td className="pr-2">
                  <span style={{ color: SESSION_COLOR[r.session] }}>{r.sid}</span> ({r.session})
                </td>
                <td className="pr-2">{r.status}</td>
                <td className="whitespace-nowrap pr-2">{r.event}</td>
                <td className="pr-2">{r.blockingSession ?? ''}</td>
                <td>{r.blockingSession ? r.secondsInWait : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto">
        <div className="mb-0.5 font-mono text-[10px] text-emerald-300">V$LOCK (TX / TM only)</div>
        {locks.length === 0 ? (
          <div className="font-mono text-[10px] text-slate-500">{tr('lockMonitor.noRowsSelected')}</div>
        ) : (
          <table className="w-full font-mono text-[10px] text-slate-300">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="pr-2 font-normal">SID</th>
                <th className="pr-2 font-normal">TYPE</th>
                <th className="pr-2 font-normal">LMODE</th>
                <th className="pr-2 font-normal">REQUEST</th>
                <th className="pr-2 font-normal">BLOCK</th>
                <th className="font-normal text-slate-600">{tr('lockMonitor.meaning')}</th>
              </tr>
            </thead>
            <tbody>
              {locks.map((r, i) => (
                <tr key={i} className={r.request ? 'text-red-300' : r.block ? 'text-amber-200' : ''}>
                  <td className="pr-2" style={{ color: SESSION_COLOR[r.session] }}>
                    {r.sid}
                  </td>
                  <td className="pr-2">{r.type}</td>
                  <td className="pr-2">{r.lmode}</td>
                  <td className="pr-2">{r.request}</td>
                  <td className="pr-2">{r.block}</td>
                  <td className="whitespace-nowrap text-slate-500">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-[10px] text-slate-500">{tr('lockMonitor.lmodeRequest3RowExclusiveSx')}</p>
    </section>
  )
}
