import type { ThemeName } from './tokens'

/**
 * Colours and lighting for the 3D scenes, per theme. Every Canvas reads this through
 * useScenePalette() (a zustand store, so it also works inside R3F's own React root).
 * Light mode: darker, more saturated component colours, much less emissive glow (glow
 * washes out on a light background) and thin dark outlines so parts keep their edges.
 */
export interface ScenePalette {
  name: ThemeName
  /** CSS background behind the transparent canvas. */
  background: string
  fog: { color: string; near: number; far: number }
  grid: { cell: string; section: string }
  /** Opaque floor planes (Data Guard / RAC maps): base and land masses. */
  floor: { base: string; land: string }
  lights: { ambient: number; hemiSky: string; hemiGround: string; hemi: number; directional: number; pointScale: number }
  /** Floating HTML labels. */
  label: { bg: string; text: string; activeText: string; hintBg: string; hintText: string }
  /** Colour families (memory blue, processes orange, files green, client purple). */
  families: { memory: string; process: string; file: string; client: string; container: string }
  /** Multiplies every emissive glow (shader-level, see SceneTheme). */
  emissiveScale: number
  /** Inverted-hull outlines around solid parts. */
  outline: { enabled: boolean; color: string; opacity: number; thickness: number }
  /** Turns a data colour (#rrggbb) into the colour used in this theme. */
  tune: (hex: string) => string
}

function hexToHsl(hex: string): [number, number, number] {
  const n = hex.replace('#', '')
  const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n.slice(0, 6)
  const r = parseInt(full.slice(0, 2), 16) / 255
  const g = parseInt(full.slice(2, 4), 16) / 255
  const b = parseInt(full.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}

function hslToHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12
    const a = s * Math.min(l, 1 - l)
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255).toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** Darken + saturate a colour for light backgrounds (keeps the hue, so families stay recognisable). */
export function tuneForLight(hex: string): string {
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return hex
  const [h, s, l] = hexToHsl(hex)
  return hslToHex(h, Math.min(1, s * 1.1 + 0.04), Math.max(0.26, Math.min(0.52, l * 0.82)))
}

const cache = new Map<string, string>()
const tuneLight = (hex: string) => {
  let v = cache.get(hex)
  if (!v) cache.set(hex, (v = tuneForLight(hex)))
  return v
}

export const SCENE_PALETTES: Record<ThemeName, ScenePalette> = {
  dark: {
    name: 'dark',
    background: 'transparent',
    fog: { color: '#05070f', near: 70, far: 170 },
    grid: { cell: '#1d2b4f', section: '#2c4278' },
    floor: { base: '#070d22', land: '#0d1a36' },
    lights: { ambient: 0.55, hemiSky: '#bcd4ff', hemiGround: '#0b1020', hemi: 0.6, directional: 1.3, pointScale: 1 },
    label: { bg: 'rgba(10, 16, 34, 0.72)', text: '#e8eefc', activeText: '#0b1020', hintBg: 'rgba(255,255,255,0.9)', hintText: '#0f172a' },
    families: { memory: '#4f9dff', process: '#ff9a3c', file: '#35d07f', client: '#b07cff', container: '#9fb3d9' },
    emissiveScale: 1,
    outline: { enabled: false, color: '#000000', opacity: 0, thickness: 0 },
    tune: (hex) => hex,
  },
  light: {
    name: 'light',
    background: 'transparent',
    fog: { color: '#e6ebf3', near: 80, far: 190 },
    grid: { cell: '#c5cfdf', section: '#93a5c3' },
    floor: { base: '#eef2f8', land: '#dfe6f1' },
    lights: { ambient: 0.95, hemiSky: '#ffffff', hemiGround: '#b8c4d6', hemi: 0.75, directional: 1.15, pointScale: 0.25 },
    label: { bg: 'rgba(255, 255, 255, 0.9)', text: '#0f172a', activeText: '#ffffff', hintBg: 'rgba(15,23,42,0.92)', hintText: '#ffffff' },
    families: { memory: tuneLight('#4f9dff'), process: tuneLight('#ff9a3c'), file: tuneLight('#35d07f'), client: tuneLight('#b07cff'), container: tuneLight('#9fb3d9') },
    emissiveScale: 0.3,
    outline: { enabled: true, color: '#0f172a', opacity: 0.35, thickness: 0.035 },
    tune: tuneLight,
  },
}
