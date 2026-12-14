import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useSettingsStore, type ThemeChoice } from '../store/settingsStore'
import { applyThemeToDocument, resolveTheme, useThemeStore } from './themeStore'
import { SCENE_PALETTES, type ScenePalette } from './scenePalette'
import type { ThemeName } from './tokens'

interface ThemeContextValue {
  choice: ThemeChoice
  resolved: ThemeName
  palette: ScenePalette
  reducedMotion: boolean
  setTheme: (t: ThemeChoice) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

const mq = (q: string) => {
  try {
    return typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null
  } catch {
    return null
  }
}

/** Keeps <html> classes, the scene palette store and the OS preferences in sync with the settings. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const choice = useSettingsStore((s) => s.theme)
  const reducedChoice = useSettingsStore((s) => s.reducedMotion)
  const setTheme = useSettingsStore((s) => s.setTheme)
  const [systemLight, setSystemLight] = useState(() => !!mq('(prefers-color-scheme: light)')?.matches)
  const [systemReduced, setSystemReduced] = useState(() => !!mq('(prefers-reduced-motion: reduce)')?.matches)

  useEffect(() => {
    const a = mq('(prefers-color-scheme: light)')
    const b = mq('(prefers-reduced-motion: reduce)')
    const onA = (e: MediaQueryListEvent) => setSystemLight(e.matches)
    const onB = (e: MediaQueryListEvent) => setSystemReduced(e.matches)
    a?.addEventListener?.('change', onA)
    b?.addEventListener?.('change', onB)
    return () => {
      a?.removeEventListener?.('change', onA)
      b?.removeEventListener?.('change', onB)
    }
  }, [])

  const resolved = resolveTheme(choice, systemLight)
  const reducedMotion = reducedChoice ?? systemReduced

  useEffect(() => {
    applyThemeToDocument(resolved, reducedMotion)
    useThemeStore.setState({ resolved, palette: SCENE_PALETTES[resolved], reducedMotion })
  }, [resolved, reducedMotion])

  return <ThemeContext.Provider value={{ choice, resolved, palette: SCENE_PALETTES[resolved], reducedMotion, setTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const v = useContext(ThemeContext)
  if (!v) throw new Error('useTheme must be used inside <ThemeProvider>')
  return v
}
