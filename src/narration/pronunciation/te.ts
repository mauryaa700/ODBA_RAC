import { en } from './en'
import type { PronunciationDict } from './types'

/** Telugu: structure only (content not translated yet). Acronyms stay spelled in Latin letters. */
export const te: PronunciationDict = {
  ...en,
  digits: ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది'],
  words: { ora: 'ORA', dollar: 'డాలర్', to: 'నుండి', percent: 'శాతం' },
}
