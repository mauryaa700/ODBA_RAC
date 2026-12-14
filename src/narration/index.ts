import { i18n } from '../i18n'
import { isLanguage, type LanguageCode } from '../i18n/languages'
import { useSettingsStore } from '../store/settingsStore'
import type { ScenarioStep } from '../types'
import { audioUrlFor, browserAudioEngine, browserClock, browserSpeechEngine, Narrator, type NarrationResult } from './narrator'

export { useNarratorStore, useVoicesStore, pickVoice, voicesFor } from './narrator'
export { createAdvanceGate } from './gate'

let instance: Narrator | null = null
/** The app's narrator (browser speech + audio files). Created on first use. */
export function getNarrator(): Narrator {
  if (!instance) {
    instance = new Narrator({
      speech: browserSpeechEngine(),
      audio: browserAudioEngine(),
      clock: browserClock,
      settings: () => {
        const n = useSettingsStore.getState().narration
        const lang = currentLanguage()
        return { muted: n.muted, rate: n.rate, voiceURI: n.voices[lang] ?? null }
      },
    })
  }
  return instance
}

export const currentLanguage = (): LanguageCode => (isLanguage(i18n.language) ? i18n.language : 'en')

/**
 * Browsers only allow speech/audio after the user interacted with the page.
 * We start narration only after a click / key press (turning voice-over on is one).
 */
let activated = false
export function markUserActivation() {
  activated = true
}
export function hasUserActivation(): boolean {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }) : null
  return activated || !!nav?.userActivation?.hasBeenActive
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', markUserActivation, { once: true, capture: true })
  window.addEventListener('keydown', markUserActivation, { once: true, capture: true })
}

/** Voice-over is on and allowed to start. */
export function narrationActive(): boolean {
  return useSettingsStore.getState().narration.enabled && hasUserActivation()
}

/** Spoken text of a step: its `narration` field (written to be spoken), else title + explanation. */
export function stepNarrationText(step: ScenarioStep): string {
  if (step.narration?.trim()) return step.narration
  const title = step.title.trim().replace(/[.:]$/, '')
  return `${title}. ${step.explanation}`
}

export function speakStep(scenarioId: string, step: ScenarioStep): Promise<NarrationResult> {
  const lang = currentLanguage()
  return getNarrator().speak({ id: `${scenarioId}/${step.id}`, lang, text: stepNarrationText(step), audioUrl: audioUrlFor(lang, scenarioId, step.id) })
}

/** Speak any text (symptom card, case explanation). */
export function speakText(id: string, text: string): Promise<NarrationResult> {
  return getNarrator().speak({ id, lang: currentLanguage(), text })
}
