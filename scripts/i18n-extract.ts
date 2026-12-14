/**
 * Regenerates src/content/en/*.json from the English data files (src/data/*.ts).
 * Run after editing English content: `npm run i18n:extract`. Then translate the new or
 * changed keys in src/content/{lang}/*.json (i18n:check lists them).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractEnglish } from '../src/i18n/content'
import { collectPhrases } from './lib/phrases'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'src/content/en')
mkdirSync(dir, { recursive: true })
const en = extractEnglish()
let total = 0
for (const [ns, dict] of Object.entries(en)) {
  const sorted = Object.fromEntries(Object.entries(dict).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(dir, `${ns}.json`), JSON.stringify(sorted, null, 2) + '\n')
  total += Object.keys(dict).length
  console.log(`content/en/${ns}.json  ${Object.keys(dict).length} keys`)
}
// phrases.json: runtime-generated English text (simulator logs, inspector popups, verdicts),
// collected from the source as templates. tp() matches generated strings against them.
const phrases = collectPhrases(root)
writeFileSync(join(dir, 'phrases.json'), JSON.stringify(Object.fromEntries(phrases.map((p) => [p, p])), null, 2) + '\n')
console.log(`content/en/phrases.json  ${phrases.length} keys`)
total += phrases.length
console.log(`${total} content keys`)
