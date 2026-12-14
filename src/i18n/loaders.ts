/** Lazy loaders for the per-language files (each JSON becomes its own chunk). */
const uiLoaders = import.meta.glob<{ default: Record<string, unknown> }>('../locales/*/ui.json')
const contentLoaders = import.meta.glob<{ default: Record<string, string> }>('../content/*/*.json')

export async function loadResource(lng: string, ns: string): Promise<Record<string, unknown>> {
  const loader = ns === 'ui' ? uiLoaders[`../locales/${lng}/ui.json`] : contentLoaders[`../content/${lng}/${ns}.json`]
  return loader ? (await loader()).default : {}
}
