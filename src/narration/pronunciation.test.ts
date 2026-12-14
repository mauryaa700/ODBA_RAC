import { describe, expect, it } from 'vitest'
import { applyPronunciation } from './pronunciation'

describe('pronunciation dictionaries', () => {
  it('English: spells acronyms and error codes so they are spoken clearly', () => {
    expect(applyPronunciation('LGWR writes the SGA redo.', 'en')).toBe('L G W R writes the S G A redo.')
    expect(applyPronunciation('ORA-01555: snapshot too old', 'en')).toBe('ORA zero one five five five: snapshot too old')
    expect(applyPronunciation('DBWn writes dirty buffers', 'en')).toBe('D B writer writes dirty buffers')
    expect(applyPronunciation('Query V$SESSION now', 'en')).toBe('Query V dollar session now')
  })
  it('only replaces whole tokens', () => {
    expect(applyPronunciation('SGAX and XSGA and LGWR.', 'en')).toBe('SGAX and XSGA and L G W R.')
    expect(applyPronunciation('the SCN_BASE column', 'en')).toBe('the SCN BASE column')
  })
  it('Hindi: Devanagari letter names and Hindi digits', () => {
    expect(applyPronunciation('COMMIT होने पर LGWR लिखता है।', 'hi')).toBe('कमिट होने पर एल जी डब्ल्यू आर लिखता है।')
    expect(applyPronunciation('ORA-00060', 'hi')).toBe('ओ आर ए शून्य शून्य शून्य छह शून्य')
    expect(applyPronunciation('SGA', 'hi')).toBe('एस जी ए')
  })
  it('spells unknown consonant-only acronyms', () => {
    expect(applyPronunciation('TNS and SQL', 'en')).toBe('T N S and sequel')
  })
})
