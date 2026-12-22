import type { OracleBridge, VersionTag } from '../../../../types'
import type { ConsoleHandler } from '../../../../sim/psqlRouter'

/** One troubleshooting case. Every word and every result row lives in the case's data file. */
export interface CaseDef {
  id: string
  title: string
  difficulty: 1 | 2 | 3
  /** The alert or complaint that opens the case. */
  ticket: { from: string; text: string }
  summary: string
  oracle?: OracleBridge
  since?: VersionTag
  console: {
    settings: Record<string, string>
    handlers: ConsoleHandler[]
    /** Settings that count as evidence when the learner looks them up (SHOW or pg_settings). */
    settingEvidence?: Record<string, string>
    /** Extra queries offered in the library for this case (e.g. the slow query to EXPLAIN). */
    library?: { label: string; sql: string }[]
  }
  evidence: { id: string; label: string; points: number }[]
  hints: string[]
  diagnosis: { id: string; label: string; correct: boolean; why: string }[]
  fixes: { id: string; label: string; sql?: string; verdict: 'best' | 'ok' | 'harmful'; points: number; why: string }[]
  scoring: { queryPenaltyAfter: number; hintCost: number }
  replay: { caption: string; sql?: string; evidence?: string }[]
  lesson: string
  verify?: string
}
