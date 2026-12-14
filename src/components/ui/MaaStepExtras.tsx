import type { ConsoleResult } from '../../engine/caseTypes'
import { runDgmgrl } from '../../simulation/dgmgrl'
import { runRacCommand } from '../../simulation/racConsole'
import { fmtSec } from '../../simulation/dataGuardSimulator'
import { maaUsers, ordersAt, primarySite, type MaaSite, type MaaState, type MaaWhere, type RecoveryPath } from '../../simulation/maaOrchestrator'
import type { MaaStepSpec } from '../../types'
import { getMaaWorld, useExplorerStore } from '../../store/useExplorerStore'
import { ConsoleOutput } from './RacStepExtras'
import { Toggle } from './Toggle'
import { WhoSavedYouBadge } from './WhoSavedYouBadge'
import { tr, tp } from '../../i18n'

/** Extras on an MAA step: chapter choices, the table status, recovery results, badges and command output. */
export function MaaStepExtras({ spec }: { spec: MaaStepSpec }) {
  const maa = useExplorerStore((s) => getMaaWorld(s))
  return (
    <div className="space-y-3">
      {spec.card === 'tour' && <TourCard />}
      {spec.card === 'protection' && <ProtectionCard />}
      {spec.card === 'mistake' && <MistakeCard maa={maa} />}
      {spec.card === 'paths' && <PathsCard maa={maa} />}
      {spec.card === 'badge' && <WhoSavedYouBadge badges={maa.badges} />}
      {spec.card === 'matrix' && <MatrixCard />}
      {spec.cmds?.map((c) => <MaaCommand key={c} maa={maa} command={c} />)}
    </div>
  )
}

/** Runs a step's command against the orchestrator's simulators (DGMGRL → Data Guard, srvctl / crsctl / olsnodes → RAC). */
export function MaaCommand({ maa, command }: { maa: MaaState; command: string }) {
  const { prompt, cmd, result } = runMaaCommand(maa, command)
  return <ConsoleOutput prompt={prompt} command={cmd} result={result} />
}

export function runMaaCommand(maa: MaaState, command: string): { prompt: string; cmd: string; result: ConsoleResult } {
  if (command.startsWith('DGMGRL>')) {
    const cmd = command.replace(/^DGMGRL>\s*/, '')
    const r = runDgmgrl(maa.dg, cmd)
    return { prompt: 'DGMGRL> ', cmd, result: { text: r.lines, error: r.error } }
  }
  if (command.startsWith('$')) {
    const cmd = command.replace(/^\$\s*/, '')
    const m = /-db (mum|hyd)\b/.exec(cmd)
    const site: MaaSite = (m?.[1] as MaaSite) ?? primarySite(maa) ?? 'mum'
    if (!maa.storageUp[site]) return { prompt: '$ ', cmd, result: { text: [tr('maaStepExtras.crs4535CannotCommunicateWithCluster'), tr('maaStepExtras.siteIsDown', { site })], error: true } }
    const r = runRacCommand(maa.rac[site], cmd.replace(/-db (mum|hyd)\b/, '-db orcl'))
    return { prompt: '$ ', cmd, result: r.result }
  }
  const sql = command.replace(/^SQL>\s*/, '')
  return { prompt: command.startsWith('RMAN>') ? '' : 'SQL> ', cmd: sql, result: { message: '' } }
}

