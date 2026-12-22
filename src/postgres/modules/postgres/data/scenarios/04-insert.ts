import type { Scenario } from '../../../../types'
import { CAM } from './camera'

/**
 * Walkthrough 4: INSERT inside an open transaction. The COMMIT walkthrough continues the story.
 * Branch: option `firstChange` (full-page image in WAL or not).
 */
export const insertScenario: Scenario = {
  id: 'pg-insert',
  title: 'INSERT: a new tuple and its WAL record',
  summary:
    'Insert one row inside a transaction and follow it into page 7: the transaction gets its XID, the free space map picks a page, the tuple is written with xmin = 760, a WAL record is created, and the primary key index gets a new entry. Nothing reaches the data file yet.',
  sqlExample: "BEGIN;\nINSERT INTO orders (order_id, customer_id, status, total)\nVALUES (44, 1044, 'new', 310.00);",
  result: { columns: ['command tag'], rows: [['INSERT 0 1']] },
  initialState: {
    buffers: { shared: 'present' },
    counters: { xid: 'none yet', lsn: '0/1A2C0E20' },
  },
  oracle: {
    oracle: 'INSERT: row into a block, undo record, redo record',
    postgres: 'INSERT: tuple into a page, WAL record, no undo',
    explanation:
      'Very similar, minus the undo. Oracle writes undo so the insert can be rolled back. PostgreSQL does not need any: if transaction 760 never commits, the tuple is simply invisible to everyone and VACUUM removes it later.',
    gotchas: ['A rolled-back bulk INSERT still leaves all its tuples in the table as dead rows until VACUUM runs.'],
  },
  steps: [
    {
      id: 'i-send',
      title: 'The INSERT reaches the backend',
      caption: 'BEGIN already ran; now the INSERT is parsed, planned and executed.',
      explanation:
        'BEGIN only opened a transaction block: no XID yet, nothing written. The INSERT goes through parse, analyze, rewrite and plan like any query (see the SELECT walkthrough). The plan is a simple ModifyTable node with a single row to insert.',
      notes: ['Until the first write, the transaction only has a virtual transaction ID (like 4/37), which costs nothing.'],
      highlight: ['psql', 'backend'],
      packetPath: ['psql', 'backend'],
      packetLabel: 'INSERT ...',
      packetColor: '#e9d8ff',
      cameraTarget: CAM.session,
    },
    {
      id: 'i-lock',
      title: 'ROW EXCLUSIVE lock on orders',
      caption: 'Writers take ROW EXCLUSIVE: it does not block readers or other writers.',
      explanation:
        'Every INSERT, UPDATE and DELETE takes a ROW EXCLUSIVE lock on the table. Despite the name it is a table lock, and a weak one: it only conflicts with SHARE and stronger modes, for example CREATE INDEX without CONCURRENTLY, or ALTER TABLE.',
      notes: ['Readers and writers never block each other on the table lock. Two writers only meet when they touch the same row.'],
      dba: [{ title: 'Your locks', sql: 'SELECT locktype, relation::regclass, mode, granted\n  FROM pg_locks WHERE pid = pg_backend_pid();', views: ['pg_locks'] }],
      highlight: ['backend', 'lockTable'],
      packetPath: ['backend', 'lockTable'],
      packetLabel: 'RowExclusiveLock',
      packetColor: '#8cc2ff',
      cameraTarget: CAM.lockTable,
    },
    {
      id: 'i-xid',
      title: 'The first write assigns an XID: 760',
      caption: 'Transaction 760 is now "in progress" in pg_xact.',
      explanation:
        'Because the transaction is about to write, it gets a real 32-bit transaction ID, 760, from the shared counter. Its status in pg_xact (two bits per transaction) is "in progress". Every tuple this transaction writes will carry 760 in its header.',
      notes: [
        'XIDs are a limited resource: about 2 billion can be "in the past" at once. That is why old tuples must be frozen (the XID Wraparound lab covers this).',
        'The transaction also takes an EXCLUSIVE lock on its own XID. Anyone who must wait for this transaction waits on that lock.',
      ],
      dba: [{ title: 'Your XID (assigns one if needed)', sql: 'SELECT pg_current_xact_id();          -- 760\nSELECT pg_current_xact_id_if_assigned(); -- NULL before the first write' }],
      highlight: ['backend', 'xactBuffers'],
      packetPath: ['backend', 'xactBuffers'],
      packetLabel: 'XID 760: in progress',
      packetColor: '#fde68a',
      cameraTarget: CAM.xact,
      effects: { counters: { xid: '760 · in progress' } },
    },
    {
      id: 'i-fsm',
      title: 'Find a page with room: the free space map',
      caption: 'The FSM says page 7 has about 7.8 KB free.',
      explanation:
        'The new tuple needs about 64 bytes. The backend first tries the page it last inserted into; if that is full, it asks the free space map (the _fsm fork), which stores roughly how much space each page has. The FSM points to page 7. If no page had room, the table would be extended by a new empty page at the end.',
      notes: ['The FSM is only a hint, kept up to date by VACUUM. The backend checks the real free space on the page before using it.', 'fillfactor (default 100 for tables) keeps part of each page free for future updates.'],
      dba: [{ title: 'Free space per page (pg_freespacemap)', sql: "CREATE EXTENSION IF NOT EXISTS pg_freespacemap;\nSELECT * FROM pg_freespace('orders') WHERE blkno = 7;", views: ['pg_freespacemap'] }],
      highlight: ['backend', 'relFsm'],
      packetPath: ['backend', 'relFsm', 'backend'],
      packetLabel: 'page with ≥ 64 B free?',
      packetColor: '#bff3ff',
      cameraTarget: CAM.fsmVm,
    },
    {
      id: 'i-tuple',
      title: 'Write the tuple into page 7: xmin = 760',
      caption: 'New line pointer 6 and a tuple with xmin 760. The buffer is now dirty.',
      explanation:
        'Page 7 is in shared_buffers. The backend pins it, takes the exclusive content lock, adds line pointer 6 at the front and writes the tuple at the end of the free space. The tuple header says xmin = 760 and xmax = 0. The buffer is marked dirty: the copy in memory is now newer than the file on disk.',
      notes: [
        'pd_lower grows by 4 bytes (one line pointer) and pd_upper drops by 64 bytes (the tuple, aligned).',
        'If the page had been marked all-visible, the INSERT would clear PD_ALL_VISIBLE and the bit in the visibility map.',
        'Values over about 2 KB are compressed and/or moved to the TOAST table first. PG 19 uses lz4 by default for that compression.',
      ],
      whyItMatters: 'The data file is not touched. Writes go to memory and to WAL; the checkpointer and background writer write the page later.',
      highlight: ['backend', 'sharedBuffers'],
      packetPath: ['backend', 'sharedBuffers'],
      packetLabel: 'tuple (44, 1044, new, 310.00)',
      packetShape: 'cube',
      packetColor: '#fde68a',
      cameraTarget: CAM.page,
      targetBlock: true,
      effects: { buffers: { shared: 'dirty' }, zoom: { fileId: 'relHeap', pageId: 'p7-insert', lp: 6 } },
    },
    {
      id: 'i-wal',
      title: 'A WAL record describes the change',
      caption: 'Heap INSERT record → WAL buffers. The page LSN is set to the record\'s position.',
      explanation:
        'Before the page lock is released, the backend writes a WAL record describing the change into the WAL buffers: "insert this tuple into page 7 of file 16385 at line pointer 6". The page header\'s pd_lsn is set to the record\'s position. That LSN is the write-ahead rule in action: the page may not be written to disk until the WAL up to its pd_lsn is safely on disk.',
      notes: ['A plain insert record is small: a header plus the tuple data, here a little over 100 bytes.'],
      condition: '!firstChange',
      branchLabel: 'Small record',
      dba: [
        { title: 'The record, decoded', sql: "-- shell: pg_waldump -p $PGDATA/pg_wal -s 0/1A2C0E20 -n 2\n-- example output:\nrmgr: Heap  len (rec/tot): 87/ 87, tx: 760, lsn: 0/1A2C0E58, desc: INSERT off: 6, flags: 0x00, blkref #0: rel 1663/16384/16385 blk 7" },
        { title: 'Current WAL position', sql: 'SELECT pg_current_wal_insert_lsn();' },
      ],
      verify: 'Exact pg_waldump output format for a heap INSERT record in PG 19',
      highlight: ['backend', 'walBuffers'],
      packetPath: ['backend', 'walBuffers'],
      packetLabel: 'INSERT off 6 (87 B)',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walBuf,
      effects: { zoom: null, counters: { lsn: '0/1A2C0EB0' } },
    },
    {
      id: 'i-wal-fpi',
      title: 'First change since the checkpoint: a full-page image',
      caption: 'The whole 8 KB page goes into WAL with the record (full_page_writes).',
      explanation:
        'This is the first change to page 7 since the last checkpoint began, so the WAL record carries a full-page image: a copy of the whole page. If the server crashed while the page was half written on disk (a "torn page"), recovery could not apply a small change record to it. With the full image, recovery simply restores the page and continues.',
      notes: [
        'Right after each checkpoint the WAL volume jumps, because many pages get their first change. Longer checkpoint intervals mean fewer full-page images.',
        'wal_compression (pglz, lz4 or zstd) compresses these images.',
      ],
      whyItMatters: 'Full-page images are often most of the WAL. They are the reason checkpoint frequency affects WAL size, replication traffic and archive storage.',
      condition: 'firstChange',
      branchLabel: 'Full-page image',
      dba: [
        { title: 'How much WAL is full-page images', sql: 'SELECT wal_records, wal_fpi, pg_size_pretty(wal_bytes) FROM pg_stat_wal;', views: ['pg_stat_wal'] },
        { title: 'Settings', sql: 'SHOW full_page_writes;\nSHOW wal_compression;', settings: ['full_page_writes', 'wal_compression'] },
      ],
      highlight: ['backend', 'walBuffers'],
      packetPath: ['backend', 'walBuffers'],
      packetLabel: 'INSERT + 8 KB page image',
      packetShape: 'cube',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walBuf,
      effects: { zoom: null, counters: { lsn: '0/1A2C2E70' } },
    },
    {
      id: 'i-index',
      title: 'Insert into the primary key index',
      caption: 'orders_pkey gets the entry 44 → (7,6), after a uniqueness check.',
      explanation:
        'Every index on the table needs an entry for the new tuple. For orders_pkey the backend descends the B-tree to the leaf page for key 44, checks that no visible row already has order_id 44, and inserts 44 → (7,6). That index page is also changed in shared_buffers and gets its own WAL record.',
      notes: [
        'The index page lives in shared_buffers like any page; the file is drawn only to show which index it is.',
        'A duplicate gives: ERROR: duplicate key value violates unique constraint "orders_pkey".',
        'More indexes mean more work on every INSERT: each one adds a page change and a WAL record.',
      ],
      highlight: ['backend', 'relIndex', 'walBuffers'],
      packetPath: ['backend', 'relIndex'],
      packetLabel: '44 → (7,6)',
      packetColor: '#bff3ff',
      cameraTarget: CAM.index,
      effects: { zoom: null },
    },
    {
      id: 'i-done',
      title: '"INSERT 0 1": done, but not committed',
      caption: 'Only transaction 760 can see row 44. Nothing is durable until COMMIT.',
      explanation:
        'The backend replies "INSERT 0 1". The row exists in page 7 in memory and in the WAL buffers, but transaction 760 is still in progress: other sessions skip the tuple because their snapshots treat 760 as running. If the session ROLLs BACK now, nothing needs to be undone. Continue with the COMMIT walkthrough to make it permanent.',
      notes: ['The 0 in "INSERT 0 1" is a leftover (the OID of the row, always 0 now); 1 is the row count.'],
      dba: [{ title: 'Who sees row 44?', sql: "-- session 760:   SELECT * FROM orders WHERE order_id = 44;  → 1 row\n-- other session: SELECT * FROM orders WHERE order_id = 44;  → 0 rows" }],
      highlight: ['backend', 'psql'],
      packetPath: ['backend', 'psql'],
      packetLabel: 'INSERT 0 1',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.result,
      showResult: true,
      effects: { zoom: null },
    },
  ],
}
