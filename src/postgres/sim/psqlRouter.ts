/**
 * Simulated psql for the Troubleshoot tab. Pure logic: it matches a typed query to a result
 * fixture from the case's data file. No text of its own except echoing names the user typed.
 *
 * Matching: a handler matches when every relation and every keyword it lists appears in the
 * query (case-insensitive, whitespace-collapsed). The most specific match wins (more terms).
 * The case's handlers and the shared defaults (a healthy server) compete; on a tie the case wins.
 * Statements that would change something are refused: fixes are chosen in the Fix step.
 */

export interface ResultTable {
  columns: string[]
  rows: (string | number | null)[][]
}

export type HandlerResult = ResultTable | { error: string } | { notice: string }

export interface ConsoleHandler {
  id: string
  match: { relations: string[]; keywords?: string[] }
  result: HandlerResult
  /** Evidence id this result reveals. */
  evidence?: string
}

export type ConsoleOutput =
  | { kind: 'table'; table: ResultTable; handler?: string; evidence?: string }
  | { kind: 'error'; text: string; handler?: string; evidence?: string }
  | { kind: 'notice'; code: 'readOnly' | 'unknown' | 'empty' | 'help' | 'quit' | 'text'; text?: string; handler?: string; evidence?: string }

export const normalize = (sql: string) =>
  sql
    .toLowerCase()
    .replace(/--[^\n]*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/;\s*$/, '')
    .trim()

const has = (q: string, term: string) => {
  const t = term.toLowerCase()
  if (/^[a-z_][a-z0-9_]*$/.test(t)) return new RegExp(`(^|[^a-z0-9_])${t}([^a-z0-9_]|$)`).test(q)
  return q.includes(t)
}

const specificity = (h: ConsoleHandler) => h.match.relations.length * 10 + (h.match.keywords?.length ?? 0)

export function bestHandler(q: string, handlers: ConsoleHandler[]): ConsoleHandler | null {
  let best: ConsoleHandler | null = null
  let bestScore = -1
  for (const h of handlers) {
    const terms = [...h.match.relations, ...(h.match.keywords ?? [])]
    if (!terms.every((t) => has(q, t))) continue
    const score = specificity(h)
    if (score > bestScore) {
      best = h
      bestScore = score
    }
  }
  return best
}

const WRITE = /^(vacuum|analyze|alter|create|drop|update|delete|insert|truncate|reindex|repack|cluster|checkpoint|grant|revoke|set |reset|begin|commit|rollback|lock|comment|refresh|call)\b|pg_(terminate|cancel)_backend|pg_drop_replication_slot|pg_reload_conf|rollback prepared|commit prepared/

function toOutput(h: ConsoleHandler): ConsoleOutput {
  const r = h.result
  if ('error' in r) return { kind: 'error', text: r.error, handler: h.id, evidence: h.evidence }
  if ('notice' in r) return { kind: 'notice', code: 'text', text: r.notice, handler: h.id, evidence: h.evidence }
  return { kind: 'table', table: r, handler: h.id, evidence: h.evidence }
}

/** Runs one line typed at the psql prompt. */
export function runPsql(sql: string, settings: Record<string, string>, handlers: ConsoleHandler[], defaults: ConsoleHandler[]): ConsoleOutput {
  const q = normalize(sql)
  if (!q) return { kind: 'notice', code: 'empty' }
  if (q === '\\?' || q === 'help' || q === '\\h') return { kind: 'notice', code: 'help' }
  if (q === '\\q') return { kind: 'notice', code: 'quit' }
  if (WRITE.test(q)) return { kind: 'notice', code: 'readOnly' }

  // SHOW name / SHOW ALL
  const show = q.match(/^show ([a-z_.]+)$/)
  if (show) {
    if (show[1] === 'all') return { kind: 'table', table: { columns: ['name', 'setting'], rows: Object.entries(settings).sort().map(([k, v]) => [k, v]) } }
    const v = settings[show[1]]
    const h = bestHandler(q, handlers)
    if (v === undefined) return { kind: 'error', text: `ERROR:  unrecognized configuration parameter "${show[1]}"` }
    return { kind: 'table', table: { columns: [show[1]], rows: [[v]] }, handler: h?.id, evidence: h?.evidence }
  }
  // current_setting('x') or pg_settings with quoted names
  const cs = [...q.matchAll(/current_setting\('([a-z_.]+)'\)/g)].map((m) => m[1])
  if (cs.length && !/ from /.test(q)) {
    const h = bestHandler(q, handlers)
    return { kind: 'table', table: { columns: cs.map(() => 'current_setting'), rows: [cs.map((n) => settings[n] ?? null)] }, handler: h?.id, evidence: h?.evidence }
  }

  // The case's answer wins unless a shared default matches the query more closely.
  const c = bestHandler(q, handlers)
  const d = bestHandler(q, defaults)
  const h = c && (!d || specificity(c) >= specificity(d)) ? c : d
  if (h) return toOutput(h)

  if (has(q, 'pg_settings')) {
    const names = [...q.matchAll(/'([a-z_.]+)'/g)].map((m) => m[1]).filter((n) => n in settings)
    const rows = (names.length ? names : Object.keys(settings).sort()).map((n) => [n, settings[n]])
    return { kind: 'table', table: { columns: ['name', 'setting'], rows } }
  }

  return { kind: 'notice', code: 'unknown' }
}
