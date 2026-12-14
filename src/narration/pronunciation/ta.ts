import { en } from './en'
import type { PronunciationDict } from './types'

/** Tamil: structure only (content not translated yet). Acronyms stay spelled in Latin letters. */
export const ta: PronunciationDict = {
  ...en,
  digits: ['பூஜ்ஜியம்', 'ஒன்று', 'இரண்டு', 'மூன்று', 'நான்கு', 'ஐந்து', 'ஆறு', 'ஏழு', 'எட்டு', 'ஒன்பது'],
  words: { ora: 'ORA', dollar: 'டாலர்', to: 'முதல்', percent: 'சதவீதம்' },
}
