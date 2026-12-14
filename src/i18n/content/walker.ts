/**
 * Content walker: finds every translatable string inside a data object and gives it a
 * stable key built from ids (not array positions) where possible, e.g.
 *   scenarios.select-query.steps.sel-send-sql.explanation
 * The same walker is used by the extractor (content/en/*.json), by i18n:check and at
 * runtime to overlay a language's strings onto the English data.
 */

/** Fields whose string values (or string arrays) are user-facing prose. */
export const TEXT_FIELDS = new Set([
  'title', 'name', 'shortName', 'description', 'details', 'explanation', 'notes', 'whyItMatters',
  'summary', 'branchLabel', 'packetLabel', 'scnMarker', 'question', 'answer', 'options',
  'definition', 'term', 'aka', 'message', 'reporter', 'text', 'hints', 'subtitle', 'label', 'group',
  'narration',
])

/** Values that look like ids / enums / code are never translated. */
const ENUM_LIKE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/
/** Objects under these fields are structure or simulator data, not prose. */
const SKIP_FIELDS = new Set([
  'cameraTarget', 'effects', 'initialState', 'lockActions', 'plan', 'dg', 'rac', 'maa', 'data', 'sessions',
  'consoleQueries', 'scene', 'replayOptions', 'replayUndoLab', 'result', 'position', 'size', 'labelOffset',
  'parametersExample', 'dbaSql', 'sqlExample', 'views', 'highlight', 'packetPath', 'timelineActions', 'inspectables',
])

export interface TextRef {
  key: string
  get: () => string
  set: (v: string) => void
}

function childKey(item: unknown, index: number): string {
  if (item && typeof item === 'object') {
    const o = item as Record<string, unknown>
    if (typeof o.id === 'string') return o.id
    if (typeof o.name === 'string' && 'description' in o && !('id' in o)) return o.name.replace(/\s+/g, '_')
  }
  return String(index)
}

/** Walk `value` and report every translatable string under `prefix`. */
export function walkText(value: unknown, prefix: string, out: TextRef[] = [], field = ''): TextRef[] {
  if (Array.isArray(value)) {
    value.forEach((item, i) => {
      const k = `${prefix}.${childKey(item, i)}`
      if (typeof item === 'string') {
        if (TEXT_FIELDS.has(field) && isProse(item)) out.push({ key: k, get: () => value[i], set: (v) => { value[i] = v } })
      } else walkText(item, k, out, field)
    })
    return out
  }
  if (!value || typeof value !== 'object' || typeof value === 'function') return out
  const o = value as Record<string, unknown>
  for (const [f, v] of Object.entries(o)) {
    if (SKIP_FIELDS.has(f)) continue
    const k = `${prefix}.${f}`
    if (typeof v === 'string') {
      // InitParameter names (LOG_ARCHIVE_DEST_n) are technical identifiers.
      if (f === 'name' && field === 'parameters') continue
      if (TEXT_FIELDS.has(f) && isProse(v)) out.push({ key: k, get: () => o[f] as string, set: (nv) => { o[f] = nv } })
    } else if (Array.isArray(v)) {
      walkText(v, k, out, f)
    } else if (v && typeof v === 'object') {
      walkText(v, k, out, f)
    }
  }
  return out
}

function isProse(s: string): boolean {
  if (!s.trim()) return false
  if (ENUM_LIKE.test(s)) return false
  return /[A-Za-z]/.test(s)
}
