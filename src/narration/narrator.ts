import { create } from 'zustand'
import type { LanguageCode } from '../i18n/languages'
import { languageInfo } from '../i18n/languages'
import { applyPronunciation } from './pronunciation'

/**
 * Narration abstraction layer.
 *
 *   narrator.speak({ id, lang, text, audioUrl }) → Promise<'ended' | 'cancelled' | 'error'>
 *
 * Backends, in order of preference:
 *   1. a pre-recorded file (public/audio/{lang}/{scenarioId}/{stepId}.mp3) if it exists,
 *   2. the Web Speech API (speechSynthesis) with a voice for the current language,
 *   3. captions only (muted, or no voice installed for the language: a notice explains why;
 *      we never silently switch to an English voice).
 * Text is spoken sentence by sentence: the caption shows the current sentence, and short
 * utterances avoid Chrome's ~15 s utterance cut-off. Captions-only mode times each sentence
 * by its length, so the scenario engine can still wait for "narration finished".
 */

export type NarrationResult = 'ended' | 'cancelled' | 'error'
export type NarrationMode = 'speech' | 'audio' | 'captions'

export interface NarrationItem {
  /** Stable id, e.g. "select-query/sel-send-sql". */
  id: string
  lang: LanguageCode
  text: string
  /** Optional pre-recorded audio file; used instead of speech when it exists. */
  audioUrl?: string | null
}

export interface VoiceInfo {
  voiceURI: string
  name: string
  lang: string
  localService?: boolean
  default?: boolean
}

/** What the narrator needs from speechSynthesis (swappable in tests). */
export interface SpeechEngine {
  readonly available: boolean
  getVoices(): VoiceInfo[]
  speak(u: { text: string; lang: string; voiceURI: string | null; rate: number; onEnd: () => void; onError: (e: string) => void }): void
  cancel(): void
  pause(): void
  resume(): void
}

/** What the narrator needs from <audio> (swappable in tests). */
export interface AudioEngine {
  exists(url: string): Promise<boolean>
  play(url: string, rate: number, onTime: (fraction: number) => void, onEnd: () => void, onError: () => void): void
  stop(): void
  pause(): void
  resume(): void
}

/** Pausable timer (captions-only mode). */
export interface Clock {
  setTimeout(fn: () => void, ms: number): number
  clearTimeout(id: number): void
  now(): number
}

export interface NarratorState {
  status: 'idle' | 'speaking' | 'paused'
  mode: NarrationMode | null
  /** Current sentence (original text, not the pronunciation-adjusted one). */
  caption: string
  itemId: string | null
  /** i18n key of a notice, e.g. no voice for the language. */
  notice: { key: string; lang: LanguageCode } | null
}

export const useNarratorStore = create<NarratorState>(() => ({ status: 'idle', mode: null, caption: '', itemId: null, notice: null }))

/** Splits text into sentences (Latin . ! ? and the Devanagari danda ।). Abbreviations stay inside. */
export function splitSentences(text: string): string[] {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t) return []
  const out: string[] = []
  let start = 0
  const re = /[.!?।]+(?=\s|$)/g
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const end = m.index + m[0].length
    const piece = t.slice(start, end).trim()
    if (/\b(e\.g|i\.e|etc|vs|approx|Mr|Dr|no)\.$/i.test(piece)) continue
    out.push(piece)
    start = end
  }
  const rest = t.slice(start).trim()
  if (rest) out.push(rest)
  return out
}

/** Picks a voice: the user's choice if it matches the language, else the best match for the language's tags. */
export function pickVoice(voices: VoiceInfo[], lang: LanguageCode, preferredURI?: string | null): VoiceInfo | null {
  const tags = languageInfo(lang).speech.map((t) => t.toLowerCase())
  const base = lang.toLowerCase()
  const matches = (v: VoiceInfo) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === base
  if (preferredURI) {
    const p = voices.find((v) => v.voiceURI === preferredURI)
    if (p && matches(p)) return p
  }
  for (const tag of tags) {
    const exact = voices.filter((v) => v.lang.toLowerCase().replace('_', '-') === tag)
    if (exact.length) return exact.find((v) => /google|natural|neural/i.test(v.name)) ?? exact.find((v) => v.localService) ?? exact[0]
  }
  return voices.find(matches) ?? null
}

export function voicesFor(voices: VoiceInfo[], lang: LanguageCode): VoiceInfo[] {
  return voices.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === lang)
}

/** Reading time for captions-only mode (ms at 1x). */
export function captionDuration(sentence: string, rate: number): number {
  return Math.max(1400, sentence.length * 62) / rate
}

interface Options {
  speech: SpeechEngine
  audio: AudioEngine
  clock: Clock
  /** Read live settings. */
  settings: () => { muted: boolean; rate: number; voiceURI: string | null }
}

