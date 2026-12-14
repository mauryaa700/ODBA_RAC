import { optionsUsedBy, scenarioById } from '../../data/scenarios'
import { getActiveSteps, useExplorerStore } from '../../store/useExplorerStore'
import { Toggle } from './Toggle'
import { DG_MODE_SCENARIOS } from '../../data/dgScenarios'
import type { ProtectionMode } from '../../simulation/dataGuardSimulator'
import type { RecoveryPath } from '../../simulation/maaOrchestrator'
import { tr } from '../../i18n'

/** MAA: the chapter choices (also on the step cards) and the Challenge button. */
function MaaControls() {
  const mode = useExplorerStore((s) => s.options.dgMode)
  const fsfo = useExplorerStore((s) => s.options.maaFsfo)
  const path = useExplorerStore((s) => s.options.maaPath)
  const { setMaaOption, startMaaChallenge } = useExplorerStore.getState()
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
      <label className="flex items-center gap-1.5">
        {tr('timeline.protection')}
        <select
          value={mode === 'MaxPerformance' ? 'ASYNC' : 'SYNC'}
          onChange={(e) => setMaaOption('dgMode', e.target.value === 'SYNC' ? 'MaxAvailability' : 'MaxPerformance')}
          className="h-7 rounded-md border border-white/10 bg-surface-2 px-1.5 text-xs text-slate-100"
        >
          <option value="SYNC">{tr('timeline.maxAvailabilitySync')}</option>
          <option value="ASYNC">{tr('timeline.maxPerformanceAsync')}</option>
        </select>
      </label>
      <Toggle checked={fsfo} onChange={(v) => setMaaOption('maaFsfo', v)} label={tr('timeline.fsfoObserver')} />
      <label className="flex items-center gap-1.5">
        {tr('timeline.ch3Recovery')}
        <select value={path} onChange={(e) => setMaaOption('maaPath', e.target.value as RecoveryPath)} className="h-7 rounded-md border border-white/10 bg-surface-2 px-1.5 text-xs text-slate-100">
          <option value="flashbackDrop">{tr('timeline.flashbackDrop')}</option>
          <option value="flashbackDb">{tr('timeline.flashbackDatabase')}</option>
          <option value="rman">RMAN RECOVER TABLE</option>
          <option value="delayed">{tr('timeline.delayedStandby')}</option>
        </select>
      </label>
      <button type="button" onClick={startMaaChallenge} className="rounded-md border border-violet-400/60 bg-violet-500/25 px-2 py-1 text-[11px] font-bold text-violet-100 hover:bg-violet-500/40">
        {tr('timeline.challenge')}
      </button>
    </div>
  )
}

function RacControls() {
  const grd = useExplorerStore((s) => s.racGrd)
  return <Toggle checked={grd} onChange={(v) => useExplorerStore.getState().setRacGrd(v)} label={tr('timeline.grdOverlayBlockMasters')} />
}

