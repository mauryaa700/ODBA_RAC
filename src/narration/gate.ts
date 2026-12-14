/**
 * Auto-advance gate used by the scenario player: the next step starts only when the step's
 * animation timeline has finished AND everything it waits for (the narration) has finished.
 * cancel() (step changed, Prev/Next, unmount) makes sure a late narration never advances.
 */
export interface AdvanceGate {
  /** Also wait for this promise before advancing. */
  waitFor(p: Promise<unknown>): void
  /** The animation timeline finished. */
  timelineDone(): void
  /** True once the timeline finished (even if still waiting for narration). */
  readonly timelineFinished: boolean
  /** True while something other than the timeline is still pending. */
  readonly waiting: boolean
  cancel(): void
}

export function createAdvanceGate(onReady: () => void): AdvanceGate {
  let pending = 0
  let timeline = false
  let cancelled = false
  let fired = false
  const check = () => {
    if (!cancelled && !fired && timeline && pending === 0) {
      fired = true
      onReady()
    }
  }
  return {
    waitFor(p) {
      pending++
      p.finally(() => {
        pending--
        check()
      })
    },
    timelineDone() {
      timeline = true
      check()
    },
    get timelineFinished() {
      return timeline
    },
    get waiting() {
      return pending > 0
    },
    cancel() {
      cancelled = true
    },
  }
}
