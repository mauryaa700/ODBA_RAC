import type { Scenario } from '../../../../types'
import { CAM } from './camera'

/**
 * Walkthrough 3: SELECT. Parse → analyze → rewrite → plan → execute, then the
 * three ways a page can be found: shared_buffers hit, OS page cache hit, or disk read.
 * Branches: option `bufferHit` and, on a miss, option `osCacheHit`.
 */
export const selectScenario: Scenario = {
  id: 'pg-select',
  title: 'SELECT: parse, rewrite, plan, execute',
  summary:
    'Follow one query from the moment psql sends it until the row comes back. You will see the four stages of query processing, and how the page holding the row is found: in shared_buffers, in the OS page cache, or on disk.',
  sqlExample: 'SELECT order_id, customer_id, status, total\n  FROM orders\n WHERE order_id = 42;',
  result: {
    columns: ['order_id', 'customer_id', 'status', 'total'],
    rows: [['42', '1007', 'shipped', '129.90']],
  },
  oracle: {
    oracle: 'Soft/hard parse, library cache, buffer cache, consistent reads from undo',
    postgres: 'Per-session parse and plan, shared_buffers + OS cache, visibility from tuple headers',
    explanation:
      'The big ideas are the same: parse, optimise, execute, read blocks through a cache. But PostgreSQL has no shared library cache, so plans are not shared between sessions. And it never rebuilds an old block image from undo: each row version in the page carries its own xmin and xmax, and the reader checks them against its snapshot.',
    gotchas: ['There is no V$SQL. Install pg_stat_statements to see statistics per normalised query.'],
  },
  steps: [
    {
      id: 's-send',
      title: 'The client sends the query',
      caption: 'psql sends a Query message with the SQL text to its backend.',
      explanation:
        'psql sends the SQL text in one "Query" message (the simple query protocol) straight to its own backend. Drivers often use the extended protocol instead (Parse, Bind, Execute), which lets them send parameters separately from the SQL text.',
      notes: [
        'The session changes from idle to active in pg_stat_activity, and query shows the text.',
        'Because there is no explicit BEGIN, the statement runs in its own transaction.',
      ],
      dba: [{ title: 'Watch it run', sql: "SELECT pid, state, query_start, query FROM pg_stat_activity\n WHERE state = 'active' AND pid <> pg_backend_pid();", views: ['pg_stat_activity'] }],
      highlight: ['psql', 'backend'],
      packetPath: ['psql', 'backend'],
      packetLabel: 'Query message',
      packetColor: '#e9d8ff',
      cameraTarget: CAM.session,
    },
    {
      id: 's-parse',
      title: 'Parse: is it valid SQL?',
      caption: 'The parser turns the text into a raw parse tree. No catalog lookups yet.',
      explanation:
        'The parser checks the grammar and builds a raw parse tree. It only looks at the text: it does not yet know whether a table called orders exists. A typing mistake fails here.',
      notes: ['Example: SELEC order_id FROM orders → ERROR: syntax error at or near "SELEC".'],
      highlight: ['backend'],
      packetPath: ['backend'],
      packetLabel: 'raw parse tree',
      packetColor: '#bff3ff',
      cameraTarget: CAM.backendClose,
    },
    {
      id: 's-analyze',
      title: 'Analyze: turn names into objects (and lock the table)',
      caption: 'orders → relation OID 16385. An ACCESS SHARE lock is taken on it.',
      explanation:
        'Parse analysis looks up every name in the system catalogs: orders becomes relation 16385, and each column gets its type. The lookups go through the backend\'s private catalog caches. The backend also takes an ACCESS SHARE lock on orders, which only conflicts with ACCESS EXCLUSIVE (for example DROP TABLE or most ALTER TABLE commands).',
      notes: [
        'Unknown table: ERROR: relation "ordrs" does not exist.',
        'The lock is kept until the end of the transaction, so a long read can block an ALTER TABLE, and everything queued behind that ALTER.',
      ],
      whyItMatters:
        'Even a plain SELECT takes a table lock. That is why a migration with ALTER TABLE can hang behind a long report, and then block every new query behind it.',
      dba: [
        {
          title: 'Locks held by your own session',
          sql: 'SELECT locktype, relation::regclass, mode, granted\n  FROM pg_locks WHERE pid = pg_backend_pid();',
          views: ['pg_locks'],
        },
      ],
      oracle: {
        oracle: 'Semantic check using the data dictionary cache',
        postgres: 'Parse analysis using backend-private catalog caches',
        explanation: 'The same check, but the caches are per backend instead of in the SGA. Each new connection starts with cold caches.',
      },
      highlight: ['backend', 'lockTable'],
      packetPath: ['backend', 'lockTable'],
      packetLabel: 'AccessShareLock',
      packetColor: '#8cc2ff',
      cameraTarget: CAM.lockTable,
    },
    {
      id: 's-rewrite',
      title: 'Rewrite: views and security policies',
      caption: 'The rule system expands views and adds row-level security filters.',
      explanation:
        'The rewriter applies rules stored in pg_rewrite. If orders were a view, it would be replaced by the view\'s query here. Row-level security policies are added as extra filters. For a plain table nothing changes.',
      notes: ['Views are stored as rewrite rules, not as saved query text.'],
      highlight: ['backend'],
      packetPath: ['backend'],
      packetLabel: 'query tree',
      packetColor: '#bff3ff',
      cameraTarget: CAM.backendClose,
    },
    {
      id: 's-plan',
      title: 'Plan: choose the cheapest way',
      caption: 'The planner picks Index Scan using orders_pkey, based on statistics and costs.',
      explanation:
        'The planner estimates how many rows each step returns (from statistics in pg_statistic, readable through pg_stats) and how much each access path would cost (seq_page_cost, random_page_cost, cpu_* costs). For order_id = 42 on a primary key, an index scan on orders_pkey is far cheaper than reading the whole table.',
      notes: [
        'Plans are not shared between sessions. A prepared statement caches its plan for one session only (plan_cache_mode).',
        'PG 19: JIT compilation is off by default.',
        'PG 19: the pg_plan_advice extension can steer and stabilise plans.',
      ],
      whyItMatters:
        'Bad estimates (for example after a large data load without ANALYZE) lead to bad plans. EXPLAIN shows the estimate; EXPLAIN ANALYZE shows what really happened.',
      dba: [
        {
          title: 'The chosen plan',
          sql: 'EXPLAIN SELECT order_id, customer_id, status, total FROM orders WHERE order_id = 42;\n-- Index Scan using orders_pkey on orders  (cost=0.29..8.31 rows=1 width=27)\n--   Index Cond: (order_id = 42)',
          settings: ['random_page_cost', 'effective_cache_size'],
        },
        {
          title: 'Top queries by total time (pg_stat_statements)',
          sql: 'SELECT calls, round(total_exec_time) AS ms, left(query, 60)\n  FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 5;',
          views: ['pg_stat_statements'],
        },
      ],
      oracle: {
        oracle: 'Hard parse into the shared library cache',
        postgres: 'Planning in the backend, every time (unless prepared)',
        explanation:
          'There is no soft parse across sessions in PostgreSQL. Planning a simple query is cheap, and there is no shared pool to fill up or fragment (no ORA-04031).',
      },
      highlight: ['backend'],
      packetPath: ['backend'],
      packetLabel: 'plan: Index Scan',
      packetColor: '#fde68a',
      cameraTarget: CAM.backendClose,
    },
    {
      id: 's-lookup',
      title: 'Execute: find page 7 of orders in shared_buffers',
      caption: 'The index says the row is at ctid (7,3). Is page 7 already in shared_buffers?',
      explanation:
        'The executor runs the plan. The index orders_pkey says the row with order_id = 42 is at ctid (7,3), page 7, line pointer 3. To read page 7, the backend builds its buffer tag (file 16385, main fork, block 7) and looks it up in the shared buffer mapping table.',
      notes: [
        'The index pages were found in shared_buffers (they are small and used often). We follow the table page.',
        'Looking up a buffer takes a short lock on one partition of the mapping table, not a global lock.',
      ],
      highlight: ['backend', 'sharedBuffers'],
      packetPath: ['backend', 'sharedBuffers'],
      packetLabel: 'buffer tag (16385, main, 7)',
      packetColor: '#bff3ff',
      cameraTarget: CAM.buffers,
      targetBlock: true,
    },
    {
      id: 's-hit',
      title: 'Buffer hit: the page is already in memory',
      caption: 'shared hit: the page is pinned and read straight from shared_buffers.',
      explanation:
        'Page 7 is already in shared_buffers. The backend pins the buffer so it cannot be evicted while in use, bumps its usage count and reads it. No system call and no disk access are needed. This is the fastest case.',
      notes: ['EXPLAIN (ANALYZE, BUFFERS) reports it as "shared hit".', 'The usage count (up to 5) protects popular pages from the clock sweep.'],
      condition: 'bufferHit',
      branchLabel: 'Buffer hit',
      dba: [
        {
          title: 'Hits vs reads for this query',
          sql: 'EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE order_id = 42;\n--   Buffers: shared hit=4',
        },
      ],
      highlight: ['sharedBuffers', 'backend'],
      packetPath: ['sharedBuffers'],
      packetLabel: 'shared hit',
      packetShape: 'cube',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.bufferClose,
      effects: { buffers: { shared: 'hit' } },
    },
    {
      id: 's-victim',
      title: 'Buffer miss: get a free buffer (clock sweep)',
      caption: 'Not in shared_buffers. The clock sweep picks a buffer to reuse.',
      explanation:
        'Page 7 is not in shared_buffers. The backend needs an empty buffer, so the clock sweep moves round the pool, lowering usage counts, until it finds an unpinned buffer with usage count 0. The background writer has usually already written such buffers, so they are clean and can be reused at once.',
      notes: [
        'If the chosen buffer is dirty, the backend must first make sure its WAL is flushed and then write the page itself. That slows the query down, and pg_stat_io shows writes by "client backend".',
        'Large sequential scans and VACUUM use a small ring of buffers, so they do not push everything else out.',
      ],
      condition: '!bufferHit',
      branchLabel: 'Buffer miss',
      dba: [
        {
          title: 'Are backends writing their own buffers?',
          sql: "SELECT backend_type, writes, evictions\n  FROM pg_stat_io\n WHERE object = 'relation' AND context = 'normal'\n ORDER BY writes DESC;",
          views: ['pg_stat_io'],
        },
      ],
      highlight: ['sharedBuffers', 'bgwriter'],
      packetPath: ['bgwriter', 'sharedBuffers'],
      packetLabel: 'clean buffer',
      packetColor: '#ffc07a',
      cameraTarget: CAM.victim,
      targetBlock: true,
    },
    {
      id: 's-io',
      title: 'The read request goes to the operating system',
      caption: 'PG 18+: an I/O worker issues the read; the kernel serves it.',
      explanation:
        'The backend asks for 8 KB at offset 7 × 8192 = 57,344 in file base/16384/16385. With io_method = worker (the default since PG 18) the read is handed to an I/O worker process; with io_method = sync the backend calls the read itself. Either way the request goes to the operating system, which has its own page cache.',
      notes: [
        'With io_method = io_uring (Linux) the backend submits the read directly to the kernel, without a worker.',
        'While waiting, pg_stat_activity shows an IO wait event: DataFileRead for a synchronous read.',
      ],
      since: { since: 18, note: 'Asynchronous I/O and I/O workers are new in PG 18.' },
      condition: '!bufferHit',
      branchLabel: 'Buffer miss',
      dba: [
        { title: 'I/O method in use', sql: 'SHOW io_method;', settings: ['io_method'] },
        { title: 'Reads in flight', sql: 'SELECT * FROM pg_aios;', since: { since: 18 }, views: ['pg_aios'] },
      ],
      verify: 'Whether single-block index-scan heap reads go through an I/O worker in PG 18/19, and the matching wait event name',
      highlight: ['sharedBuffers', 'ioWorkers', 'osCache'],
      packetPath: ['sharedBuffers', 'ioWorkers', 'osCache'],
      packetLabel: 'pread 8 KB @ 57344',
      packetColor: '#ffc07a',
      cameraTarget: CAM.ioPath,
    },
    {
      id: 's-oshit',
      title: 'OS cache hit: copied from kernel memory',
      caption: 'The kernel already has the page: a memory copy, no disk I/O.',
      explanation:
        'The operating system already has this part of the file in its page cache, so it copies 8 KB into the PostgreSQL buffer in a few microseconds. No disk was touched. PostgreSQL still counts this as a "read", because it cannot tell the difference without timing it.',
      notes: [
        'The page is now in memory twice: once in the OS cache and once in shared_buffers. This is called double buffering.',
        'With track_io_timing = on, read times of a few microseconds reveal OS cache hits.',
      ],
      whyItMatters:
        'A low shared_buffers hit ratio does not always mean disk I/O. Many of those "reads" may be OS cache hits. Check I/O timings before buying faster disks.',
      condition: '!bufferHit&osCacheHit',
      branchLabel: 'OS cache hit',
      dba: [
        {
          title: 'Read timing shows where reads came from',
          sql: 'SET track_io_timing = on;\nEXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE order_id = 42;\n--   Buffers: shared hit=3 read=1\n--   I/O Timings: shared read=0.009',
          settings: ['track_io_timing'],
        },
      ],
      oracle: {
        oracle: 'Usually not possible (direct I/O bypasses the OS cache)',
        postgres: 'Normal and frequent',
        explanation: 'This middle layer is the reason "physical reads" mean something different in PostgreSQL statistics.',
      },
      highlight: ['osCache', 'sharedBuffers'],
      packetPath: ['osCache', 'sharedBuffers'],
      packetLabel: 'page 7 (from OS cache)',
      packetShape: 'cube',
      packetColor: '#5eead4',
      cameraTarget: CAM.osCache,
      effects: { buffers: { oscache: 'hit', shared: 'loaded' } },
    },
    {
      id: 's-disk',
      title: 'Disk read: from base/16384/16385 into both caches',
      caption: 'Physical read: disk → OS page cache → shared_buffers (double buffering).',
      explanation:
        'The kernel does not have the page, so it reads it from the disk into its page cache, usually reading ahead some neighbouring pages as well. Then it copies the 8 KB into the PostgreSQL buffer. With data checksums on (the initdb default since PG 18), the checksum is verified as the page arrives.',
      notes: [
        'The page now sits in the OS page cache and in shared_buffers: the same data, twice.',
        'A checksum failure gives: WARNING: page verification failed, calculated checksum ... but expected ...',
        'This is the slow case: from about 0.1 ms on SSD to several milliseconds on spinning disks.',
      ],
      whyItMatters:
        'Disk reads are what make queries slow. EXPLAIN (ANALYZE, BUFFERS) with track_io_timing shows how much time a query spends waiting for them.',
      condition: '!bufferHit&!osCacheHit',
      branchLabel: 'Disk read',
      dba: [
        {
          title: 'Checksum failures per database',
          sql: 'SELECT datname, checksum_failures, checksum_last_failure FROM pg_stat_database;',
          views: ['pg_stat_database'],
        },
      ],
      highlight: ['osCache', 'relHeap', 'sharedBuffers'],
      packetPath: ['osCache', 'relHeap', 'osCache', 'sharedBuffers'],
      packetLabel: 'page 7 (8 KB)',
      packetShape: 'cube',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.diskRead,
      effects: { buffers: { oscache: 'loaded', shared: 'loaded' } },
    },
    {
      id: 's-visibility',
      title: 'Check that tuple (7,3) is visible to this snapshot',
      caption: 'Page 7 opens: tuple 3 has xmin 744 (committed) and xmax 0. Visible.',
      explanation:
        'Inside page 7, line pointer 3 leads to the tuple. Its header says xmin = 744 (the transaction that inserted it) and xmax = 0 (nobody deleted or updated it). The query\'s snapshot says transaction 744 had committed before it started, so this version is visible. Line pointers 4 and 5 show another row that was updated: the old version has an xmax, the new one is a HOT tuple.',
      notes: [
        'If the hint bit HEAP_XMIN_COMMITTED is not set yet, the backend checks pg_xact for transaction 744 and then sets the hint bit, so later readers skip that check.',
        'Setting hint bits can dirty a page during a SELECT. With checksums on, the first such change after a checkpoint also writes a full-page image to WAL.',
        'Click a tuple in the page panel to see every header field.',
      ],
      whyItMatters:
        'This is MVCC: readers never block writers, because every version carries its own visibility information. It is also why old versions pile up until VACUUM removes them.',
      dba: [
        {
          title: 'The real header of each tuple on page 7',
          sql: "SELECT lp, t_xmin, t_xmax, t_ctid,\n       (heap_tuple_infomask_flags(t_infomask, t_infomask2)).raw_flags\n  FROM heap_page_items(get_raw_page('orders', 7));",
          views: ['pageinspect'],
        },
        { title: 'Your snapshot', sql: 'SELECT pg_current_snapshot();   -- e.g. 760:760: (xmin:xmax:in-progress list)' },
      ],
      oracle: {
        oracle: 'Consistent read: rebuild the block from undo (CR block)',
        postgres: 'Pick the visible version already stored in the page',
        explanation:
          'Oracle creates a read-consistent copy of the block by applying undo. PostgreSQL never does that: the old versions are already in the heap, and the reader just picks the one its snapshot can see.',
        gotchas: ['No ORA-01555 "snapshot too old" in normal operation. The price is table bloat when VACUUM cannot keep up.'],
      },
      highlight: ['sharedBuffers', 'backend', 'xactBuffers'],
      packetPath: ['sharedBuffers'],
      packetLabel: 'xmin 744 ✓  xmax 0',
      packetShape: 'cube',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.page,
      targetBlock: true,
      effects: { zoom: { fileId: 'relHeap', lp: 3 } },
    },
    {
      id: 's-return',
      title: 'The row goes back to the client',
      caption: 'RowDescription, DataRow, CommandComplete "SELECT 1", ReadyForQuery.',
      explanation:
        'The backend sends a RowDescription (column names and types), one DataRow, then CommandComplete with the tag "SELECT 1" and ReadyForQuery. The transaction ends, so the buffer is unpinned and the ACCESS SHARE lock is released. The session is idle again.',
      notes: ['Statistics are updated: idx_scan on orders_pkey, idx_tup_fetch on orders, and the buffer hit or read counters.'],
      dba: [
        {
          title: 'How this table is being accessed',
          sql: "SELECT seq_scan, idx_scan, idx_tup_fetch FROM pg_stat_user_tables WHERE relname = 'orders';\nSELECT heap_blks_hit, heap_blks_read FROM pg_statio_user_tables WHERE relname = 'orders';",
          views: ['pg_stat_user_tables', 'pg_statio_user_tables'],
        },
      ],
      highlight: ['backend', 'psql'],
      packetPath: ['backend', 'psql'],
      packetLabel: '1 row',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.result,
      showResult: true,
      effects: { zoom: null },
    },
  ],
}
