import { tr } from '../../i18n'
/** Summary cards for the locks module steps. */
export function BlockingChainSummary() {
  return (
    <div className="space-y-2 text-[12px]">
      <div className="flex items-center justify-center gap-2 rounded-md bg-white/5 py-2 font-mono text-sm font-bold">
        <span className="text-sky-300">A (101)</span>
        <span className="text-slate-400">{tr('lockSummaries.blocks')}</span>
        <span className="text-red-300">B (102)</span>
        <span className="text-slate-400">,</span>
        <span className="text-emerald-300">C (103)</span>
      </div>
      <div>
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('lockSummaries.whatADbaRuns')}</div>
        <pre className="overflow-x-auto rounded-md border border-white/10 bg-black/50 p-2 font-mono text-[10.5px] leading-relaxed text-sky-200">{`SELECT sid, serial#, username, status, event,
       blocking_session, seconds_in_wait, sql_id
FROM   v$session
WHERE  blocking_session IS NOT NULL;

-- who is the blocker and what is it doing?
SELECT sid, serial#, username, status, event, prev_sql_id
FROM   v$session WHERE sid = 101;`}</pre>
      </div>
      <p className="text-slate-300">{tr('lockSummaries.askTheBlockingUserToCommit')}</p>
    </div>
  )
}

export function DeadlockAvoidSummary() {
  return (
    <div className="rounded-md border border-emerald-400/30 bg-emerald-500/[0.07] p-2.5 text-[12px]">
      <div className="mb-1 font-semibold text-emerald-300">{tr('lockSummaries.howToAvoidDeadlocks')}</div>
      <ul className="space-y-1 text-slate-200">
        <li>• <b>{tr('lockSummaries.alwaysLockRowsInTheSame')}</b> {tr('lockSummaries.inEveryProgramEGBy')}</li>
        <li>• <b>{tr('lockSummaries.keepTransactionsShort')}</b>{tr('lockSummaries.fewerLocksHeldForLessTime')}</li>
        <li>• <b>{tr('lockSummaries.indexForeignKeyColumns')}</b>{tr('lockSummaries.unindexedForeignKeysMakeDmlOn')}</li>
        <li>• <b>{tr('lockSummaries.handleOra00060')}</b> {tr('lockSummaries.inTheApplicationRollbackThenRetry')}</li>
      </ul>
      <p className="mt-2 text-[11px] text-slate-400">{tr('lockSummaries.rememberOracleRollsBackOnlyThe')}</p>
    </div>
  )
}

export function NowaitSummary() {
  return (
    <table className="w-full text-[11.5px] text-slate-200">
      <thead className="text-left text-[10.5px] uppercase tracking-wider text-slate-400">
        <tr>
          <th className="pb-1 font-semibold">{tr('lockSummaries.syntax')}</th>
          <th className="pb-1 font-semibold">{tr('lockSummaries.ifTheRowIsLocked')}</th>
        </tr>
      </thead>
      <tbody className="[&_td]:border-t [&_td]:border-white/10 [&_td]:py-1">
        <tr>
          <td className="font-mono">UPDATE / FOR UPDATE</td>
          <td>{tr('lockSummaries.waitsUntilTheHolderCommitsOr')}</td>
        </tr>
        <tr>
          <td className="font-mono">FOR UPDATE NOWAIT</td>
          <td>
            {tr('lockSummaries.failsAtOnce')} <span className="font-mono text-red-300">ORA-00054</span>
          </td>
        </tr>
        <tr>
          <td className="font-mono">FOR UPDATE WAIT n</td>
          <td>
            {tr('lockSummaries.waitsUpToNSecondsThen')} <span className="font-mono text-red-300">ORA-30006</span>
          </td>
        </tr>
      </tbody>
    </table>
  )
}
