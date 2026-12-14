import { create } from 'zustand'
import { DEFAULT_LANGUAGE, detectBrowserLanguage, isLanguage, type LanguageCode } from '../i18n/languages'

/**
 * Site-wide settings: language, theme, narration and reduced motion.
 * Saved in localStorage under one key; every access is wrapped in try/catch
 * (private mode / blocked storage just means nothing is remembered).
 */
export type ThemeChoice = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export interface NarrationSettings {
  enabled: boolean
  muted: boolean
  /** 0.75 .. 1.5 */
  rate: number
  /** SpeechSynthesisVoice.voiceURI chosen per language ('' = automatic). */
  voices: Partial<Record<LanguageCode, string>>
}

export interface SettingsState {
  language: LanguageCode
  theme: ThemeChoice
  /** null = follow the OS (prefers-reduced-motion). */
  reducedMotion: boolean | null
  narration: NarrationSettings
}

export const SETTINGS_KEY = 'oae-settings-v1'
export const NARRATION_RATES = [0.75, 1, 1.25, 1.5] as const

export const DEFAULT_SETTINGS: SettingsState = {
  language: DEFAULT_LANGUAGE,
  theme: 'system',
  reducedMotion: null,
  narration: { enabled: false, muted: false, rate: 1, voices: {} },
}

/** Reads saved settings; on first visit the language comes from the browser. */
export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage(), browserLangs: readonly string[] | undefined = typeof navigator !== 'undefined' ? navigator.languages : undefined): SettingsState {
  let saved: Partial<SettingsState> | null = null
  try {
    const raw = storage?.getItem(SETTINGS_KEY)
    if (raw) saved = JSON.parse(raw) as Partial<SettingsState>
  } catch {
    saved = null
  }
  const language = saved && isLanguage(saved.language) ? saved.language : detectBrowserLanguage(browserLangs)
  const theme: ThemeChoice = saved?.theme === 'light' || saved?.theme === 'dark' || saved?.theme === 'system' ? saved.theme : 'system'
  const reducedMotion = typeof saved?.reducedMotion === 'boolean' ? saved.reducedMotion : null
  const n = saved?.narration
  const rate = typeof n?.rate === 'number' ? Math.min(1.5, Math.max(0.75, n.rate)) : 1
  return {
    language,
    theme,
    reducedMotion,
    // Narration always starts off on a new visit (autoplay rules need a click anyway).
    narration: { enabled: false, muted: !!n?.muted, rate, voices: n?.voices && typeof n.voices === 'object' ? n.voices : {} },
  }
}

export function saveSettings(s: SettingsState, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify({ language: s.language, theme: s.theme, reducedMotion: s.reducedMotion, narration: { ...s.narration, enabled: false } }))
  } catch {
    // storage full or blocked: ignore
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

interface SettingsActions {
  setLanguageCode: (l: LanguageCode) => void
  setTheme: (t: ThemeChoice) => void
  setReducedMotion: (v: boolean | null) => void
  setNarration: (patch: Partial<NarrationSettings>) => void
}

export const useSettingsStore = create<SettingsState & SettingsActions>((set, get) => {
  const persist = () => saveSettings(get())
  return {
    ...loadSettings(),
    setLanguageCode: (language) => { set({ language }); persist() },
    setTheme: (theme) => { set({ theme }); persist() },
    setReducedMotion: (reducedMotion) => { set({ reducedMotion }); persist() },
    setNarration: (patch) => { set({ narration: { ...get().narration, ...patch } }); persist() },
  }
})

/** Effective reduced-motion flag: the user's toggle, else the OS setting. */
export function prefersReducedMotion(): boolean {
  const v = useSettingsStore.getState().reducedMotion
  if (v !== null) return v
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