interface Current {
  item: NarrationItem
  resolve: (r: NarrationResult) => void
  sentences: string[]
  index: number
  mode: NarrationMode
  timer: number | null
  timerStarted: number
  timerRemaining: number
  paused: boolean
  token: number
  timerFn: (() => void) | null
}

export class Narrator {
  private cur: Current | null = null
  private token = 0
  private readonly o: Options

  constructor(o: Options) {
    this.o = o
  }

  get busy() {
    return this.cur !== null
  }

  /** Speaks an item. Any narration in progress is cancelled (its promise resolves 'cancelled'). */
  async speak(item: NarrationItem): Promise<NarrationResult> {
    this.cancel()
    const token = ++this.token
    const sentences = splitSentences(item.text)
    if (!sentences.length) return 'ended'
    const { muted, voiceURI } = this.o.settings()

    let mode: NarrationMode = 'captions'
    let notice: NarratorState['notice'] = null
    if (!muted && item.audioUrl && (await this.o.audio.exists(item.audioUrl).catch(() => false))) mode = 'audio'
    if (token !== this.token) return 'cancelled'
    if (mode !== 'audio' && !muted) {
      const voice = this.o.speech.available ? pickVoice(this.o.speech.getVoices(), item.lang, voiceURI) : null
      if (voice) mode = 'speech'
      else notice = { key: this.o.speech.available ? 'narration.noVoice' : 'narration.noSpeech', lang: item.lang }
    }

    return new Promise<NarrationResult>((resolve) => {
      this.cur = { item, resolve, sentences, index: 0, mode, timer: null, timerStarted: 0, timerRemaining: 0, paused: false, token, timerFn: null }
      useNarratorStore.setState({ status: 'speaking', mode, caption: sentences[0], itemId: item.id, notice })
      if (mode === 'audio') this.playAudio()
      else this.next()
    })
  }

  private finish(result: NarrationResult) {
    const c = this.cur
    if (!c) return
    if (c.timer !== null) this.o.clock.clearTimeout(c.timer)
    this.cur = null
    useNarratorStore.setState({ status: 'idle', mode: null, caption: '', itemId: null })
    c.resolve(result)
  }

  /** Speak / show the sentence at cur.index. */
  private next() {
    const c = this.cur
    if (!c) return
    if (c.index >= c.sentences.length) return this.finish('ended')
    const sentence = c.sentences[c.index]
    useNarratorStore.setState({ caption: sentence })
    const advance = () => {
      if (this.cur !== c) return
      c.index++
      this.next()
    }
    const { rate, voiceURI } = this.o.settings()
    if (c.mode === 'speech') {
      const voice = pickVoice(this.o.speech.getVoices(), c.item.lang, voiceURI)
      this.o.speech.speak({
        text: applyPronunciation(sentence, c.item.lang),
        lang: voice?.lang ?? languageInfo(c.item.lang).speech[0],
        voiceURI: voice?.voiceURI ?? null,
        rate,
        onEnd: advance,
        onError: (e) => {
          if (this.cur !== c) return
          // 'interrupted' / 'canceled' come from our own cancel(); anything else: fall back to captions.
          if (e === 'interrupted' || e === 'canceled') return
          c.mode = 'captions'
          useNarratorStore.setState({ mode: 'captions', notice: { key: 'narration.speechFailed', lang: c.item.lang } })
          this.startTimer(captionDuration(sentence, rate), advance)
        },
      })
      if (c.paused) this.o.speech.pause()
    } else {
      this.startTimer(captionDuration(sentence, rate), advance)
    }
  }

  private startTimer(ms: number, fn: () => void) {
    const c = this.cur
    if (!c) return
    c.timerRemaining = ms
    c.timerFn = fn
    if (c.paused) return
    c.timerStarted = this.o.clock.now()
    c.timer = this.o.clock.setTimeout(() => {
      c.timer = null
      c.timerRemaining = 0
      fn()
    }, ms)
  }

  private playAudio() {
    const c = this.cur
    if (!c) return
    // Captions follow the audio: each sentence gets a share of the file proportional to its length.
    const total = c.sentences.reduce((a, s) => a + s.length, 0)
    const bounds: number[] = []
    let acc = 0
    for (const s of c.sentences) bounds.push((acc += s.length) / total)
    this.o.audio.play(
      c.item.audioUrl!,
      this.o.settings().rate,
      (f) => {
        if (this.cur !== c) return
        const i = Math.min(c.sentences.length - 1, bounds.findIndex((b) => f <= b))
        if (i >= 0 && i !== c.index) {
          c.index = i
          useNarratorStore.setState({ caption: c.sentences[i] })
        }
      },
      () => this.cur === c && this.finish('ended'),
      () => {
        if (this.cur !== c) return
        // Broken file: use speech / captions for this item instead.
        c.mode = this.o.speech.available && pickVoice(this.o.speech.getVoices(), c.item.lang, this.o.settings().voiceURI) ? 'speech' : 'captions'
        useNarratorStore.setState({ mode: c.mode })
        c.index = 0
        this.next()
      },
    )
  }

