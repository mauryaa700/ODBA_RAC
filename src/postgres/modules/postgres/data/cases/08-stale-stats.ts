import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseStaleStats: CaseDef = {
  id: 'report-after-load',
  title: 'The 3-hour report',
  difficulty: 3,
  ticket: { from: 'Finance, 10:30', text: 'The daily revenue report used to take 2 minutes. Today it ran for 3 hours and we cancelled it. This morning the data team bulk-loaded 50 million rows into events.' },
  summary: 'A report suddenly picks a terrible plan after a big data load.',
  oracle: {
    oracle: 'DBMS_STATS.GATHER_TABLE_STATS, stale statistics after a load',
    postgres: 'ANALYZE and autoanalyze, n_mod_since_analyze',
    explanation: 'Like Oracle, the planner relies on table statistics. Autoanalyze refreshes them after enough changes, but only if autovacuum may work on the table. A bulk load followed by a query, before statistics catch up, gets plans made for the old table.',
  },
  console: {
    settings: { ...baseSettings },
    handlers: [
      {
        id: 'tables',
        match: { relations: ['pg_stat_user_tables'] },
        result: T(['relname', 'n_live_tup', 'n_dead_tup', 'last_autovacuum', 'last_autoanalyze', 'n_mod_since_analyze'], [
          ['events', 400_112, 0, '2026-12-20 03:10', '2026-12-20 03:11', 50_000_000],
          ['customers', 310_000, 1_200, '2026-12-22 09:10', '2026-12-22 09:10', 800],
          ['orders', 2_400_000, 12_100, '2026-12-22 09:55', '2026-12-22 09:40', 6_300],
        ]),
        evidence: 'stale',
      },
      { id: 'reloptions', match: { relations: ['pg_class'], keywords: ['reloptions'] }, result: T(['relname', 'reloptions'], [['events', '{autovacuum_enabled=false}']]), evidence: 'avOff' },
      {
        id: 'explain',
        match: { relations: ['events'], keywords: ['explain'] },
        result: {
          notice:
            'Nested Loop  (cost=0.84..2410.22 rows=12 width=40)\n  ->  Index Scan using events_day_idx on events e  (cost=0.42..36.12 rows=12 width=24)\n        Index Cond: (day = CURRENT_DATE)\n  ->  Index Scan using orders_pkey on orders o  (cost=0.43..197.80 rows=1 width=24)\n        Index Cond: (id = e.order_id)\n-- EXPLAIN without ANALYZE: the planner expects 12 rows; today there are 48 million',
        },
        evidence: 'estimate',
      },
      { id: 'count', match: { relations: ['events'], keywords: ['count('] }, result: T(['count'], [[50_400_112]]), evidence: 'estimate' },
      { id: 'sizes', match: { relations: ['pg_stat_user_tables'], keywords: ['pg_total_relation_size'] }, result: T(['relname', 'total_size'], [['events', '19 GB'], ['orders', '1.2 GB'], ['customers', '96 MB']]) },
    ],
    library: [
      { label: 'EXPLAIN the report', sql: 'EXPLAIN SELECT e.day, sum(o.total)\n  FROM events e JOIN orders o ON o.id = e.order_id\n WHERE e.day = CURRENT_DATE GROUP BY e.day;' },
      { label: 'Count rows in events', sql: 'SELECT count(*) FROM events;' },
    ],
  },
  evidence: [
    { id: 'stale', label: 'events: n_live_tup says 400,000, n_mod_since_analyze is 50 million, last analyzed 2 days ago', points: 15 },
    { id: 'estimate', label: 'The planner expects 12 rows for today; there are about 48 million', points: 15 },
    { id: 'avOff', label: 'autovacuum_enabled = false on events (left over from the load)', points: 10 },
  ],
  hints: ['Compare what the statistics think about events with reality.', 'Autoanalyze should have caught 50 million changes. Is it allowed to run on events?'],
  diagnosis: [
    { id: 'stale', label: 'Statistics on events are stale after the load, so the planner chose a nested loop for 48 million rows', correct: true, why: 'The planner thinks events has 400,000 rows and today has 12. A nested loop is perfect for 12 rows and terrible for 48 million. Autoanalyze could not fix it because autovacuum was switched off on the table for the load.' },
    { id: 'index', label: 'An index is missing', correct: false, why: 'The plan uses indexes; it is the row estimate that is wrong.' },
    { id: 'bloat', label: 'events is bloated', correct: false, why: 'n_dead_tup is 0. The table is big because it really holds 50 million rows.' },
    { id: 'locks', label: 'The report is waiting on locks', correct: false, why: 'Nothing is blocked; the report was busy running a bad plan.' },
  ],
  fixes: [
    { id: 'analyze', label: 'ANALYZE events and re-enable autovacuum on it', sql: 'ANALYZE events;\nALTER TABLE events RESET (autovacuum_enabled);', verdict: 'best', points: 30, why: 'Fresh statistics give the right plan (a hash join) at once. Re-enabling autovacuum lets autoanalyze keep them fresh after the next load. Add ANALYZE as the last step of the load job.' },
    { id: 'analyzeOnly', label: 'ANALYZE events', sql: 'ANALYZE events;', verdict: 'ok', points: 15, why: 'Fixes the report today. With autovacuum still off on events, the next load breaks it again.' },
    { id: 'reindex', label: 'REINDEX TABLE events', sql: 'REINDEX TABLE events;', verdict: 'harmful', points: 0, why: 'Indexes were fine. REINDEX blocks writes and does not update table statistics.' },
    { id: 'nestloop', label: 'Set enable_nestloop = off for the whole server', sql: 'ALTER SYSTEM SET enable_nestloop = off;', verdict: 'harmful', points: 0, why: 'It hides the symptom for this report and makes many other queries slower. The estimates stay wrong.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'The statistics are two days old and miss 50 million changes.', sql: 'SELECT relname, n_live_tup, last_autoanalyze, n_mod_since_analyze FROM pg_stat_user_tables;', evidence: 'stale' },
    { caption: 'The plan expects 12 rows.', sql: 'EXPLAIN SELECT … FROM events e JOIN orders o … WHERE e.day = CURRENT_DATE …;', evidence: 'estimate' },
    { caption: 'Why autoanalyze did not run: autovacuum is off on events.', sql: 'SELECT relname, reloptions FROM pg_class WHERE reloptions IS NOT NULL;', evidence: 'avOff' },
    { caption: 'ANALYZE now, then re-enable autovacuum on the table.' },
  ],
  lesson: 'After a bulk load, run ANALYZE yourself. A wrong row estimate in EXPLAIN is the clue; n_mod_since_analyze tells you why.',
}
