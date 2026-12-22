import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseMissingIndex: CaseDef = {
  id: 'slow-customer-page',
  title: 'The slow customer page',
  difficulty: 1,
  ticket: { from: 'Support, 11:20', text: '"My orders" takes about 4 seconds to load for every customer. It used to be instant. The orders table passed 20 million rows last week.' },
  summary: 'One query is slow for everyone, and gets slower as the table grows.',
  oracle: {
    oracle: 'AWR / SQL Monitor, full table scan, CREATE INDEX ONLINE',
    postgres: 'pg_stat_statements, EXPLAIN (ANALYZE, BUFFERS), CREATE INDEX CONCURRENTLY',
    explanation: 'pg_stat_statements plays the role of the AWR top SQL list. EXPLAIN (ANALYZE, BUFFERS) runs the query and shows the real plan with row counts and pages read. CREATE INDEX CONCURRENTLY is the online index build.',
  },
  console: {
    settings: { ...baseSettings },
    handlers: [
      {
        id: 'statements',
        match: { relations: ['pg_stat_statements'] },
        result: T(['query', 'calls', 'mean_ms', 'rows'], [
          ['SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at DESC LIMIT $2', 1_204_311, 3_912, 24_086_220],
          ['SELECT * FROM products WHERE id = $1', 9_310_008, 0, 9_310_008],
          ['UPDATE orders SET status = $1 WHERE id = $2', 1_920_118, 1, 1_920_118],
        ]),
        evidence: 'top',
      },
      {
        id: 'explain',
        match: { relations: ['orders', 'customer_id'], keywords: ['explain'] },
        result: {
          notice:
            'Limit  (actual time=3901.2..3901.3 rows=20 loops=1)\n  Buffers: shared hit=40211 read=2061830\n  ->  Sort  (actual time=3901.2..3901.2 rows=20 loops=1)\n        Sort Key: created_at DESC\n        Sort Method: top-N heapsort  Memory: 31kB\n        ->  Seq Scan on orders  (actual time=0.02..3899.8 rows=38 loops=1)\n              Filter: (customer_id = 4711)\n              Rows Removed by Filter: 20411962\nExecution Time: 3901.4 ms',
        },
        evidence: 'seq',
      },
      { id: 'indexes', match: { relations: ['pg_stat_user_indexes'] }, result: T(['relname', 'indexrelname', 'idx_scan'], [['orders', 'orders_pkey', 1_920_118], ['customers', 'customers_pkey', 2_400_100], ['customers', 'customers_email_key', 310_221]]), evidence: 'noIndex' },
    ],
    library: [
      { label: 'EXPLAIN the slow query', sql: 'EXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM orders WHERE customer_id = 4711 ORDER BY created_at DESC LIMIT 20;' },
      { label: 'Indexes and how often they are used', sql: 'SELECT relname, indexrelname, idx_scan FROM pg_stat_user_indexes ORDER BY relname;' },
    ],
  },
  evidence: [
    { id: 'top', label: 'The orders-by-customer query averages 3.9 s and is called 1.2 million times', points: 10 },
    { id: 'seq', label: 'Its plan is a Seq Scan that throws away 20.4 million rows to find 38', points: 20 },
    { id: 'noIndex', label: 'orders has only its primary key index', points: 10 },
  ],
  hints: ['Which query costs the most in total? pg_stat_statements knows.', 'EXPLAIN (ANALYZE, BUFFERS) the query from the library and read the scan node.'],
  diagnosis: [
    { id: 'index', label: 'There is no index on orders (customer_id), so every call scans the whole table', correct: true, why: 'The plan reads 2 million pages and discards 20.4 million rows. The cost grows with the table, which matches "it used to be instant".' },
    { id: 'stats', label: 'Statistics are stale', correct: false, why: 'Even perfect statistics cannot use an index that does not exist.' },
    { id: 'bloat', label: 'The table is bloated', correct: false, why: 'The rows removed by the filter are live rows: the table really has 20 million of them.' },
    { id: 'workmem', label: 'work_mem is too small for the sort', correct: false, why: 'The sort is a top-N heapsort using 31 kB. Almost all the time is in the Seq Scan.' },
  ],
  fixes: [
    {
      id: 'concurrently',
      label: 'CREATE INDEX CONCURRENTLY on (customer_id, created_at DESC)',
      sql: 'CREATE INDEX CONCURRENTLY orders_customer_created_idx\n    ON orders (customer_id, created_at DESC);',
      verdict: 'best',
      points: 30,
      why: 'It builds the index while writes continue (SHARE UPDATE EXCLUSIVE). With created_at in the index the plan can read the 20 newest rows in order and stop: no sort.',
    },
    { id: 'plain', label: 'CREATE INDEX on (customer_id)', sql: 'CREATE INDEX ON orders (customer_id);', verdict: 'ok', points: 15, why: 'It fixes the scan, but a plain CREATE INDEX holds a SHARE lock: every INSERT, UPDATE and DELETE on orders waits until it finishes.' },
    { id: 'seqscan', label: 'Set enable_seqscan = off for the whole server', sql: 'ALTER SYSTEM SET enable_seqscan = off;', verdict: 'harmful', points: 0, why: 'There is no index to switch to, and every other query in the system loses good sequential plans.' },
    { id: 'workmem', label: 'Raise work_mem to 2GB', sql: "ALTER SYSTEM SET work_mem = '2GB';", verdict: 'harmful', points: 0, why: 'The sort was never the problem, and work_mem is per sort per session: 200 sessions could ask for 400 GB.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Find the most expensive query.', sql: 'SELECT query, calls, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC;', evidence: 'top' },
    { caption: 'Look at its real plan.', sql: 'EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 4711 ORDER BY created_at DESC LIMIT 20;', evidence: 'seq' },
    { caption: 'Confirm which indexes exist.', sql: 'SELECT indexrelname FROM pg_stat_user_indexes WHERE relname = \'orders\';', evidence: 'noIndex' },
    { caption: 'Build the index online with CREATE INDEX CONCURRENTLY.' },
  ],
  lesson: 'pg_stat_statements finds the query; EXPLAIN (ANALYZE, BUFFERS) shows why. On a live table, build indexes CONCURRENTLY.',
}
