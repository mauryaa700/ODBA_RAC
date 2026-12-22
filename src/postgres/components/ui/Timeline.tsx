import { useModule } from '../../modules/useModule'
import { getActiveSteps, useExplorerStore } from '../../store/useExplorerStore'
import { Toggle } from './Toggle'
import { UI } from '../../modules/postgres/data/ui'

/** Bottom bar: clickable step progress + simulation switches. */
export function Timeline() {
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const options = useExplorerStore((s) => s.options)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const steps = getActiveSteps({ scenarioId, options })
  const { goToStep, setOption } = useExplorerStore.getState()
  const m = useModule()
  const scenario = m.scenarioById[scenarioId]
  const used = scenario ? m.optionsUsedBy(scenario) : []

  return (
    <div className="border-t border-white/10 bg-surface/90 px-4 py-2.5 backdrop-blur" role="region" aria-label={UI.step.timelineAria}>
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300" aria-live="off">
          {stepIndex < 0 ? UI.step.begin : UI.step.of(stepIndex + 1, steps.length)}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-5">
          {m.options
            .filter((o) => used.includes(o.key))
            .map((o) => (
              <Toggle key={o.key} checked={!!options[o.key]} onChange={(v) => setOption(o.key, v)} label={o.label} title={o.title} />
            ))}
        </div>
      </div>
      <ol
        className="scroll-thin flex gap-1.5 overflow-x-auto pb-1 md:overflow-visible md:pb-0"
        aria-label={UI.step.listAria}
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
                aria-label={UI.step.buttonAria(i + 1, steps.length, step.title, step.branchLabel)}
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
