import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, SETTINGS_KEY, type SettingsState } from './settingsStore'
import { applyThemeToDocument, resolveTheme } from '../theme/themeStore'
import { detectBrowserLanguage } from '../i18n/languages'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), data }
}

describe('theme persistence', () => {
  it('saves and restores the theme, language, reduced motion and narration settings', () => {
    const st = memoryStorage()
    const s: SettingsState = { language: 'hi', theme: 'light', reducedMotion: true, narration: { enabled: true, muted: true, rate: 1.25, voices: { hi: 'v1' } } }
    saveSettings(s, st)
    const back = loadSettings(st, ['en-US'])
    expect(back.theme).toBe('light')
    expect(back.language).toBe('hi')
    expect(back.reducedMotion).toBe(true)
    expect(back.narration).toEqual({ enabled: false, muted: true, rate: 1.25, voices: { hi: 'v1' } }) // voice-over always starts off
  })
  it('falls back to defaults on bad or missing data, and when storage throws', () => {
    expect(loadSettings(memoryStorage({ [SETTINGS_KEY]: '{not json' }), []).theme).toBe('system')
    expect(loadSettings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ theme: 'purple', language: 'xx', narration: { rate: 9 } }) }), []).theme).toBe('system')
    expect(loadSettings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ narration: { rate: 9 } }) }), []).narration.rate).toBe(1.5)
    const throwing = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(loadSettings(throwing, []).theme).toBe('system')
    expect(() => saveSettings(DEFAULT_SETTINGS, throwing)).not.toThrow()
    expect(loadSettings(null, []).language).toBe('en')
  })
  it('first visit: language from the browser (hi-IN → hi), else English', () => {
    expect(loadSettings(memoryStorage(), ['hi-IN', 'en']).language).toBe('hi')
    expect(loadSettings(memoryStorage(), ['fr-FR']).language).toBe('en')
    expect(detectBrowserLanguage(['ta-IN'])).toBe('ta')
  })
  it('System follows prefers-color-scheme; the class goes on <html>', () => {
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
    expect(resolveTheme('dark', true)).toBe('dark')
    const classes = new Set<string>()
    const root = {
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
      style: {} as Record<string, string>,
      ownerDocument: null,
    } as unknown as HTMLElement
    applyThemeToDocument('light', true, root)
    expect([...classes].sort()).toEqual(['light', 'reduce-motion'])
    applyThemeToDocument('dark', false, root)
    expect([...classes]).toEqual(['dark'])
  })
})
