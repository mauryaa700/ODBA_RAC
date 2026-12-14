import { en } from './en'
import type { PronunciationDict } from './types'

/** Bengali: structure only (content not translated yet). Acronyms stay spelled in Latin letters. */
export const bn: PronunciationDict = {
  ...en,
  digits: ['শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়'],
  words: { ora: 'ORA', dollar: 'ডলার', to: 'থেকে', percent: 'শতাংশ' },
}
