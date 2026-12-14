import { create } from 'zustand'
import { SCENE_PALETTES, type ScenePalette } from './scenePalette'
import type { ThemeName } from './tokens'
import type { ThemeChoice } from '../store/settingsStore'
import { setEmissiveScale } from './emissive'

/** Resolved theme + scene palette. A store (not only a context) so R3F scenes and plain modules can read it. */
interface ThemeState {
  resolved: ThemeName
  palette: ScenePalette
  reducedMotion: boolean
}

const initial: ThemeName = typeof document !== 'undefined' && document.documentElement.classList.contains('light') ? 'light' : 'dark'
export const useThemeStore = create<ThemeState>(() => ({ resolved: initial, palette: SCENE_PALETTES[initial], reducedMotion: false }))
setEmissiveScale(SCENE_PALETTES[initial].emissiveScale)
// Scenes are re-created on a theme change (SceneViewport keys them by theme), so the new glow scale compiles in.
useThemeStore.subscribe((s, prev) => {
  if (s.palette !== prev.palette) setEmissiveScale(s.palette.emissiveScale)
})

export const useScenePalette = () => useThemeStore((s) => s.palette)
export const useResolvedTheme = () => useThemeStore((s) => s.resolved)

/** 'system' follows prefers-color-scheme (dark unless the OS asks for light). */
export function resolveTheme(choice: ThemeChoice, systemPrefersLight: boolean): ThemeName {
  if (choice === 'system') return systemPrefersLight ? 'light' : 'dark'
  return choice
}

/** Puts the theme class (and reduce-motion class) on <html>. */
export function applyThemeToDocument(resolved: ThemeName, reducedMotion: boolean, root: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!root) return
  root.classList.toggle('dark', resolved === 'dark')
  root.classList.toggle('light', resolved === 'light')
  root.classList.toggle('reduce-motion', reducedMotion)
  root.style.colorScheme = resolved
  const meta = root.ownerDocument?.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', resolved === 'dark' ? '#060a18' : '#eef2f8')
}