function TourCard() {
  const rows: [string, string, string][] = [
    ['RAC', tr('maaStepExtras.serverInstanceFailureRollingMaintenance'), 'text-fuchsia-200'],
    [tr('maaStepExtras.dataGuard'), tr('maaStepExtras.siteDisasterStorageCorruptionSeparateCop'), 'text-emerald-200'],
    [tr('maaStepExtras.flashbackRman'), tr('maaStepExtras.humanAndLogicalErrorsWhichRac'), 'text-amber-200'],
  ]
  return (
    <div className="rounded-md border border-white/10 bg-white/[0.03] p-2.5">
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('maaStepExtras.whoProtectsAgainstWhat')}</div>
      <ul className="space-y-1 text-xs">
        {rows.map(([t, w, c]) => (
          <li key={t}>
            <b className={c}>{t}</b> <span className="text-slate-300">→ {w}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ProtectionCard() {
  const mode = useExplorerStore((s) => s.options.dgMode)
  const fsfo = useExplorerStore((s) => s.options.maaFsfo)
  const { setMaaOption } = useExplorerStore.getState()
  const sync = mode !== 'MaxPerformance'
  const opt = (on: boolean, label: string, sub: string, pick: () => void) => (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={pick}
      className={`flex-1 rounded-md border px-2 py-1.5 text-left ${on ? 'border-sky-400 bg-sky-500/20' : 'border-white/15 hover:bg-white/10'}`}
    >
      <div className="text-xs font-bold text-white">{label}</div>
      <div className="text-[10.5px] text-slate-400">{sub}</div>
    </button>
  )
  return (
    <div className="space-y-2 rounded-md border border-sky-400/30 bg-sky-500/[0.06] p-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">{tr('maaStepExtras.chooseBeforeTheDisaster')}</div>
      <div className="flex gap-1.5" role="radiogroup" aria-label={tr('maaStepExtras.protectionMode')}>
        {opt(sync, tr('maaStepExtras.maximumAvailabilitySync'), tr('maaStepExtras.commitWaitsForHyderabadRpo0'), () => setMaaOption('dgMode', 'MaxAvailability'))}
        {opt(!sync, tr('maaStepExtras.maximumPerformanceAsync'), tr('maaStepExtras.redoSentJustAfterCommitRpo'), () => setMaaOption('dgMode', 'MaxPerformance'))}
      </div>
      <Toggle checked={fsfo} onChange={(v) => setMaaOption('maaFsfo', v)} label={tr('maaStepExtras.startTheObserverFastStartFailover')} />
      <p className="text-[11px] text-slate-400">{tr('maaStepExtras.changingAChoiceReplaysTheScenario')}</p>
    </div>
  )
}

const WHERE_LABEL: Record<MaaWhere, string> = { get mum() { return tr('maaStepExtras.mumbaiPrimaryOrcl1Orcl2') }, get hyd() { return tr('maaStepExtras.hyderabadStandby') }, get hyd2() { return tr('maaStepExtras.hyd2Delaymins60') } }

function OrdersList({ maa }: { maa: MaaState }) {
  return (
    <ul className="space-y-0.5 font-mono text-[11px]">
      {(['mum', 'hyd', 'hyd2'] as MaaWhere[]).map((w) => {
        const t = ordersAt(maa, w)
        return (
          <li key={w} className={!t ? 'text-slate-500' : t.present ? 'text-emerald-300' : 'text-red-300'}>
            {!t ? '–' : t.present ? '✓' : '✕'} {WHERE_LABEL[w]}: {!t ? tr('maaStepExtras.notReachable') : t.present ? tr('maaStepExtras.ordersRows', { v0: t.rows.toLocaleString('en-US') }) : tr('maaStepExtras.ordersDropped')}
          </li>
        )
      })}
    </ul>
  )
}

function MistakeCard({ maa }: { maa: MaaState }) {
  const purge = useExplorerStore((s) => s.options.maaPurge)
  return (
    <div className="space-y-2 rounded-md border border-red-400/30 bg-red-500/[0.06] p-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-red-300">{tr('maaStepExtras.whereIsOrdersNow')}</div>
      <OrdersList maa={maa} />
      <Toggle checked={purge} onChange={(v) => useExplorerStore.getState().setMaaOption('maaPurge', v)} label={tr('maaStepExtras.theUserTypedDropTableOrders')} />
    </div>
  )
}

const PATHS: { id: RecoveryPath; label: string; sub: string }[] = [
  { id: 'flashbackDrop', get label() { return tr('maaStepExtras.aFlashbackDrop') }, sub: 'FLASHBACK TABLE … TO BEFORE DROP' },
  { id: 'flashbackDb', get label() { return tr('maaStepExtras.bFlashbackDatabase') }, get sub() { return tr('maaStepExtras.rewindToRestorePointBeforeRelease') } },
  { id: 'rman', label: 'c) RMAN', sub: 'RECOVER TABLE … UNTIL TIME' },
  { id: 'delayed', get label() { return tr('maaStepExtras.dDelayedStandby') }, get sub() { return tr('maaStepExtras.copyOrdersBackFromHyd2') } },
]

function PathsCard({ maa }: { maa: MaaState }) {
  const path = useExplorerStore((s) => s.options.maaPath)
  const purge = useExplorerStore((s) => s.options.maaPurge)
  const { setMaaOption } = useExplorerStore.getState()
  const r = maa.recovery
  return (
    <div className="space-y-2 rounded-md border border-amber-400/30 bg-amber-500/[0.06] p-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">{tr('maaStepExtras.pickARecoveryPath')}</div>
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={tr('maaStepExtras.recoveryPath')}>
        {PATHS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={path === p.id}
            onClick={() => setMaaOption('maaPath', p.id)}
            className={`rounded-md border px-2 py-1 text-left ${path === p.id ? 'border-amber-400 bg-amber-500/20' : 'border-white/15 hover:bg-white/10'}`}
          >
            <div className="text-xs font-bold text-white">{p.label}</div>
            <div className="font-mono text-[9.5px] text-slate-400">{p.sub}</div>
          </button>
        ))}
      </div>
      <Toggle checked={purge} onChange={(v) => setMaaOption('maaPurge', v)} label={tr('maaStepExtras.tableWasDroppedWithPurge')} />
      {r && (
        <div className={`rounded-md border p-2 ${r.ok ? 'border-emerald-400/40 bg-emerald-500/10' : 'border-red-400/50 bg-red-500/10'}`}>
          <div className={`text-xs font-bold ${r.ok ? 'text-emerald-200' : 'text-red-200'}`}>{r.ok ? tr('maaStepExtras.ordersRecovered') : tr('maaStepExtras.thisPathFailed')}</div>
          {r.error && <p className="mt-0.5 font-mono text-[11px] text-red-200">{tp(r.error)}</p>}
          {r.ok && <p className="mt-0.5 text-[12px] leading-snug text-slate-200">{tp(r.tradeOff)}</p>}
          <pre className="scroll-thin mt-1.5 overflow-x-auto rounded bg-black/50 px-2 py-1 font-mono text-[10px] leading-relaxed text-sky-200">{r.commands.join('\n')}</pre>
        </div>
      )}
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('maaStepExtras.afterThisPath')}</div>
      <OrdersList maa={maa} />
    </div>
  )
}

function MatrixCard() {
  const open = useExplorerStore((s) => s.maaMatrixOpen)
  const { setMaaMatrixOpen, startMaaChallenge } = useExplorerStore.getState()
  return (
    <div className="flex flex-wrap gap-2">
      {!open && (
        <button type="button" onClick={() => setMaaMatrixOpen(true)} className="rounded-md border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/35">
          {tr('maaStepExtras.showTheMatrix')}
        </button>
      )}
      <button type="button" onClick={startMaaChallenge} className="rounded-md border border-violet-400/60 bg-violet-500/25 px-3 py-1.5 text-xs font-bold text-violet-100 hover:bg-violet-500/40">
        {tr('maaStepExtras.startTheChallenge')}
      </button>
    </div>
  )
}

/** One-line RPO / RTO summary used by the 2D view. */
export function maaSummaryLine(maa: MaaState): string {
  const users = maaUsers(maa)
  const working = users.filter((u) => u.state !== 'lost').length
  return `${working}/${users.length} users working · apply lag ${fmtSec(Math.max(0, (maa.dg.primaryScn - maa.dg.appliedScn) / Math.max(1, maa.dg.txPerSec * 3)))}`
}
