import { describe, expect, it } from 'vitest'
import gsap from 'gsap'
import { createAdvanceGate } from './gate'
import { createStepTimeline } from '../animation/scenarioEngine'
import type { ScenarioStep } from '../types'

const deferred = () => {
  let resolve!: (v: string) => void
  const promise = new Promise<string>((r) => (resolve = r))
  return { promise, resolve }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('engine ↔ narration sync (advance gate)', () => {
  it('advances only when the animation AND the narration have finished (narration longer)', async () => {
    let advanced = 0
    const gate = createAdvanceGate(() => advanced++)
    const speech = deferred()
    gate.waitFor(speech.promise)
    gate.timelineDone()
    await flush()
    expect(advanced).toBe(0)
    expect(gate.waiting).toBe(true)
    speech.resolve('ended')
    await flush()
    expect(advanced).toBe(1)
  })

  it('advances when the animation ends after the narration', async () => {
    let advanced = 0
    const gate = createAdvanceGate(() => advanced++)
    const speech = deferred()
    gate.waitFor(speech.promise)
    speech.resolve('ended')
    await flush()
    expect(advanced).toBe(0)
    gate.timelineDone()
    expect(advanced).toBe(1)
  })

  it('Prev/Next (cancel) stops a late narration from advancing; advances once only', async () => {
    let advanced = 0
    const gate = createAdvanceGate(() => advanced++)
    const speech = deferred()
    gate.waitFor(speech.promise)
    gate.timelineDone()
    gate.cancel()
    speech.resolve('cancelled')
    await flush()
    expect(advanced).toBe(0)

    const g2 = createAdvanceGate(() => advanced++)
    g2.timelineDone()
    g2.timelineDone()
    expect(advanced).toBe(1)
  })

  it('works with the real step timeline: the engine waits for narration after the packet finished', async () => {
    let advanced = 0
    const gate = createAdvanceGate(() => advanced++)
    const speech = deferred()
    gate.waitFor(speech.promise)
    const step = { id: 's', title: 't', explanation: 'short', highlight: [], packetPath: ['a', 'b'], packetLabel: 'x', cameraTarget: { position: [0, 0, 0], lookAt: [0, 0, 0] } } as unknown as ScenarioStep
    const tl = createStepTimeline(step, 1, () => gate.timelineDone())
    tl.progress(1) // jump to the end: onComplete fires
    expect(gate.timelineFinished).toBe(true)
    expect(advanced).toBe(0)
    speech.resolve('ended')
    await flush()
    expect(advanced).toBe(1)
    tl.kill()
    gsap.globalTimeline.clear()
  })
})
