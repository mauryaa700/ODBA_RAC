import type { PronunciationDict } from './types'
import { hi } from './hi'

/** Marathi: Devanagari letter names as in Hindi, Marathi digits. Needs a native speaker's review. */
export const mr: PronunciationDict = {
  ...hi,
  digits: ['शून्य', 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ'],
  words: { ora: 'ओ आर ए', dollar: 'डॉलर', to: 'ते', percent: 'टक्के' },
}
