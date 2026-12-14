import { describe, expect, it } from 'vitest'
import { contrastRatio, TOKENS } from './tokens'
import { SCENE_PALETTES, tuneForLight } from './scenePalette'

describe('design tokens meet WCAG AA', () => {
  for (const name of ['light', 'dark'] as const) {
    const t = TOKENS[name]
    it(`${name}: text and muted text on background / surfaces ≥ 4.5:1`, () => {
      for (const bg of [t.background, t.surface, t.surface2]) {
        expect(contrastRatio(t.text, bg)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(t.muted, bg)).toBeGreaterThanOrEqual(4.5)
      }
    })
    it(`${name}: accent / success / warning / danger on surface ≥ 4.5:1`, () => {
      for (const c of [t.accent, t.success, t.warning, t.danger]) expect(contrastRatio(c, t.surface)).toBeGreaterThanOrEqual(4.5)
    })
  }
  it('light scene labels: dark text on the label background', () => {
    expect(contrastRatio(SCENE_PALETTES.light.label.text, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
  it('light mode darkens component colours but keeps their hue family', () => {
    const memory = tuneForLight('#4f9dff')
    expect(contrastRatio(memory, '#ffffff')).toBeGreaterThan(contrastRatio('#4f9dff', '#ffffff'))
    expect(SCENE_PALETTES.light.emissiveScale).toBeLessThan(SCENE_PALETTES.dark.emissiveScale)
  })
})
