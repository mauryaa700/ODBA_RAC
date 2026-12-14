/**
 * npm run i18n:check
 *
 * Reports, per language:
 *   - missing keys (UI strings in src/locales/{lang}/ui.json, content in src/content/{lang}/*.json)
 *   - unused keys (present in a language file but not in English, or UI keys no code uses)
 *   - placeholder mismatches ({{name}} in English but not in the translation)
 *   - Oracle terms dropped from a translation (SGA, LGWR, ORA-01555, V$SESSION... must stay in English)
 * and for the whole app:
 *   - tr('key') calls whose key does not exist in English
 *   - English content files out of date with src/data (run npm run i18n:extract)
 *   - hard-coded user-facing strings left in .tsx files
 *
 * Exit code 1 when English or a fully translated language (en, hi) has problems.
 * Other languages (ta, te, mr, bn) are structure-only for now: their coverage is reported, not enforced.
 * Flags: --verbose (list every key), --lang=hi (one language).
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractEnglish } from '../src/i18n/content'
import { findHardcoded } from './lib/hardcoded'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const verbose = process.argv.includes('--verbose')
const onlyLang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7)
const LANGS = ['en', 'hi', 'ta', 'te', 'mr', 'bn']
const ENFORCED = new Set(['en', 'hi'])
const CONTENT_NS = ['scenarios', 'components', 'cases', 'quizzes', 'glossary', 'learningPath', 'phrases']

type Dict = Record<string, string>
const flatten = (o: unknown, prefix = '', out: Dict = {}): Dict => {
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) flatten(v, prefix ? `${prefix}.${k}` : k, out)
  else if (typeof o === 'string') out[prefix] = o
  return out
}
const readJson = (p: string): unknown => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {})
const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(',')
/** Oracle terms that must survive translation unchanged. */
const TERM_RE = /\b(?:ORA-\d{5}|G?V\$[A-Z_]+|DBA_[A-Z_]+|SGA|PGA|LGWR|DBWn|SCN|CKPT|SMON|PMON|ARCn|RMAN|DGMGRL|ASM|RAC|FSFO|ITL|SQL)\b/g
const terms = (s: string) => new Set(s.match(TERM_RE) ?? [])

let failures = 0
const lines: string[] = []
const say = (s = '') => lines.push(s)
const problem = (lang: string, msg: string) => {
  if (ENFORCED.has(lang)) failures++
  say(msg)
}

// ── English sources ──
const enUi = flatten(readJson(join(root, 'src/locales/en/ui.json')))
const enContent: Record<string, Dict> = {}
for (const ns of CONTENT_NS) enContent[ns] = readJson(join(root, `src/content/en/${ns}.json`)) as Dict

// ── English content up to date with src/data? ──
const fresh = extractEnglish()
for (const [ns, dict] of Object.entries(fresh)) {
  const file = enContent[ns] ?? {}
  const missing = Object.keys(dict).filter((k) => file[k] === undefined)
  const changed = Object.keys(dict).filter((k) => file[k] !== undefined && file[k] !== dict[k])
  const stale = Object.keys(file).filter((k) => dict[k] === undefined)
  if (missing.length || changed.length || stale.length) {
    problem('en', `✗ content/en/${ns}.json is out of date with src/data (${missing.length} new, ${changed.length} changed, ${stale.length} removed): run npm run i18n:extract`)
    if (verbose) for (const k of [...missing, ...changed, ...stale].slice(0, 50)) say(`    ${k}`)
  }
}

