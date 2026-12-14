import { beforeEach, describe, expect, it } from 'vitest'
import { Narrator, splitSentences, pickVoice, useNarratorStore, type AudioEngine, type Clock, type SpeechEngine, type VoiceInfo } from './narrator'

/** Fake speechSynthesis: records utterances; the test ends them by hand. */
function fakeSpeech(voices: VoiceInfo[]) {
  const spoken: { text: string; lang: string; voiceURI: string | null; rate: number; end: () => void; error: (e: string) => void }[] = []
  let paused = false
  let cancelled = 0
  const engine: SpeechEngine = {
    available: true,
    getVoices: () => voices,
    speak: (u) => spoken.push({ text: u.text, lang: u.lang, voiceURI: u.voiceURI, rate: u.rate, end: u.onEnd, error: u.onError }),
    cancel: () => void cancelled++,
    pause: () => void (paused = true),
    resume: () => void (paused = false),
  }
  return { engine, spoken, isPaused: () => paused, cancelled: () => cancelled }
}

function fakeClock() {
  let now = 0
  let id = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  const clock: Clock = {
    setTimeout: (fn, ms) => (timers.set(++id, { at: now + ms, fn }), id),
    clearTimeout: (i) => void timers.delete(i),
    now: () => now,
  }
  const advance = (ms: number) => {
    const end = now + ms
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
      if (!next || next[1].at > end) break
      now = next[1].at
      timers.delete(next[0])
      next[1].fn()
    }
    now = end
  }
  return { clock, advance, pending: () => timers.size }
}

const noAudio: AudioEngine = { exists: async () => false, play: () => {}, stop: () => {}, pause: () => {}, resume: () => {} }
const HI: VoiceInfo = { voiceURI: 'hi-voice', name: 'Google हिन्दी', lang: 'hi-IN' }
const EN: VoiceInfo = { voiceURI: 'en-voice', name: 'English (India)', lang: 'en-IN' }
const flush = () => new Promise((r) => setTimeout(r, 0))

let settings = { muted: false, rate: 1, voiceURI: null as string | null }
beforeEach(() => {
  settings = { muted: false, rate: 1, voiceURI: null }
  useNarratorStore.setState({ status: 'idle', mode: null, caption: '', itemId: null, notice: null })
})

describe('splitSentences', () => {
  it('splits Latin and Devanagari sentences and keeps abbreviations together', () => {
    expect(splitSentences('LGWR writes. Then COMMIT returns! Done?')).toEqual(['LGWR writes.', 'Then COMMIT returns!', 'Done?'])
    expect(splitSentences('COMMIT होने पर LGWR लिखता है। फिर सत्र आगे बढ़ता है।')).toEqual(['COMMIT होने पर LGWR लिखता है।', 'फिर सत्र आगे बढ़ता है।'])
    expect(splitSentences('Use a tool, e.g. RMAN, for this.')).toEqual(['Use a tool, e.g. RMAN, for this.'])
  })
})