  pause() {
    const c = this.cur
    if (!c || c.paused) return
    c.paused = true
    if (c.mode === 'speech') this.o.speech.pause()
    else if (c.mode === 'audio') this.o.audio.pause()
    else if (c.timer !== null) {
      this.o.clock.clearTimeout(c.timer)
      c.timer = null
      c.timerRemaining = Math.max(0, c.timerRemaining - (this.o.clock.now() - c.timerStarted))
    }
    useNarratorStore.setState({ status: 'paused' })
  }

  resume() {
    const c = this.cur
    if (!c || !c.paused) return
    c.paused = false
    if (c.mode === 'speech') this.o.speech.resume()
    else if (c.mode === 'audio') this.o.audio.resume()
    else {
      const fn = c.timerFn
      if (fn) {
        c.timerStarted = this.o.clock.now()
        c.timer = this.o.clock.setTimeout(() => {
          c.timer = null
          fn()
        }, c.timerRemaining)
      }
    }
    useNarratorStore.setState({ status: 'speaking' })
  }

  /** Stops narration. The pending speak() promise resolves 'cancelled'. */
  cancel() {
    if (!this.cur) return
    const c = this.cur
    if (c.mode === 'speech') this.o.speech.cancel()
    if (c.mode === 'audio') this.o.audio.stop()
    this.finish('cancelled')
  }

  /** Clears a notice (e.g. after the user dismissed it). */
  dismissNotice() {
    useNarratorStore.setState({ notice: null })
  }
}

// ─────────────────────────────── browser backends ───────────────────────────────

export function browserSpeechEngine(): SpeechEngine {
  const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
  let voices: VoiceInfo[] = []
  let raw: SpeechSynthesisVoice[] = []
  const load = () => {
    raw = synth?.getVoices() ?? []
    voices = raw.map((v) => ({ voiceURI: v.voiceURI, name: v.name, lang: v.lang, localService: v.localService, default: v.default }))
    useVoicesStore.setState({ voices })
  }
  if (synth) {
    load()
    synth.addEventListener?.('voiceschanged', load)
  }
  return {
    available: !!synth && typeof SpeechSynthesisUtterance !== 'undefined',
    getVoices: () => {
      if (!voices.length) load()
      return voices
    },
    speak: ({ text, lang, voiceURI, rate, onEnd, onError }) => {
      if (!synth) return onError('unavailable')
      const u = new SpeechSynthesisUtterance(text)
      u.lang = lang
      u.rate = rate
      const v = raw.find((x) => x.voiceURI === voiceURI)
      if (v) u.voice = v
      u.onend = () => onEnd()
      u.onerror = (e) => onError(e.error)
      synth.speak(u)
    },
    cancel: () => synth?.cancel(),
    pause: () => synth?.pause(),
    resume: () => synth?.resume(),
  }
}

/** Voices installed in this browser (for the voice selector). */
export const useVoicesStore = create<{ voices: VoiceInfo[] }>(() => ({ voices: [] }))

export function browserAudioEngine(): AudioEngine {
  const known = new Map<string, boolean>()
  let el: HTMLAudioElement | null = null
  return {
    async exists(url) {
      if (known.has(url)) return known.get(url)!
      let ok = false
      try {
        const r = await fetch(url, { method: 'HEAD' })
        ok = r.ok && /audio|mpeg|octet-stream/.test(r.headers.get('content-type') ?? '')
      } catch {
        ok = false
      }
      known.set(url, ok)
      return ok
    },
    play(url, rate, onTime, onEnd, onError) {
      el?.pause()
      el = new Audio(url)
      el.playbackRate = rate
      el.ontimeupdate = () => el && el.duration && onTime(el.currentTime / el.duration)
      el.onended = () => onEnd()
      el.onerror = () => onError()
      el.play().catch(() => onError())
    },
    stop() {
      if (el) {
        el.onended = null
        el.onerror = null
        el.pause()
      }
      el = null
    },
    pause: () => el?.pause(),
    resume: () => void el?.play().catch(() => undefined),
  }
}

export const browserClock: Clock = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  now: () => performance.now(),
}

/** Pre-recorded audio path for a scenario step. */
export const audioUrlFor = (lang: LanguageCode, scenarioId: string, stepId: string) => `./audio/${lang}/${scenarioId}/${stepId}.mp3`
