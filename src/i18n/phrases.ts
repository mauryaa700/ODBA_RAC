import i18n from 'i18next'
import { DEFAULT_LANGUAGE } from './languages'

// Kept free of content/data imports so simulators can use it without import cycles.
/**
 * Translate runtime-generated text (simulator logs, inspector popups, verdicts) by its English
 * source text. phrases.json keys are English templates with {{v0}}-style slots, so a generated
 * string such as "Gap detected (sequences 41…43); resolving automatically." matches the template
 * "Gap detected (sequences {{v0}}…{{v1}}); resolving automatically." and the slot values are
 * carried into the translation. Unknown text is returned unchanged (English fallback).
 */
export function tp(english: string): string
export function tp(english: string | null): string | null
export function tp(english: string | null): string | null {
  if (english == null || i18n.language === DEFAULT_LANGUAGE || !english) return english
  const dict = i18n.store?.data?.[i18n.language]?.phrases as Record<string, string> | undefined
  if (!dict) return english
  const exact = dict[english]
  if (typeof exact === 'string' && exact) return exact
  for (const t of phraseTemplates(i18n.language, dict)) {
    const m = t.re.exec(english)
    if (!m) continue
    const vals = Object.fromEntries(t.slots.map((name, i) => [name, m[i + 1]]))
    return t.out.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vals[k] ?? '')
  }
  return english
}

interface PhraseTemplate { re: RegExp; slots: string[]; out: string }
const templateCache = new Map<string, { dict: object; list: PhraseTemplate[] }>()
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function phraseTemplates(lang: string, dict: Record<string, string>): PhraseTemplate[] {
  const hit = templateCache.get(lang)
  if (hit && hit.dict === dict) return hit.list
  const list: PhraseTemplate[] = []
  for (const [src, out] of Object.entries(dict)) {
    if (!out || !/\{\{\w+\}\}/.test(src)) continue
    // Too little fixed text (e.g. "{{v0}} ms") would match unrelated strings: exact match only.
    if ((src.replace(/\{\{\w+\}\}/g, '').match(/\p{L}/gu) ?? []).length < 4) continue
    const slots: string[] = []
    const parts = src.split(/\{\{(\w+)\}\}/)
    let re = '^'
    parts.forEach((part, i) => {
      if (i % 2 === 0) re += escapeRe(part)
      else { slots.push(part); re += '([\\s\\S]*?)' }
    })
    list.push({ re: new RegExp(re + '$'), slots, out })
  }
  // Longer literal text first, so specific templates win over generic ones.
  list.sort((a, b) => b.re.source.length - a.re.source.length)
  templateCache.set(lang, { dict, list })
  return list
}

/** Loads a language's files and fonts, overlays its content, then switches i18next. */