describe('Narrator queue', () => {
  it('speaks sentence by sentence, shows each as the caption, and resolves "ended"', async () => {
    const s = fakeSpeech([EN, HI])
    const n = new Narrator({ speech: s.engine, audio: noAudio, clock: fakeClock().clock, settings: () => settings })
    const done = n.speak({ id: 'x/1', lang: 'en', text: 'LGWR writes redo. The COMMIT returns.' })
    await flush()
    expect(s.spoken).toHaveLength(1)
    expect(useNarratorStore.getState().caption).toBe('LGWR writes redo.')
    // Pronunciation applies to the spoken text, not to the caption.
    expect(s.spoken[0].text).toBe('L G W R writes redo.')
    expect(s.spoken[0].voiceURI).toBe('en-voice')
    s.spoken[0].end()
    expect(useNarratorStore.getState().caption).toBe('The COMMIT returns.')
    s.spoken[1].end()
    await expect(done).resolves.toBe('ended')
    expect(useNarratorStore.getState().status).toBe('idle')
  })

  it('a new speak() cancels the previous one (resolves "cancelled")', async () => {
    const s = fakeSpeech([EN])
    const n = new Narrator({ speech: s.engine, audio: noAudio, clock: fakeClock().clock, settings: () => settings })
    const first = n.speak({ id: 'a', lang: 'en', text: 'One. Two.' })
    await flush()
    const second = n.speak({ id: 'b', lang: 'en', text: 'Three.' })
    await expect(first).resolves.toBe('cancelled')
    await flush()
    expect(useNarratorStore.getState().itemId).toBe('b')
    s.spoken[s.spoken.length - 1].end()
    await expect(second).resolves.toBe('ended')
  })

  it('uses a Hindi voice for Hindi; with no Hindi voice it shows captions only and a notice (no English fallback)', async () => {
    const s = fakeSpeech([EN])
    const c = fakeClock()
    const n = new Narrator({ speech: s.engine, audio: noAudio, clock: c.clock, settings: () => settings })
    const done = n.speak({ id: 'h', lang: 'hi', text: 'COMMIT होने पर LGWR लिखता है। फिर आगे।' })
    await flush()
    expect(s.spoken).toHaveLength(0)
    expect(useNarratorStore.getState().mode).toBe('captions')
    expect(useNarratorStore.getState().notice).toEqual({ key: 'narration.noVoice', lang: 'hi' })
    c.advance(60_000)
    await expect(done).resolves.toBe('ended')
    expect(pickVoice([EN, HI], 'hi')?.voiceURI).toBe('hi-voice')
  })

  it('muted = captions only, timed by sentence length; pause/resume stops and restarts the clock', async () => {
    settings.muted = true
    const s = fakeSpeech([EN])
    const c = fakeClock()
    const n = new Narrator({ speech: s.engine, audio: noAudio, clock: c.clock, settings: () => settings })
    let result = ''
    void n.speak({ id: 'm', lang: 'en', text: 'First sentence here. Second one.' }).then((r) => (result = r))
    await flush()
    expect(s.spoken).toHaveLength(0)
    c.advance(500)
    n.pause()
    expect(useNarratorStore.getState().status).toBe('paused')
    c.advance(60_000)
    expect(useNarratorStore.getState().caption).toBe('First sentence here.') // frozen while paused
    n.resume()
    c.advance(60_000)
    await flush()
    expect(result).toBe('ended')
  })

  it('pause/resume and cancel reach the speech engine', async () => {
    const s = fakeSpeech([EN])
    const n = new Narrator({ speech: s.engine, audio: noAudio, clock: fakeClock().clock, settings: () => settings })
    const done = n.speak({ id: 'p', lang: 'en', text: 'Hello there.' })
    await flush()
    n.pause()
    expect(s.isPaused()).toBe(true)
    n.resume()
    expect(s.isPaused()).toBe(false)
    n.cancel()
    expect(s.cancelled()).toBe(1)
    await expect(done).resolves.toBe('cancelled')
  })

  it('prefers a pre-recorded audio file when it exists', async () => {
    const s = fakeSpeech([EN])
    let played = ''
    let end = () => {}
    const audio: AudioEngine = { exists: async (u) => u.endsWith('.mp3'), play: (u, _r, _t, onEnd) => ((played = u), (end = onEnd)), stop: () => {}, pause: () => {}, resume: () => {} }
    const n = new Narrator({ speech: s.engine, audio, clock: fakeClock().clock, settings: () => settings })
    const done = n.speak({ id: 'a', lang: 'en', text: 'Recorded.', audioUrl: './audio/en/select-query/s1.mp3' })
    await flush()
    expect(played).toBe('./audio/en/select-query/s1.mp3')
    expect(s.spoken).toHaveLength(0)
    expect(useNarratorStore.getState().mode).toBe('audio')
    end()
    await expect(done).resolves.toBe('ended')
  })
})
