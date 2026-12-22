/** "Check yourself" quizzes at the end of each lab: five questions each, answers checked against the PG 19 docs. */
export interface LabQuestion {
  q: string
  options: string[]
  answer: number
  why: string
}

export const labQuizText = {
  title: 'Check yourself',
  note: (pass: number, n: number) => `Answer ${pass} of ${n} correctly to mark this lab as done on the learning path.`,
  question: (i: number, n: number) => `Question ${i} of ${n}`,
  next: 'Next question',
  finish: 'See my score',
  right: 'Right.',
  wrong: 'Not quite.',
  result: (s: number, n: number) => `${s} of ${n} correct`,
  passed: 'Lab done. It is ticked on the learning path.',
  failed: 'Have another look at the lab and try again.',
  again: 'Try again',
  best: (s: number, n: number) => `Best so far: ${s} of ${n}`,
}

export const LAB_QUIZ_PASS = 4

export const labQuizzes: Record<string, LabQuestion[]> = {
  mvcc: [
    { q: 'Session A updates a row and has not committed. What does session B see when it reads the row in READ COMMITTED?', options: ['A\'s new value', 'The last committed value', 'B waits until A commits', 'An error'], answer: 1, why: 'Readers never wait for writers. B\'s snapshot treats A as still running, so the new version is invisible and B sees the old one.' },
    { q: 'Where does PostgreSQL keep the old version of an updated row?', options: ['In the undo tablespace', 'In the WAL only', 'In the table, as a dead tuple', 'In shared_buffers only'], answer: 2, why: 'An UPDATE writes a new tuple and sets xmax on the old one. The old tuple stays in the table until VACUUM or pruning removes it.' },
    { q: 'Two REPEATABLE READ transactions update the same row; the first commits. What happens to the second?', options: ['It overwrites the first change', 'It waits forever', 'ERROR: could not serialize access due to concurrent update', 'It silently skips the row'], answer: 2, why: 'In REPEATABLE READ the second transaction may not change a row version it cannot see, so it fails and must retry.' },
    { q: 'What do a tuple\'s xmin and xmax hold?', options: ['The oldest and newest snapshot', 'The XID that created it and the XID that deleted, updated or locked it', 'Its first and last page', 'The minimum and maximum column values'], answer: 1, why: 'Visibility is decided by comparing xmin and xmax with the reader\'s snapshot and their status in pg_xact.' },
    { q: 'How long does ROLLBACK of a big transaction take in PostgreSQL?', options: ['As long as the transaction ran', 'Almost no time: the XID is marked aborted', 'It depends on undo_retention', 'It needs a checkpoint first'], answer: 1, why: 'There is nothing to undo. pg_xact records the XID as aborted and its tuples become invisible; VACUUM cleans them up later.' },
  ],
  bloat: [
    { q: 'When does autovacuum vacuum a table (PG 18+)?', options: ['Every hour', 'When n_dead_tup > min(threshold + scale_factor × reltuples, max_threshold)', 'When the table is 50% bloated', 'Only at night'], answer: 1, why: 'autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor × reltuples, capped since PG 18 by autovacuum_vacuum_max_threshold.' },
    { q: 'What does a plain VACUUM usually do to the file size?', options: ['Shrinks it to the live data', 'Nothing: the freed space is reused inside the file', 'Doubles it', 'Deletes the file'], answer: 1, why: 'VACUUM makes space reusable. Only empty pages at the very end can be given back; to shrink, you need a rewrite.' },
    { q: 'Which PG 19 command shrinks a table while it stays readable and writable for most of the run?', options: ['VACUUM FULL', 'REPACK', 'REPACK (CONCURRENTLY)', 'CLUSTER'], answer: 2, why: 'REPACK (CONCURRENTLY) works under SHARE UPDATE EXCLUSIVE and takes ACCESS EXCLUSIVE only briefly at the end. VACUUM FULL and plain REPACK lock the table throughout.' },
    { q: 'The vacuum log says "are dead but not yet removable". What is the likely cause?', options: ['Autovacuum is off', 'An old snapshot (open transaction, slot or prepared transaction) still needs the rows', 'The disk is full', 'max_wal_size is too small'], answer: 1, why: 'Rows that died after the oldest running snapshot began must be kept. Look for old backend_xmin in pg_stat_activity.' },
    { q: 'Which setting is the usual fix for a big, busy table that bloats between vacuums?', options: ['A lower autovacuum_vacuum_scale_factor on that table', 'A bigger shared_buffers', 'fsync = off', 'A higher max_connections'], answer: 0, why: 'A lower scale factor (set per table with ALTER TABLE … SET) means smaller, more frequent vacuums.' },
  ],
  wraparound: [
    { q: 'Why does PostgreSQL need to freeze rows?', options: ['To compress them', 'Because 32-bit XIDs wrap around, so old XIDs would look like future ones', 'To move them to the OS cache', 'To make backups faster'], answer: 1, why: 'Frozen rows are visible to everyone regardless of XID, so wraparound cannot make them disappear.' },
    { q: 'What happens when a table passes autovacuum_freeze_max_age (default 200 million)?', options: ['Nothing unless autovacuum is on', 'An anti-wraparound autovacuum starts, even if autovacuum is off', 'The server shuts down', 'The table becomes read-only'], answer: 1, why: 'Anti-wraparound vacuums are launched regardless of the autovacuum setting.' },
    { q: 'At how many XIDs left does the server refuse to assign new XIDs?', options: ['100 million', '40 million', '3 million', '0'], answer: 2, why: 'Warnings start at 100 million left; below 3 million left, commands that need a new XID fail. Reads still work.' },
    { q: 'Which three things stop VACUUM from freezing (the PG 19 docs check them in this order)?', options: ['Indexes, triggers, constraints', 'Old prepared transactions, long-running transactions, old replication slots', 'shared_buffers, work_mem, max_wal_size', 'TOAST, FSM, VM'], answer: 1, why: 'Each one keeps an old XID that VACUUM must respect. Remove it first, then VACUUM.' },
    { q: 'The database has stopped assigning XIDs. What do the PG 19 docs recommend?', options: ['Stop the server and VACUUM in single-user mode', 'Remove the cause, then run a normal database-wide VACUUM as superuser', 'VACUUM FULL every table', 'Restore from backup'], answer: 1, why: 'The docs say single-user mode is neither necessary nor desirable. Do not use VACUUM FULL or VACUUM FREEZE here.' },
  ],
  locks: [
    { q: 'Where is a row lock stored?', options: ['In the shared lock table', 'In the row\'s t_xmax and infomask bits', 'In the WAL', 'In pg_class'], answer: 1, why: 'That is why locking many rows costs no shared memory. Shared lockers use a multixact.' },
    { q: 'Session B waits to update a row that A updated. What does pg_locks show for B?', options: ['A not-granted RowExclusiveLock on the table', 'A not-granted ShareLock on A\'s transactionid', 'An AccessExclusiveLock', 'Nothing'], answer: 1, why: 'B waits for A\'s transaction to end. It also holds the tuple lock, which keeps it first in line.' },
    { q: 'Which table lock does a plain SELECT wait for?', options: ['ROW EXCLUSIVE', 'SHARE', 'ACCESS EXCLUSIVE only', 'Any lock'], answer: 2, why: 'ACCESS SHARE conflicts only with ACCESS EXCLUSIVE (ALTER TABLE, DROP, TRUNCATE, VACUUM FULL, REPACK …).' },
    { q: 'An ALTER TABLE is waiting behind a long query. Why do new SELECTs on the table also wait?', options: ['ALTER TABLE takes a global lock', 'Requests queue in order: they conflict with the waiting ACCESS EXCLUSIVE request ahead of them', 'SELECT needs ACCESS EXCLUSIVE', 'max_connections is reached'], answer: 1, why: 'Use SET lock_timeout before DDL so it gives up instead of blocking everyone.' },
    { q: 'What happens to the victim of a deadlock in PostgreSQL?', options: ['Only its last statement is rolled back', 'Its whole transaction is aborted (SQLSTATE 40P01)', 'Both transactions are aborted', 'The server restarts'], answer: 1, why: 'Unlike Oracle\'s ORA-00060, the whole transaction fails. The application should retry it.' },
  ],
  wal: [
    { q: 'What is an LSN?', options: ['A transaction counter', 'A byte position in the WAL stream', 'A page number', 'A checkpoint ID'], answer: 1, why: 'Subtract two LSNs (pg_wal_lsn_diff) to get bytes of WAL. PG 19 prints them zero-padded, e.g. 2/1A002B40.' },
    { q: 'Why does WAL volume jump right after a checkpoint?', options: ['The WAL is compressed less', 'The first change to each page writes a full-page image', 'Autovacuum starts', 'Statistics are reset'], answer: 1, why: 'Full-page images let recovery repair torn pages. They are written once per page per checkpoint cycle.' },
    { q: 'Many checkpoints are "requested" rather than "timed". What do you change?', options: ['Lower checkpoint_timeout', 'Raise max_wal_size', 'Turn off full_page_writes', 'Raise shared_buffers'], answer: 1, why: 'A checkpoint is requested when the WAL since the last one reaches about max_wal_size / (1 + checkpoint_completion_target).' },
    { q: 'pg_wal keeps growing far past max_wal_size. What is a common cause?', options: ['A replication slot whose consumer has stopped', 'Too many indexes', 'A small work_mem', 'Autovacuum is on'], answer: 0, why: 'A slot keeps every segment after its restart_lsn. max_slot_wal_keep_size limits it.' },
    { q: 'What does crash recovery do in PostgreSQL?', options: ['Redo then undo', 'Replays WAL from the last REDO point; no undo phase', 'Restores the last backup', 'Nothing; the data files are always consistent'], answer: 1, why: 'Changes of transactions that never committed stay in the heap, marked aborted in pg_xact, and VACUUM removes them later.' },
  ],
}
