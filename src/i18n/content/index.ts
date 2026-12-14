import { walkText, type TextRef } from './walker'
import { contentSources } from './sources'

/**
 * Applies a language's content files to the shared data objects in place.
 * English originals are remembered the first time, so switching back (or a key
 * missing in the target language) restores the English text: per-key fallback.
 */
let refs: TextRef[] | null = null
const english = new Map<string, string>()

function collect(): TextRef[] {
  if (refs) return refs
  refs = []
  for (const [ns, value] of Object.entries(contentSources())) walkText(value, ns, refs)
  for (const r of refs) if (!english.has(r.key)) english.set(r.key, r.get())
  return refs
}

/** dicts: namespace → flat key → text, where key = path without the namespace prefix. */
export function applyContentLocale(_lang: string, dicts: Record<string, Record<string, string>>): { applied: number; missing: number } {
  let applied = 0
  let missing = 0
  for (const r of collect()) {
    const dot = r.key.indexOf('.')
    const ns = r.key.slice(0, dot)
    const v = dicts[ns]?.[r.key.slice(dot + 1)]
    if (typeof v === 'string' && v.trim()) {
      r.set(v)
      applied++
    } else {
      r.set(english.get(r.key)!)
      missing++
    }
  }
  return { applied, missing }
}

/** English content as flat dictionaries (used by the extractor and i18n:check). */
export function extractEnglish(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  for (const r of collect()) {
    const dot = r.key.indexOf('.')
    const ns = r.key.slice(0, dot)
    ;(out[ns] ??= {})[r.key.slice(dot + 1)] = english.get(r.key)!
  }
  return out
}
