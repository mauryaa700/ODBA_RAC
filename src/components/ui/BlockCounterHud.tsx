import { useState } from 'react'
import { countersAt, usePlanAnimStore, type SideCounters } from '../../animation/planAnim'
import { choosePlan, fullScanWork, indexWork, type PlanSettings } from '../../simulation/planSimulator'
import { getCurrentStep, getPlanSettings, useExplorerStore } from '../../store/useExplorerStore'
import { Toggle } from './Toggle'
import { tr } from '../../i18n'

const n = (v: number) => Math.round(v).toLocaleString('en-US')
const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`)

/** Shared HUD of the split view: live counters of both sides, speed, race, cache toggle, comparison card. */
export function BlockCounterHud() {
  const settings = useExplorerStore((s) => getPlanSettings(s))
  const spec = useExplorerStore((s) => getCurrentStep(s)?.plan)
  const sandbox = useExplorerStore((s) => s.scenarioId === 'index-lab')
  const speed = useExplorerStore((s) => s.speed)
  const left = usePlanAnimStore((s) => s.left)
  const right = usePlanAnimStore((s) => s.right)
  const raceDone = usePlanAnimStore((s) => s.raceDone)
  const racing = usePlanAnimStore((s) => s.racing)
  const [open, setOpen] = useState(true)
  const { setSpeed, planRace, setPlanLab } = useExplorerStore.getState()
  const c = countersAt(settings, left, spec?.right === 'ignored' ? 0 : right)
  const plan = choosePlan(settings)
  const showCompare = !!spec?.compare || raceDone
  if (spec?.layout === 'tree') return null

  return (
    <div className="pointer-events-none absolute inset-x-0 top-14 z-30 flex justify-start px-2 xl:top-2">
      <div className="pointer-events-auto w-full max-w-[560px] rounded-lg border border-white/10 bg-surface/88 px-3 py-2 text-xs shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" onClick={() => setOpen(!open)} className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 hover:text-white" aria-expanded={open}>
            {tr('blockCounterHud.blockCounters')} {open ? '▾' : '▸'}
          </button>
          <span className="text-slate-400">
            {tr('blockCounterHud.optimizerPicks')}{' '}
            <b className={plan.path === 'TABLE ACCESS FULL' ? 'text-sky-300' : 'text-violet-300'}>{plan.path}</b>
          </span>
          <div className="ml-auto flex items-center gap-2">
            <label className="flex items-center gap-1 text-slate-400" title={tr('blockCounterHud.animationSpeed')}>
              {tr('blockCounterHud.speed')}
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="h-6 rounded border border-white/10 bg-surface-2 px-1 text-[11px] text-slate-100"
                aria-label={tr('blockCounterHud.animationSpeed')}
              >
                {[0.5, 1, 1.5, 2, 2.5].map((v) => (
                  <option key={v} value={v}>
                    {v}x
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={planRace}
              className="h-6 rounded-md border border-amber-400/50 bg-amber-400/15 px-2 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/30"
              title={tr('blockCounterHud.runBothAccessPathsAtThe')}
            >
              {racing ? tr('blockCounterHud.racing') : sandbox ? tr('blockCounterHud.animate') : tr('blockCounterHud.race')}
            </button>
          </div>
        </div>
        {open && (
          <>
            <div className="mt-2 grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-0.5 font-mono text-[11px]" aria-live="polite" aria-atomic="true" role="status">
              <span />
              <span className="font-sans text-[10.5px] font-semibold uppercase text-sky-300">{tr('blockCounterHud.fullTableScan')}</span>
              <span className="font-sans text-[10.5px] font-semibold uppercase text-violet-300">{tr('blockCounterHud.indexAccess')}</span>
              <Row label={tr('blockCounterHud.consistentGets')} a={n(c.full.logicalReads)} b={c.index ? n(c.index.logicalReads) : '—'} />
              <Row label={tr('blockCounterHud.physicalReads')} a={n(c.full.physicalReads)} b={c.index ? n(c.index.physicalReads) : '—'} />
              <Row label={tr('blockCounterHud.iOCalls')} a={n(c.full.ioCalls)} b={c.index ? n(c.index.ioCalls) : '—'} />
              <Row label={tr('blockCounterHud.elapsedSim')} a={ms(c.full.elapsedMs)} b={c.index ? ms(c.index.elapsedMs) : '—'} />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <Toggle
                checked={settings.cache === 'warm'}
                onChange={(v) => setPlanLab({ cache: v ? 'warm' : 'cold' })}
                label={tr('blockCounterHud.blocksAlreadyInBufferCache')}
                title={tr('blockCounterHud.warmCacheLogicalReadsOnlyNo')}
              />
              <span className="text-[10px] text-slate-500">{tr('blockCounterHud.simulatedTimes5MsSingleBlock')}</span>
            </div>
          </>
        )}
        {showCompare && <CompareCard settings={settings} />}
      </div>
    </div>
  )
}

function Row({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <>
      <span className="font-sans text-slate-400">{label}</span>
      <span className="tabular-nums text-slate-100">{a}</span>
      <span className="tabular-nums text-slate-100">{b}</span>
    </>
  )
}

/** "Full scan: 1,250 blocks / 157 I/O calls vs Index: 4 blocks / 4 I/O calls". */
export function CompareCard({ settings }: { settings: PlanSettings }) {
  const f = fullScanWork(settings)
  const i = indexWork(settings)
  const fc: SideCounters = f
  const io = (w: SideCounters) => (settings.cache === 'warm' ? tr('blockCounterHud.logicalReadsNoDiskIO', { v0: n(w.logicalReads) }) : tr('blockCounterHud.iOCalls2', { v0: n(w.ioCalls) }))
  return (
    <div className="mt-2 rounded-md border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1.5 text-[12px] text-emerald-50" role="status">
      <b>{tr('blockCounterHud.fullScan')}</b> {n(fc.logicalReads)} {tr('blockCounterHud.blocks')} {io(fc)} <span className="text-emerald-300">{tr('blockCounterHud.vs')}</span>{' '}
      {i ? (
        <>
          <b>{tr('blockCounterHud.index')}</b> {n(i.logicalReads)} {tr('blockCounterHud.blocks')} {io(i)}
          {i.logicalReads < f.logicalReads ? ` ${tr('blockCounterHud.fewerBlocks', { v0: Math.round(f.logicalReads / Math.max(1, i.logicalReads)) })}` : ` ${tr('blockCounterHud.moreWorkThanTheFullScan')}`}
        </>
      ) : (
        <b>{tr('blockCounterHud.indexNotUsable')}</b>
      )}
    </div>
  )
}
