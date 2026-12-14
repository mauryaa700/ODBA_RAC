/**
 * A pronunciation dictionary changes only what is SPOKEN (captions keep the original text).
 * - terms: exact tokens (case-sensitive, whole word) → spoken form. Longest match wins.
 * - letters: how each Latin letter is spoken when an acronym is spelled out.
 * - digits: spoken digits, used for ORA- error codes ("ORA zero one five five five").
 * - words: extra spoken words used by the generic rules.
 */
export interface PronunciationDict {
  terms: Record<string, string>
  letters: Record<string, string>
  digits: [string, string, string, string, string, string, string, string, string, string]
  words: { ora: string; dollar: string; to: string; percent: string }
}

export const LATIN_LETTERS: Record<string, string> = Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => [c, c]))
