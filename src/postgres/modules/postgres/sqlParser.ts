import type { ParseResult } from '../types'

/**
 * Playground classifier for the PostgreSQL module. Like the Oracle one, it
 * does not really parse SQL: it finds the statement type and maps it to a
 * walkthrough, or explains what is not animated yet.
 */
export const PLAYGROUND_EXAMPLES = [
  'SELECT order_id, status, total FROM orders WHERE order_id = 42;',
  'psql "host=db01 dbname=appdb user=app"',
  "UPDATE orders SET status = 'delivered' WHERE order_id = 42;",
  'DELETE FROM orders WHERE order_id = 41;',
  'VACUUM (VERBOSE) orders;',
  'CHECKPOINT;',
]

const LATER: Record<string, string> = {
  ROLLBACK: 'ROLLBACK is cheap in PostgreSQL: the transaction is marked aborted in pg_xact and its tuples simply stay invisible. Nothing is undone. A walkthrough is planned.',
  ABORT: 'ROLLBACK is cheap in PostgreSQL: the transaction is marked aborted in pg_xact and its tuples simply stay invisible. Nothing is undone.',
  BEGIN: 'BEGIN only opens a transaction block: no XID and no writes yet. Type the INSERT, UPDATE or DELETE that follows it. Isolation levels will be animated in the MVCC Lab.',
  START: 'START TRANSACTION only opens a transaction block. Type the INSERT, UPDATE or DELETE that follows it.',
  REPACK: 'REPACK (new in PG 19) rewrites a bloated table. It will be part of the Bloat & Vacuum Lab.',
  ANALYZE: 'ANALYZE refreshes planner statistics. It will be covered in the Planner level.',
}

/** Statements with a walkthrough of their own: first keyword → scenario, label and optional tip. */
const WRITES: Record<string, { scenarioId: string; label: string; tip?: string }> = {
  INSERT: { scenarioId: 'pg-insert', label: 'INSERT', tip: 'The animation inserts one row into orders inside an open transaction. COMMIT is the next walkthrough.' },
  UPDATE: { scenarioId: 'pg-update', label: 'UPDATE', tip: 'Switch on "status is indexed" under the timeline to compare a HOT and a non-HOT update.' },
  DELETE: { scenarioId: 'pg-delete', label: 'DELETE' },
  COMMIT: { scenarioId: 'pg-commit', label: 'COMMIT' },
  END: { scenarioId: 'pg-commit', label: 'COMMIT', tip: 'END is the same as COMMIT.' },
  CHECKPOINT: { scenarioId: 'pg-checkpoint', label: 'CHECKPOINT', tip: 'A manual CHECKPOINT runs at full speed; a timed one is spread out by checkpoint_completion_target.' },
  VACUUM: { scenarioId: 'pg-vacuum', label: 'VACUUM', tip: 'VACUUM FULL is different: it rewrites the whole table under an ACCESS EXCLUSIVE lock (PG 19 also offers REPACK). This animation shows a plain VACUUM.' },
}

function normalise(input: string): string {
  return input
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, "'x'")
    .replace(/"(?:[^"]|"")*"/g, '"x"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/;\s*$/, '')
    .trim()
}

export function classifySql(input: string): ParseResult {
  const raw = input.trim()
  const sql = normalise(input)
  if (!sql) return { kind: 'empty' }
  if (/;\s*\S/.test(sql)) return { kind: 'unsupported', message: 'Please type one statement at a time. The playground animates a single statement.' }
  const upper = sql.toUpperCase()
  const first = upper.split(/[\s(]/)[0]

  if (first === 'PSQL' || first === '\\C' || first === '\\CONNECT') {
    return { kind: 'ok', scenarioId: 'pg-connect', statementType: 'CONNECT', sql: raw }
  }
  if (first === 'SELECT' || first === 'WITH' || first === 'TABLE') {
    if (first === 'SELECT' && !/\bFROM\b/.test(upper)) {
      return {
        kind: 'ok',
        scenarioId: 'pg-select',
        statementType: 'SELECT',
        sql: raw,
        tip: 'PostgreSQL does not need FROM (there is no DUAL), and a SELECT without a table reads no pages. The animation shows a query that reads the orders table.',
      }
    }
    if (/\bFOR (UPDATE|SHARE|NO KEY UPDATE|KEY SHARE)\b/.test(upper)) {
      return { kind: 'ok', scenarioId: 'pg-select', statementType: 'SELECT ... FOR UPDATE', sql: raw, tip: 'FOR UPDATE also locks the rows by writing your XID into their xmax. Row locking is covered in the Lock Lab.' }
    }
    return { kind: 'ok', scenarioId: 'pg-select', statementType: 'SELECT', sql: raw }
  }
  if (first === 'EXPLAIN') {
    return {
      kind: 'ok',
      scenarioId: 'pg-select',
      statementType: 'EXPLAIN',
      sql: raw,
      tip: /ANALYZE/.test(upper) ? 'EXPLAIN ANALYZE really runs the query. On an INSERT, UPDATE or DELETE, wrap it in BEGIN ... ROLLBACK.' : 'Plain EXPLAIN stops after planning. The animation also shows execution.',
    }
  }
  if (first === 'PG_CTL') {
    return { kind: 'ok', scenarioId: 'pg-startup', statementType: 'pg_ctl', sql: raw }
  }
  if (WRITES[first]) {
    const w = WRITES[first]
    return { kind: 'ok', scenarioId: w.scenarioId, statementType: w.label, sql: raw, tip: w.tip }
  }
  if (LATER[first]) return { kind: 'unsupported', statementType: first, message: LATER[first] }
  if (['CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'GRANT', 'REVOKE', 'COMMENT'].includes(first)) {
    return {
      kind: 'unsupported',
      statementType: first,
      message: `${first} is DDL. In PostgreSQL, DDL is transactional: it can be rolled back, and there is no implicit COMMIT. It is not animated yet; try a SELECT or psql.`,
    }
  }
  return { kind: 'unsupported', message: `"${first}" is not something the playground understands yet. Try SELECT, EXPLAIN, or a psql connection command.` }
}
