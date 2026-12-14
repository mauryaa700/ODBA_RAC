import { useMemo } from 'react'
import { fmtSec, type DgState } from '../../simulation/dataGuardSimulator'
import { runDgmgrl } from '../../simulation/dgmgrl'
import type { DgStepSpec } from '../../types'
import { getDgWorld, useExplorerStore } from '../../store/useExplorerStore'
import { tr } from '../../i18n'

/** Extras on a Data Guard Learn step: DGMGRL output, the summary tables, the RPO/RTO card. */
export function DgStepExtras({ spec }: { spec: DgStepSpec }) {
  const dg = useExplorerStore((s) => getDgWorld(s))
  return (
    <div className="space-y-3">
      {spec.summary === 'failover' && <FailoverCard dg={dg} />}
      {spec.summary === 'modes' && <ModesTable />}
      {spec.summary === 'switchover' && <SwitchoverTable />}
      {spec.summary === 'adg' && <AdgTable />}
      {spec.dgmgrl && <DgmgrlOutput dg={dg} command={spec.dgmgrl} />}
    </div>
  )
}

export function DgmgrlOutput({ dg, command }: { dg: DgState; command: string }) {
  const lines = useMemo(() => runDgmgrl(dg, command).lines, [dg, command])
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('dgStepExtras.brokerOutputAtThisStep')}</div>
      <pre className="scroll-thin max-h-64 overflow-auto rounded-md border border-white/10 bg-black/60 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-slate-200">
        <span className="text-sky-300">DGMGRL&gt; {command};</span>
        {'\n'}
        {lines.join('\n')}
      </pre>
    </div>
  )
}

function FailoverCard({ dg }: { dg: DgState }) {
  const f = dg.lastFailover
  if (!f) return null
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-md border border-amber-400/40 bg-amber-500/[0.08] p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">{tr('dgStepExtras.rpoDataLost')}</div>
        <div className="text-lg font-bold text-white">{f.lostScn === 0 ? tr('dgStepExtras.zero') : `~${fmtSec(f.lostSec)}`}</div>
        <div className="text-[11px] text-slate-300">{f.lostScn === 0 ? tr('dgStepExtras.syncEveryCommittedTransactionWasAlready') : tr('dgStepExtras.scnsOfRedoNeverReachedThe', { v0: Math.round(f.lostScn).toLocaleString("en-US") })}</div>
      </div>
      <div className="rounded-md border border-sky-400/40 bg-sky-500/[0.08] p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">{tr('dgStepExtras.rtoOutage')}</div>
        <div className="text-lg font-bold text-white">{f.rtoSec !== null ? fmtSec(f.rtoSec) : '—'}</div>
        <div className="text-[11px] text-slate-300">{tr('dgStepExtras.fromTheDisasterToTheNew')}</div>
      </div>
    </div>
  )
}

const th = 'border-b border-white/10 px-2 py-1 text-left font-semibold text-slate-300'
const td = 'border-b border-white/5 px-2 py-1 align-top text-slate-200'

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-white/10">
      <table className="w-full text-[11px]">
        <thead className="bg-white/[0.04]">
          <tr>
            {head.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} className={i === 0 ? `${td} font-semibold text-white` : td}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ModesTable() {
  return (
    <Table
      head={[tr('dgStepExtras.mode'), tr('dgStepExtras.transport'), tr('dgStepExtras.commitSpeed'), tr('dgStepExtras.dataLossOnDisaster'), tr('dgStepExtras.ifTheStandbyIsUnreachable')]}
      rows={[
        [tr('dgStepExtras.maximumPerformance'), 'ASYNC', tr('dgStepExtras.fastestNeverWaitsForTheStandby'), tr('dgStepExtras.possibleTheTransportLagUsuallySeconds'), tr('dgStepExtras.primaryCarriesOnStandbyFallsBehind')],
        [tr('dgStepExtras.maximumAvailability'), 'SYNC (or FASTSYNC)', tr('dgStepExtras.waitsForTheStandbyAckOne'), tr('dgStepExtras.zeroWhileSynchronized'), tr('dgStepExtras.stallsUpToNetTimeoutThen')],
        [tr('dgStepExtras.maximumProtection'), 'SYNC', tr('dgStepExtras.waitsForTheStandbyAckOne'), tr('dgStepExtras.zeroGuaranteed'), tr('dgStepExtras.primaryShutsDownRatherThanRun')],
      ]}
    />
  )
}

function SwitchoverTable() {
  return (
    <Table
      head={['', tr('dgStepExtras.switchover'), tr('dgStepExtras.failover')]}
      rows={[
        [tr('dgStepExtras.when'), tr('dgStepExtras.plannedPatchingMaintenanceDrTest'), tr('dgStepExtras.unplannedThePrimaryIsLost')],
        [tr('dgStepExtras.dataLoss'), tr('dgStepExtras.none'), tr('dgStepExtras.noneWithSyncTheTransportLag')],
        [tr('dgStepExtras.oldPrimary'), tr('dgStepExtras.becomesAStandbyImmediately'), tr('dgStepExtras.mustBeReinstatedNeedsFlashbackDatabase')],
        [tr('dgStepExtras.command'), "SWITCHOVER TO 'hyd'", "FAILOVER TO 'hyd'"],
      ]}
    />
  )
}

function AdgTable() {
  return (
    <Table
      head={[tr('dgStepExtras.standbyState'), tr('dgStepExtras.usersCan'), tr('dgStepExtras.redoReceived'), tr('dgStepExtras.redoApplied')]}
      rows={[
        [tr('dgStepExtras.physicalStandbyMounted'), tr('dgStepExtras.nothingProtectionOnly'), tr('dgStepExtras.yes'), tr('dgStepExtras.yes')],
        ['Active Data Guard (READ ONLY WITH APPLY)', tr('dgStepExtras.runReadOnlyQueriesLicensedOption'), tr('dgStepExtras.yes'), tr('dgStepExtras.yes')],
        [tr('dgStepExtras.snapshotStandbyReadWrite'), tr('dgStepExtras.readAndWriteTestData'), tr('dgStepExtras.yes'), tr('dgStepExtras.noUntilConvertedBackTestChanges')],
      ]}
    />
  )
}
