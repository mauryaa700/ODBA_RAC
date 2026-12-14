import { languageInfo, type LanguageCode } from './languages'

/**
 * Script fonts are loaded only for the active language (each is a separate CSS chunk
 * with unicode-range subsets, so the browser fetches just the glyph files it needs).
 */
const loaders: Record<string, () => Promise<unknown>> = {
  devanagari: () => Promise.all([import('@fontsource/noto-sans-devanagari/400.css'), import('@fontsource/noto-sans-devanagari/600.css'), import('@fontsource/noto-sans-devanagari/700.css')]),
  tamil: () => Promise.all([import('@fontsource/noto-sans-tamil/400.css'), import('@fontsource/noto-sans-tamil/700.css')]),
  telugu: () => Promise.all([import('@fontsource/noto-sans-telugu/400.css'), import('@fontsource/noto-sans-telugu/700.css')]),
  bengali: () => Promise.all([import('@fontsource/noto-sans-bengali/400.css'), import('@fontsource/noto-sans-bengali/700.css')]),
}
const loaded = new Set<string>()

export async function loadFontFor(code: LanguageCode): Promise<void> {
  const font = languageInfo(code).font
  if (!font || loaded.has(font)) return
  loaded.add(font)
  try {
    await loaders[font]()
  } catch {
    loaded.delete(font) // offline: the system font stack still renders the script
  }
}
