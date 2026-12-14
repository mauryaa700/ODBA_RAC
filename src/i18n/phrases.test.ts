import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import i18n from 'i18next'
import { tp } from './phrases'

describe('tp (runtime phrase translation)', () => {
  beforeAll(async () => {
    if (!i18n.isInitialized) await i18n.init({ lng: 'en', resources: {} })
    i18n.addResourceBundle('hi', 'phrases', {
      'WAN link restored.': 'WAN link बहाल हुआ।',
      'Service {{v0}} relocated.': 'Service {{v0}} relocate हुई।',
      '{{v0}} ms': '=',
      'node{{v0}} does not exist.': 'node{{v0}} मौजूद नहीं है।',
    })
  })
  afterAll(() => i18n.changeLanguage('en'))

  it('returns English unchanged when the language is English', async () => {
    await i18n.changeLanguage('en')
    expect(tp('WAN link restored.')).toBe('WAN link restored.')
  })
  it('translates exact phrases and fills template slots', async () => {
    await i18n.changeLanguage('hi')
    expect(tp('WAN link restored.')).toBe('WAN link बहाल हुआ।')
    expect(tp('Service OLTP relocated.')).toBe('Service OLTP relocate हुई।')
    expect(tp('node7 does not exist.')).toBe('node7 मौजूद नहीं है।')
  })
  it('falls back to English for unknown text, null, and slot-only templates', async () => {
    await i18n.changeLanguage('hi')
    expect(tp('Something new happened.')).toBe('Something new happened.')
    expect(tp(null)).toBeNull()
    expect(tp('Took 12 ms and more')).toBe('Took 12 ms and more')
  })
})
