import { getActiveSteps, getCurrentStep, useExplorerStore } from '../../store/useExplorerStore'
import { tr } from '../../i18n'
import { useNarratorStore } from '../../narration'

/**
 * Caption for the current animation step, shown over the diagram and announced
 * to screen readers (aria-live). Always present in the DOM so announcements work.
 */
export function StepCaption() {
  const step = useExplorerStore((s) => getCurrentStep(s))
  const index = useExplorerStore((s) => s.stepIndex)
  const total = useExplorerStore((s) => getActiveSteps(s).length)
  // While narration plays, the narration captions take this spot.
  const narrating = useNarratorStore((s) => s.status !== 'idle' && !!s.caption)
  const show = useExplorerStore((s) => s.captions) && !narrating

  return (
    <>
      {/* Screen-reader announcement of every step (even when captions are hidden). */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {step ? tr('stepCaption.stepOf', { v0: index + 1, total, title: step.title, explanation: step.explanation }) : ''}
      </div>
      {show && step && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-40 flex justify-center px-2 md:bottom-3 md:px-3" aria-hidden="true">
          <div className="max-w-2xl rounded-lg border border-white/10 bg-black/75 px-3 py-1 md:px-4 md:py-2 text-center backdrop-blur">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              {tr('stepCaption.step')} {index + 1} {tr('stepCaption.of')} {total}
              {step.branchLabel ? ` · ${step.branchLabel}` : ''}
            </div>
            <div className="text-xs font-medium text-white md:text-sm">{step.title}</div>
            {step.packetLabel && <div className="hidden text-xs text-slate-300 md:block">→ {step.packetLabel}</div>}
          </div>
        </div>
      )}
    </>
  )
}
