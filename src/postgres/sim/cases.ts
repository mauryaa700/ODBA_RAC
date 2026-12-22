/**
 * Troubleshooting case session: queries run, evidence found, hints used, diagnosis and fix chosen,
 * and the score. Pure logic; the case texts live in modules/postgres/data/cases/.
 */
import { normalize, runPsql, type ConsoleHandler, type ConsoleOutput } from './psqlRouter'

export interface CaseShape {
  console: { settings: Record<string, string>; handlers: ConsoleHandler[]; settingEvidence?: Record<string, string> }
  evidence: { id: string; points: number }[]
  hints: string[]
  diagnosis: { id: string; correct: boolean }[]
  fixes: { id: string; verdict: 'best' | 'ok' | 'harmful'; points: number }[]
  scoring: { queryPenaltyAfter: number; hintCost: number }
}

export interface CaseSession {
  queries: { sql: string; out: ConsoleOutput }[]
  found: string[]
  hintsUsed: number
  diagnosis: string | null
  fix: string | null
}

export const newSession = (): CaseSession => ({ queries: [], found: [], hintsUsed: 0, diagnosis: null, fix: null })

export function query(c: CaseShape, defaults: ConsoleHandler[], s: CaseSession, sql: string): CaseSession {
  if (s.fix) return s
  const out = runPsql(sql, c.console.settings, c.console.handlers, defaults)
  const ids: string[] = []
  if (out.evidence) ids.push(out.evidence)
  // A setting looked up with SHOW, current_setting() or pg_settings can be evidence too.
  if (out.kind === 'table') {
    const q = normalize(sql)
    for (const [name, ev] of Object.entries(c.console.settingEvidence ?? {}))
      if (q.includes(name) && (out.table.columns.includes(name) || out.table.columns.includes('current_setting') || out.table.rows.some((r) => r[0] === name))) ids.push(ev)
  }
  const found = [...s.found, ...ids.filter((id, i) => ids.indexOf(id) === i && !s.found.includes(id) && c.evidence.some((e) => e.id === id))]
  return { ...s, queries: [...s.queries, { sql, out }], found }
}

/** Queries that count toward the penalty: everything the server answered. */
export const counted = (s: CaseSession) => s.queries.filter((q) => q.out.kind !== 'notice' || q.out.code === 'text').length

export const takeHint = (c: CaseShape, s: CaseSession): CaseSession => (s.hintsUsed >= c.hints.length || s.diagnosis ? s : { ...s, hintsUsed: s.hintsUsed + 1 })
export const diagnose = (s: CaseSession, id: string): CaseSession => (s.diagnosis ? s : { ...s, diagnosis: id })
export const chooseFix = (s: CaseSession, id: string): CaseSession => (s.fix || !s.diagnosis ? s : { ...s, fix: id })

export interface Score {
  evidence: number
  evidenceMax: number
  diagnosis: number
  fix: number
  queryPenalty: number
  hintPenalty: number
  total: number
}

export const DIAGNOSIS_POINTS = 30
export const MAX_QUERY_PENALTY = 10

export function score(c: CaseShape, s: CaseSession): Score {
  const evidenceMax = c.evidence.reduce((a, e) => a + e.points, 0)
  const evidence = c.evidence.filter((e) => s.found.includes(e.id)).reduce((a, e) => a + e.points, 0)
  const diagnosis = s.diagnosis && c.diagnosis.find((d) => d.id === s.diagnosis)?.correct ? DIAGNOSIS_POINTS : 0
  const fix = s.fix ? (c.fixes.find((f) => f.id === s.fix)?.points ?? 0) : 0
  const queryPenalty = Math.min(MAX_QUERY_PENALTY, Math.max(0, counted(s) - c.scoring.queryPenaltyAfter))
  const hintPenalty = s.hintsUsed * c.scoring.hintCost
  const total = Math.max(0, Math.min(100, evidence + diagnosis + fix - queryPenalty - hintPenalty))
  return { evidence, evidenceMax, diagnosis, fix, queryPenalty, hintPenalty, total }
}
