/** Supported languages. Only en and hi are fully translated; the others fall back to English per key. */
export const LANGUAGES = [
  { code: 'en', native: 'English', english: 'English', speech: ['en-IN', 'en-GB', 'en-US', 'en'], font: null },
  { code: 'hi', native: 'हिन्दी', english: 'Hindi', speech: ['hi-IN', 'hi'], font: 'devanagari' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil', speech: ['ta-IN', 'ta'], font: 'tamil' },
  { code: 'te', native: 'తెలుగు', english: 'Telugu', speech: ['te-IN', 'te'], font: 'telugu' },
  { code: 'mr', native: 'मराठी', english: 'Marathi', speech: ['mr-IN', 'mr'], font: 'devanagari' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali', speech: ['bn-IN', 'bn-BD', 'bn'], font: 'bengali' },
] as const

export type LanguageCode = (typeof LANGUAGES)[number]['code']
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as LanguageCode[]
export const DEFAULT_LANGUAGE: LanguageCode = 'en'
/** Namespaces: `ui` = interface strings, the rest = per-locale content files (see src/content/). */
export const UI_NAMESPACES = ['ui'] as const
export const CONTENT_NAMESPACES = ['scenarios', 'components', 'cases', 'quizzes', 'glossary', 'learningPath', 'phrases'] as const
export type ContentNamespace = (typeof CONTENT_NAMESPACES)[number]

export const isLanguage = (v: unknown): v is LanguageCode => typeof v === 'string' && (LANGUAGE_CODES as string[]).includes(v)
export const languageInfo = (code: LanguageCode) => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]

/** First supported language in the browser's preference list (hi-IN → hi), else English. */
export function detectBrowserLanguage(langs: readonly string[] | undefined): LanguageCode {
  for (const l of langs ?? []) {
    const base = l.toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return DEFAULT_LANGUAGE
}
