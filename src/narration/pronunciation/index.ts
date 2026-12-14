import type { LanguageCode } from '../../i18n/languages'
import { bn } from './bn'
import { en } from './en'
import { hi } from './hi'
import { mr } from './mr'
import { ta } from './ta'
import { te } from './te'
import type { PronunciationDict } from './types'

export type { PronunciationDict }
export const DICTIONARIES: Record<LanguageCode, PronunciationDict> = { en, hi, ta, te, mr, bn }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const compiled = new Map<PronunciationDict, RegExp>()

function termRegex(d: PronunciationDict): RegExp {
  let re = compiled.get(d)
  if (!re) {
    const keys = Object.keys(d.terms).sort((a, b) => b.length - a.length).map(escape)
    // Whole tokens only: not inside a longer word, identifier or view name.
    re = new RegExp(`(?<![\\p{L}\\p{N}_$#])(${keys.join('|')})(?![\\p{L}\\p{N}_$#])`, 'gu')
    compiled.set(d, re)
  }
  return re
}

const spellDigits = (digits: string, d: PronunciationDict) => digits.split('').map((c) => d.digits[Number(c)] ?? c).join(' ')
const spellLetters = (s: string, d: PronunciationDict) => s.split('').map((c) => d.letters[c] ?? c).join(' ')

/**
 * Text → what the voice should say. Order matters:
 *  1. ORA-01555 → "ORA zero one five five five"
 *  2. V$SESSION / GV$INSTANCE → "V dollar SESSION"
 *  3. dictionary terms (LGWR → "L G W R")
 *  4. other all-consonant acronyms (2–5 capitals, e.g. "CKPT", "TNS") are spelled out
 *  5. symbols: "→" → "to", "%" → "percent"; code-ish underscores become spaces.
 */
export function applyPronunciation(text: string, lang: LanguageCode): string {
  const d = DICTIONARIES[lang] ?? en
  let s = text
  s = s.replace(/\bORA-(\d{3,5})\b/g, (_, n: string) => `${d.words.ora} ${spellDigits(n, d)}`)
  s = s.replace(/\b(G?V)\$([A-Z_]+)\b/g, (_, v: string, name: string) => `${spellLetters(v, d)} ${d.words.dollar} ${name.replace(/_/g, ' ').toLowerCase()}`)
  s = s.replace(termRegex(d), (m) => d.terms[m] ?? m)
  s = s.replace(/(?<![\p{L}\p{N}_$#])([BCDFGHJKLMNPQRSTVWXZ]{2,5})(?![\p{L}\p{N}_$#])/gu, (m) => spellLetters(m, d))
  s = s.replace(/\s*→\s*/g, ` ${d.words.to} `).replace(/(\d)\s?%/g, `$1 ${d.words.percent}`)
  s = s.replace(/([A-Za-z])_([A-Za-z])/g, '$1 $2')
  return s.replace(/\s{2,}/g, ' ').trim()
}