// ── tr('key') usage ──
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(tsx?|mjs)$/.test(p) && !p.includes('.test.')) out.push(p)
  }
  return out
}
const used = new Set<string>()
const dynamicPrefixes = new Set<string>()
for (const f of walk(join(root, 'src'))) {
  const src = readFileSync(f, 'utf8')
  for (const m of src.matchAll(/\btr\(\s*'([^']+)'/g)) used.add(m[1])
  for (const m of src.matchAll(/\btr\(\s*`([^`$]+)\$\{/g)) dynamicPrefixes.add(m[1])
  for (const m of src.matchAll(/\bkey:\s*'([a-zA-Z]+\.[a-zA-Z0-9_.]+)'/g)) used.add(m[1])
  for (const m of src.matchAll(/'(narration\.[a-zA-Z]+)'/g)) used.add(m[1])
}
const undefinedKeys = [...used].filter((k) => enUi[k] === undefined)
if (undefinedKeys.length) {
  problem('en', `✗ ${undefinedKeys.length} tr() keys have no English text: ${undefinedKeys.slice(0, 20).join(', ')}`)
}
const unusedUi = Object.keys(enUi).filter((k) => !used.has(k) && ![...dynamicPrefixes].some((p) => k.startsWith(p)))
say(`UI: ${Object.keys(enUi).length} English keys, ${used.size} referenced in code, ${unusedUi.length} unused`)
if (unusedUi.length && verbose) for (const k of unusedUi) say(`    unused: ${k}`)

// ── per language ──
for (const lang of LANGS.filter((l) => l !== 'en' && (!onlyLang || l === onlyLang))) {
  say()
  say(`── ${lang} ${ENFORCED.has(lang) ? '(fully translated: enforced)' : '(structure only: falls back to English)'}`)
  const ui = flatten(readJson(join(root, `src/locales/${lang}/ui.json`)))
  const report = (label: string, en: Dict, tr: Dict) => {
    const missing = Object.keys(en).filter((k) => !tr[k]?.trim())
    const extra = Object.keys(tr).filter((k) => en[k] === undefined)
    const ph = Object.keys(en).filter((k) => tr[k] && placeholders(en[k]) !== placeholders(tr[k]))
    const lostTerms = Object.keys(en).filter((k) => {
      if (!tr[k]) return false
      const t = terms(tr[k])
      return [...terms(en[k])].some((x) => !t.has(x))
    })
    const pct = Object.keys(en).length ? Math.round((100 * (Object.keys(en).length - missing.length)) / Object.keys(en).length) : 100
    const head = `${label}: ${pct}% translated (${missing.length} missing, ${extra.length} unused, ${ph.length} placeholder mismatches, ${lostTerms.length} with Oracle terms changed)`
    if (missing.length || ph.length) problem(lang, (ENFORCED.has(lang) ? '✗ ' : '· ') + head)
    else if (extra.length || lostTerms.length) say('! ' + head)
    else say('✓ ' + head)
    if (verbose || ENFORCED.has(lang)) {
      for (const k of missing.slice(0, verbose ? 1e9 : 15)) say(`    missing: ${k}`)
      if (!verbose && missing.length > 15) say(`    … ${missing.length - 15} more (--verbose)`)
      for (const k of extra.slice(0, verbose ? 1e9 : 10)) say(`    unused: ${k}`)
      for (const k of ph.slice(0, 20)) say(`    placeholders differ: ${k}`)
      for (const k of lostTerms.slice(0, verbose ? 1e9 : 10)) say(`    check terms: ${k}`)
    }
  }
  report('ui', enUi, ui)
  for (const ns of CONTENT_NS) report(`content/${ns}`, enContent[ns] ?? {}, (readJson(join(root, `src/content/${lang}/${ns}.json`)) as Dict) ?? {})
}

// ── hard-coded strings ──
const hard = findHardcoded(root)
say()
if (hard.length) {
  problem('en', `✗ ${hard.length} hard-coded user-facing strings in .tsx files (wrap them in tr(), or mark technical text with // i18n-ignore):`)
  for (const h of hard.slice(0, 40)) say(`    ${h.file}:${h.line}  ${h.text}`)
} else say('✓ No hard-coded user-facing strings found in .tsx files')

console.log(lines.join('\n'))
console.log(failures ? `\n${failures} problem(s) in en/hi.` : '\nOK: en and hi are complete.')
process.exit(failures ? 1 : 0)
