import i18n, { type TOptions } from 'i18next'
import { initReactI18next } from 'react-i18next'
import resourcesToBackend from 'i18next-resources-to-backend'
import enUi from '../locales/en/ui.json'
import { applyContentLocale } from './content'
import { loadFontFor } from './fonts'
import { CONTENT_NAMESPACES, DEFAULT_LANGUAGE, LANGUAGE_CODES, type LanguageCode } from './languages'
import { useSettingsStore } from '../store/settingsStore'

export * from './languages'

/**
 * i18n setup.
 * - `ui` namespace: interface strings (src/locales/{lang}/ui.json). English is bundled so the
 *   first paint never shows keys; other languages are lazy-loaded chunks.
 * - content namespaces (scenarios, components, cases, quizzes, glossary, learningPath, phrases):
 *   per-locale content files (src/content/{lang}/*.json) keyed by stable ids, overlaid onto the
 *   English data objects when the language changes (see ./content).
 * Missing keys fall back to English, key by key.
 */

export const i18nReady = i18n
  .use(initReactI18next)
  .use(
    // The loaders module (import.meta.glob) is only pulled in when a language is loaded.
    resourcesToBackend(async (lng: string, ns: string) => (await import('./loaders')).loadResource(lng, ns)),
  )
  .init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: LANGUAGE_CODES,
    ns: ['ui'],
    defaultNS: 'ui',
    partialBundledLanguages: true,
    resources: { en: { ui: enUi } },
    interpolation: { escapeValue: false },
    returnNull: false,
    react: { useSuspense: false },
  })

/** Translate an interface string (namespace `ui`). Non-hook: the app re-renders on language change. */
export function tr(key: string, options?: TOptions): string {
  return i18n.t(key, { ns: 'ui', ...options }) as string
}

export { tp } from './phrases'

export async function changeLanguage(code: LanguageCode): Promise<void> {
  await i18nReady
  await Promise.all([i18n.loadLanguages(code), i18n.loadNamespaces(['ui', ...CONTENT_NAMESPACES]), loadFontFor(code)])
  const dicts = Object.fromEntries(CONTENT_NAMESPACES.map((ns) => [ns, (i18n.getResourceBundle(code, ns) ?? {}) as Record<string, string>]))
  applyContentLocale(code, dicts)
  await i18n.changeLanguage(code)
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code
    document.documentElement.dataset.lang = code
  }
}

/** Startup: apply the saved / detected language before the first render. */
export async function initI18n(): Promise<void> {
  await i18nReady
  const code = useSettingsStore.getState().language
  if (code !== DEFAULT_LANGUAGE) await changeLanguage(code).catch(() => undefined)
  else if (typeof document !== 'undefined') document.documentElement.lang = 'en'
}

export { i18n }
