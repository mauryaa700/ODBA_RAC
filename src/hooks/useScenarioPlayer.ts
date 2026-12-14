import { useEffect, useRef } from 'react'
import { createStepTimeline } from '../animation/scenarioEngine'
import { packetState } from '../animation/packetState'
import { getCurrentStep, useExplorerStore } from '../store/useExplorerStore'
import { useSettingsStore } from '../store/settingsStore'
import { createAdvanceGate, getNarrator, narrationActive, speakStep } from '../narration'
import type { AdvanceGate } from '../narration/gate'

/**
 * Drives scenario playback. Mount once. It watches the current step and
 * builds a GSAP timeline for it; when the timeline ends and the player is
 * playing, it advances to the next step.
 *
 * Voice-over: when narration is on, the step's narration starts together with
 * its animation, and auto-advance waits for BOTH (createAdvanceGate). Pause pauses
 * the speech; Prev / Next / a new scenario cancel it (the effect cleanup).
 * Troubleshoot replays are never narrated (the Troubleshoot tab only reads the
 * symptom card and the final explanation).
 */
export function useScenarioPlayer() {
  const tlRef = useRef<ReturnType<typeof createStepTimeline> | null>(null)
  const gateRef = useRef<AdvanceGate | null>(null)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const options = useExplorerStore((s) => s.options)
  const undoLab = useExplorerStore((s) => s.undoLab)
  const isPlaying = useExplorerStore((s) => s.isPlaying)
  const speed = useExplorerStore((s) => s.speed)
  const narrationOn = useSettingsStore((s) => s.narration.enabled)

  // Build a timeline whenever the step changes. The packet always plays its
  // trip once (even when paused, e.g. after pressing Next); auto-advance only
  // happens while playing (and, with voice-over, once the narration ended).
  useEffect(() => {
    const state = useExplorerStore.getState()
    const step = getCurrentStep(state)
    if (!step) {
      packetState.progress = 0
      return
    }
    const gate = createAdvanceGate(() => {
      if (useExplorerStore.getState().isPlaying) useExplorerStore.getState().next()
    })
    gateRef.current = gate
    let speaking = false
    if (narrationActive() && state.sceneMode !== 'troubleshoot' && !state.replay && state.view !== 'troubleshoot') {
      speaking = true
      gate.waitFor(speakStep(state.scenarioId, step))
    }
    const tl = createStepTimeline(step, state.speed, () => gate.timelineDone())
    tl.play()
    tlRef.current = tl
    return () => {
      tl.kill()
      gate.cancel()
      if (speaking) getNarrator().cancel()
      tlRef.current = null
      gateRef.current = null
    }
    // narrationOn: turning voice-over on mid-step restarts the step with its narration.
  }, [stepIndex, scenarioId, options, undoLab, narrationOn])

  // Play / pause (also pauses / resumes the narration).
  useEffect(() => {
    const tl = tlRef.current
    const gate = gateRef.current
    if (isPlaying) getNarrator().resume()
    else getNarrator().pause()
    if (!tl) return
    if (isPlaying) {
      if (tl.progress() >= 1) {
        // Animation already finished: advance now, unless the narration is still talking
        // (then the gate advances when it ends).
        if (!gate || !gate.waiting) useExplorerStore.getState().next()
      } else tl.play()
    } else {
      tl.pause()
    }
  }, [isPlaying])

  // Speed.
  useEffect(() => {
    tlRef.current?.timeScale(speed)
  }, [speed])
}
