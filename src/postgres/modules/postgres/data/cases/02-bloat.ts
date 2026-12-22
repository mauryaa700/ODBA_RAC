import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseBloat: CaseDef = {
  id: 'bloated-orders',
  title: 'The table that kept growing',
  difficulty: 1,
  ticket: { from: 'Monitoring, 09:15', text: 'Disk usage alert on db-primary. Order searches have also become about six times slower over the last two weeks. Nobody changed the application.' },
  summary: 'A busy table grows every day and queries on it get slower.',
  oracle: {
    oracle: 'Undo is reused automatically; segment growth comes from real data',
    postgres: 'Old row versions stay in the table until VACUUM',
    explanation: 'In Oracle an UPDATE leaves the old image in undo, which is recycled for you. In PostgreSQL it leaves a dead row in the table. If vacuum does not run, the table fills with dead rows, grows, and every scan reads them.',
  },
  console: {
    settings: { ...baseSettings },
    handlers: [
      {
        id: 'tables',
        match: { relations: ['pg_stat_user_tables'] },
        result: T(['relname', 'n_live_tup', 'n_dead_tup', 'last_autovacuum', 'last_autoanalyze', 'n_mod_since_analyze'], [
          ['orders', 2_400_000, 61_250_000, '2026-12-08 03:12', '2026-12-08 03:12', 61_300_000],
          ['customers', 310_000, 1_900, '2026-12-22 08:40', '2026-12-22 08:40', 1_200],
          ['events', 9_800_000, 0, '2026-12-22 07:55', '2026-12-22 07:56', 41_000],
        ]),
        evidence: 'dead',
      },
      { id: 'sizes', match: { relations: ['pg_stat_user_tables'], keywords: ['pg_total_relation_size'] }, result: T(['relname', 'total_size'], [['orders', '38 GB'], ['events', '3.1 GB'], ['customers', '96 MB']]), evidence: 'size' },
      { id: 'reloptions', match: { relations: ['pg_class'], keywords: ['reloptions'] }, result: T(['relname', 'reloptions'], [['orders', '{autovacuum_enabled=false}']]), evidence: 'disabled' },
      {
        id: 'explain',
        match: { relations: ['orders'], keywords: ['explain'] },
        result: {
          notice:
            "Seq Scan on orders  (cost=0.00..5612844.00 rows=41000 width=96) (actual time=0.03..8412.55 rows=40812 loops=1)\n  Filter: (status = 'open'::text)\n  Rows Removed by Filter: 2359188\n  Buffers: shared hit=81244 read=4810412\nPlanning Time: 0.120 ms\nExecution Time: 8419.902 ms",
        },
        evidence: 'buffers',
      },
      { id: 'log', match: { relations: ['pg_current_logfile'] }, result: { notice: 'LOG:  checkpoint starting: time\nLOG:  checkpoint complete: wrote 9120 buffers (6.9%); 0 WAL file(s) added, 0 removed, 4 recycled\n-- no "automatic vacuum of table appdb.public.orders" lines since 2026-12-08' } },
    ],
    library: [{ label: 'EXPLAIN the slow search', sql: "EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE status = 'open';" }],
  },
  evidence: [
    { id: 'dead', label: 'orders has 61 million dead rows for 2.4 million live ones; last autovacuum two weeks ago', points: 15 },
    { id: 'size', label: 'orders takes 38 GB', points: 5 },
    { id: 'disabled', label: 'autovacuum_enabled = false is set on orders', points: 15 },
    { id: 'buffers', label: 'The search reads 4.8 million pages for 40,000 rows', points: 5 },
  ],
  hints: ['Look at n_dead_tup and last_autovacuum per table.', 'Autovacuum is on for the server. Is it allowed on this table? Check the per-table settings.'],
  diagnosis: [
    { id: 'off', label: 'Autovacuum was switched off on orders, so dead rows piled up', correct: true, why: 'With autovacuum_enabled = false the table was never vacuumed after 8 December. 96% of it is dead rows, which every scan still reads.' },
    { id: 'index', label: 'An index is missing', correct: false, why: 'The plan is slow because it reads 4.8 million pages for a 2.4 million-row table. An index helps the search, but not the bloat.' },
    { id: 'horizon', label: 'A long transaction stops vacuum from removing rows', correct: false, why: 'No vacuum has run at all on orders since 8 December, and no old transaction is open.' },
    { id: 'buffers', label: 'shared_buffers is too small', correct: false, why: 'The cache would help if the table were its real size. It is 16 times bigger than it should be.' },
  ],
  fixes: [
    {
      id: 'reset',
      label: 'Turn autovacuum back on for orders and VACUUM now; REPACK (CONCURRENTLY) at a quiet time to give the space back',
      sql: 'ALTER TABLE orders RESET (autovacuum_enabled);\nVACUUM (VERBOSE) orders;\n-- later, off-peak:\nREPACK (CONCURRENTLY) orders;',
      verdict: 'best',
      points: 30,
      why: 'VACUUM frees the dead rows for reuse without blocking the application, and resetting the option stops it from happening again. Only a rewrite shrinks the file; REPACK (CONCURRENTLY), new in PG 19, keeps the table usable while it runs.',
    },
    { id: 'vacuum', label: 'VACUUM orders', sql: 'VACUUM orders;', verdict: 'ok', points: 15, why: 'It helps today, but autovacuum is still off for the table, so the bloat comes back.' },
    { id: 'full', label: 'VACUUM FULL orders, now', sql: 'VACUUM FULL orders;', verdict: 'harmful', points: 0, why: 'It rewrites 38 GB under an ACCESS EXCLUSIVE lock: no reads or writes on orders for the whole run, during business hours.' },
    { id: 'restart', label: 'Restart PostgreSQL to clear it', verdict: 'harmful', points: 0, why: 'A restart does nothing to dead rows. They stay in the table until VACUUM removes them.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Find the table with the most dead rows.', sql: 'SELECT relname, n_live_tup, n_dead_tup, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC;', evidence: 'dead' },
    { caption: 'Check its size.', sql: 'SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) FROM pg_stat_user_tables;', evidence: 'size' },
    { caption: 'Why has autovacuum skipped it? A per-table option turns it off.', sql: 'SELECT relname, reloptions FROM pg_class WHERE reloptions IS NOT NULL;', evidence: 'disabled' },
    { caption: 'Re-enable it, VACUUM now, and REPACK (CONCURRENTLY) off-peak.' },
  ],
  lesson: 'When a table grows with no new data, look at n_dead_tup, last_autovacuum and reloptions. Someone often turns autovacuum off for a bulk job and forgets to turn it back on.',
}
