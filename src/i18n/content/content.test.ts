import { describe, expect, it } from 'vitest'
import { applyContentLocale, extractEnglish } from './index'
import { scenarioById } from '../../data/scenarios'
import { componentById } from '../../data/components'

describe('per-locale content overlay', () => {
  it('extracts stable id-based keys for every scenario step and component', () => {
    const en = extractEnglish()
    expect(en.scenarios['select-query.title']).toBe(scenarioById['select-query'].title)
    const stepKey = Object.keys(en.scenarios).find((k) => k.startsWith('select-query.steps.') && k.endsWith('.explanation'))
    expect(stepKey).toBeTruthy()
    expect(en.components['lgwr.name']).toBe(componentById.lgwr.name)
    // technical identifiers are not content
    expect(Object.keys(en.components).some((k) => k.endsWith('.parameters.LOG_BUFFER.name'))).toBe(false)
  })
  it('applies a language, falls back to English per key, and restores English', () => {
    const english = scenarioById['select-query'].title
    const summary = scenarioById['select-query'].summary
    const r = applyContentLocale('hi', { scenarios: { 'select-query.title': 'SELECT query कैसे काम करती है' } })
    expect(scenarioById['select-query'].title).toBe('SELECT query कैसे काम करती है')
    expect(scenarioById['select-query'].summary).toBe(summary) // missing key → English
    expect(r.applied).toBe(1)
    applyContentLocale('en', {})
    expect(scenarioById['select-query'].title).toBe(english)
  })
})
