/**
 * Design tokens per theme. The CSS custom properties in index.css (--oae-*) use the same
 * values; Tailwind exposes them as bg-surface, text-muted, border-line, text-accent...
 * All text/background pairs below meet WCAG AA (4.5:1) — see theme/tokens.test.ts.
 */
export type ThemeName = 'light' | 'dark'

export interface ThemeTokens {
  background: string
  surface: string
  surface2: string
  text: string
  muted: string
  border: string
  accent: string
  success: string
  warning: string
  danger: string
}

export const TOKENS: Record<ThemeName, ThemeTokens> = {
  dark: {
    background: '#070b18',
    surface: '#0a1024',
    surface2: '#121a36',
    text: '#e6ecfa',
    muted: '#94a3b8',
    border: '#26345a',
    accent: '#38bdf8',
    success: '#34d399',
    warning: '#fbbf24',
    danger: '#f87171',
  },
  light: {
    background: '#eef2f8',
    surface: '#ffffff',
    surface2: '#f1f5f9',
    text: '#0f172a',
    muted: '#475569',
    border: '#cbd5e1',
    accent: '#0369a1',
    success: '#047857',
    warning: '#b45309',
    danger: '#b91c1c',
  },
}

/** WCAG relative luminance contrast ratio of two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = hex.replace('#', '')
    const c = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