/** Bottom bar: clickable step progress + simulation switches. */
export function Timeline() {
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const options = useExplorerStore((s) => s.options)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const undoLab = useExplorerStore((s) => s.undoLab)
  const steps = getActiveSteps({ scenarioId, options, undoLab })
  const { goToStep, setOption } = useExplorerStore.getState()
  const used = optionsUsedBy(scenarioById[scenarioId])
  const scenario = scenarioById[scenarioId]
  const usesRelease = scenario.steps.some((st) => st.condition?.startsWith('release'))
  if (scenario.planSandbox) {
    return (
      <div className="border-t border-white/10 bg-surface/90 px-4 py-3 text-xs text-slate-300" role="region" aria-label={tr('timeline.indexLab')}>
        <b className="text-amber-200">{tr('timeline.indexLab2')}</b> {tr('timeline.changeTheTablePredicateIndexesAnd')} <b>{tr('timeline.animate')}</b> {tr('timeline.toRaceBothAccessPaths')}
      </div>
    )
  }
  if (scenario.dgSandbox) {
    return (
      <div className="border-t border-white/10 bg-surface/90 px-4 py-3 text-xs text-slate-300" role="region" aria-label={tr('timeline.dataGuardSandbox')}>
        <b className="text-amber-200">{tr('timeline.dataGuardSandbox2')}</b> {tr('timeline.driveTheConfigurationWithTheControls')}
      </div>
    )
  }
  if (scenario.racSandbox) {
    return (
      <div className="border-t border-white/10 bg-surface/90 px-4 py-3 text-xs text-slate-300" role="region" aria-label={tr('timeline.racSandbox')}>
        <b className="text-amber-200">{tr('timeline.racSandbox2')}</b> {tr('timeline.addKillAndRestartNodesCut')}
      </div>
    )
  }
  if (scenario.lockSandbox) {
    return (
      <div className="border-t border-white/10 bg-surface/90 px-4 py-3 text-xs text-slate-300" role="region" aria-label={tr('timeline.lockLab')}>
        <b className="text-amber-200">{tr('timeline.lockLab2')}</b> {tr('timeline.driveSessionsABAndC')}
      </div>
    )
  }

  return (
    <div className="border-t border-white/10 bg-surface/90 px-4 py-2.5 backdrop-blur" role="region" aria-label={tr('timeline.scenarioSteps')}>
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300" aria-live="off">
          {stepIndex < 0 ? tr('timeline.pressPlayOrClickAStep') : tr('timeline.stepOf', { v0: stepIndex + 1, length: steps.length })}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-5">
          {scenario.module === 'dataguard' && <DgControls modes={DG_MODE_SCENARIOS.has(scenario.id)} />}
          {scenario.module === 'rac' && <RacControls />}
          {scenario.module === 'maa' && <MaaControls />}
          {usesRelease && (
            <div className="flex items-center gap-2 text-xs text-slate-300" role="radiogroup" aria-label={tr('timeline.howSessionAReleasesItsLock')}>
              {tr('timeline.howAReleasesItsLock')}
              {(
                [
                  ['commit', tr('timeline.aCommits')],
                  ['rollback', tr('timeline.aRollsBackInstead')],
                  ['kill', tr('timeline.dbaKillsSessionA')],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={options.lockRelease === v}
                  onClick={() => setOption('lockRelease', v)}
                  className={`rounded-md border px-2 py-1 text-[11px] ${
                    options.lockRelease === v ? 'border-sky-400 bg-sky-500/25 text-sky-100' : 'border-white/15 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {used.includes('sharedServer') && (
            <Toggle
              checked={options.sharedServer}
              onChange={(v) => setOption('sharedServer', v)}
              label={tr('timeline.sharedServerModeDispatchers')}
              title={tr('timeline.onDispatchersSharedServerProcessesOff')}
            />
          )}
          {used.includes('archivelog') && (
            <Toggle
              checked={options.archivelog}
              onChange={(v) => setOption('archivelog', v)}
              label="ARCHIVELOG mode"
              title={tr('timeline.onArcnArchivesFilledRedoGroups')}
            />
          )}
          {used.includes('softParse') && (
          <Toggle
            checked={options.softParse}
            onChange={(v) => setOption('softParse', v)}
            label={tr('timeline.simulateStatementAlreadyParsedSoftParse')}
            title={tr('timeline.onTheCursorIsFoundIn')}
          />
          )}
          {used.includes('cacheHit') && (
          <Toggle
            checked={options.cacheHit}
            onChange={(v) => setOption('cacheHit', v)}
            label={tr('timeline.simulateBlockAlreadyInCacheCache')}
            title={tr('timeline.onSkipTheDiskReadOff')}
          />
          )}
        </div>
      </div>
      <ol
        className="scroll-thin flex gap-1.5 overflow-x-auto pb-1 md:overflow-visible md:pb-0"
        aria-label={tr('timeline.stepsUseTheLeftAndRight')}
        onKeyDown={(e) => {
          // Arrow keys move focus between step buttons.
          const buttons = Array.from(e.currentTarget.querySelectorAll('button'))
          const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
          if (i < 0) return
          let j = -1
          if (e.key === 'ArrowRight') j = Math.min(buttons.length - 1, i + 1)
          if (e.key === 'ArrowLeft') j = Math.max(0, i - 1)
          if (e.key === 'Home') j = 0
          if (e.key === 'End') j = buttons.length - 1
          if (j >= 0) {
            e.preventDefault()
            e.stopPropagation()
            buttons[j].focus()
            goToStep(j)
          }
        }}
      >
        {steps.map((step, i) => {
          const done = i < stepIndex
          const current = i === stepIndex
          return (
            <li key={step.id} className="min-w-[120px] flex-1 md:min-w-0">
              <button
                type="button"
                onClick={() => goToStep(i)}
                title={step.title}
                aria-label={tr('timeline.stepOf2', { v0: i + 1, length: steps.length, v2: step.branchLabel ? ` (${step.branchLabel})` : '', title: step.title })}
                aria-current={current ? 'step' : undefined}
                className={[
                  'group flex w-full flex-col gap-1 rounded-md border px-2 py-1.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300',
                  current
                    ? 'border-sky-400 bg-sky-500/20 shadow-[0_0_16px_rgba(56,189,248,0.35)]'
                    : done
                      ? 'border-sky-700/50 bg-sky-900/20 hover:bg-sky-800/30'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/10',
                ].join(' ')}
              >
                <div className={`h-1 rounded-full ${current ? 'bg-sky-400' : done ? 'bg-sky-700' : 'bg-slate-700'}`} />
                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] font-bold ${current ? 'text-sky-300' : 'text-slate-500'}`}>{i + 1}</span>
                  {step.branchLabel && (
                    <span className="rounded bg-amber-400/20 px-1 text-[9px] font-semibold uppercase text-amber-300">{step.branchLabel}</span>
                  )}
                </div>
                <span className={`truncate text-[11px] ${current ? 'text-white' : 'text-slate-400'}`}>{step.title}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Data Guard Learn: protection mode (for DG3/DG6) and the WAN latency slider. */
function DgControls({ modes }: { modes: boolean }) {
  const mode = useExplorerStore((s) => s.options.dgMode)
  const latency = useExplorerStore((s) => s.dgLatencyMs)
  const { setOption, setDgLatency } = useExplorerStore.getState()
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
      {modes && (
        <div className="flex items-center gap-1.5" role="radiogroup" aria-label={tr('timeline.protectionMode')}>
          {tr('timeline.mode')}
          {(
            [
              [tr('timeline.maxperformance'), tr('timeline.maxPerformanceAsync')],
              [tr('timeline.maxavailability'), tr('timeline.maxAvailabilitySync')],
              [tr('timeline.maxprotection'), tr('timeline.maxProtectionSync')],
            ] as [ProtectionMode, string][]
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={mode === v}
              onClick={() => setOption('dgMode', v)}
              className={`rounded-md border px-2 py-1 text-[11px] ${mode === v ? 'border-sky-400 bg-sky-500/25 text-sky-100' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2" title={tr('timeline.oneWayWanLatencyBetweenThe')}>
        {tr('timeline.wanLatency')}
        <input type="range" min={1} max={200} step={1} value={latency} onChange={(e) => setDgLatency(Number(e.target.value))} className="w-24" aria-label={tr('timeline.wanLatencyInMilliseconds')} />
        <span className="w-12 tabular-nums text-slate-100">{tr('timeline.ms', { latency })}</span>
      </label>
    </div>
  )
}
