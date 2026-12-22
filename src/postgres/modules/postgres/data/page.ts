import type { FieldHelp, HeapPage, HeapTuple } from '../../types'

/**
 * One example 8 KB heap page: orders, block 7 (file base/16384/16385).
 * Offsets are realistic: 24-byte header, 4-byte line pointers, tuples of
 * 61 bytes stored MAXALIGNed (64 bytes) from the end of the page.
 * Row 43 was updated by transaction 752 with a HOT update: the old version (lp 4)
 * points to the new one (lp 5) on the same page.
 */
export const ordersPage7: HeapPage = {
  fileId: 'relHeap',
  relation: 'orders',
  path: 'base/16384/16385',
  block: 7,
  columns: ['order_id', 'customer_id', 'status', 'total'],
  header: {
    pd_lsn: '0/1A2B3C48',
    pd_checksum: 41237,
    pd_flags: 0,
    pd_lower: 44,
    pd_upper: 7872,
    pd_special: 8192,
    pd_pagesize_version: 8196,
    pd_prune_xid: 752,
  },
  linePointers: [
    { lp: 1, lp_off: 8128, lp_len: 61, lp_flags: 'LP_NORMAL' },
    { lp: 2, lp_off: 8064, lp_len: 61, lp_flags: 'LP_NORMAL' },
    { lp: 3, lp_off: 8000, lp_len: 61, lp_flags: 'LP_NORMAL' },
    { lp: 4, lp_off: 7936, lp_len: 61, lp_flags: 'LP_NORMAL' },
    { lp: 5, lp_off: 7872, lp_len: 61, lp_flags: 'LP_NORMAL' },
  ],
  tuples: [
    {
      lp: 1,
      t_xmin: 731,
      t_xmax: 0,
      t_cid: 0,
      t_ctid: '(7,1)',
      infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_INVALID'],
      infomask2: [],
      values: { order_id: '40', customer_id: '1002', status: 'delivered', total: '54.00' },
      note: 'Live. Inserted by 731 (committed), never deleted.',
    },
    {
      lp: 2,
      t_xmin: 731,
      t_xmax: 0,
      t_cid: 1,
      t_ctid: '(7,2)',
      infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_INVALID'],
      infomask2: [],
      values: { order_id: '41', customer_id: '1019', status: 'delivered', total: '18.50' },
      note: 'Live.',
    },
    {
      lp: 3,
      t_xmin: 744,
      t_xmax: 0,
      t_cid: 0,
      t_ctid: '(7,3)',
      infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_INVALID'],
      infomask2: [],
      values: { order_id: '42', customer_id: '1007', status: 'shipped', total: '129.90' },
      note: 'The row our SELECT reads. xmin 744 committed before our snapshot; xmax 0: not deleted. Visible.',
    },
    {
      lp: 4,
      t_xmin: 731,
      t_xmax: 752,
      t_cid: 0,
      t_ctid: '(7,5)',
      infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_COMMITTED'],
      infomask2: ['HEAP_HOT_UPDATED'],
      values: { order_id: '43', customer_id: '1031', status: 'paid', total: '75.25' },
      note: 'Old version of row 43. Updated by 752 (committed), so it is dead to new snapshots. t_ctid points to its newer version at (7,5). VACUUM or page pruning will remove it.',
    },
    {
      lp: 5,
      t_xmin: 752,
      t_xmax: 0,
      t_cid: 0,
      t_ctid: '(7,5)',
      infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_INVALID', 'HEAP_UPDATED'],
      infomask2: ['HEAP_ONLY_TUPLE'],
      values: { order_id: '43', customer_id: '1031', status: 'shipped', total: '75.25' },
      note: 'New version of row 43, written by a HOT update: no new index entry was needed, because order_id did not change and there was room on the page.',
    },
  ],
}

/**
 * Later versions of the same page, as the walkthroughs change it. Each builds on
 * page 7 above. LSNs follow one story: INSERT at 0/1A2C0E58, UPDATE at 0/1A2C1F30,
 * DELETE at 0/1A2C2A10, VACUUM's prune record at 0/1A2D0140.
 */
const T = Object.fromEntries(ordersPage7.tuples.map((t) => [t.lp, t])) as Record<number, HeapTuple>
const LP = (lp: number, lp_off: number, lp_flags: HeapPage['linePointers'][number]['lp_flags'] = 'LP_NORMAL', lp_len = lp_flags === 'LP_NORMAL' ? 61 : 0) => ({
  lp,
  lp_off,
  lp_len,
  lp_flags,
})
const BASE_LPS = ordersPage7.linePointers

/** INSERT INTO orders VALUES (44, 1044, 'new', 310.00) by transaction 760, not yet committed. */
export const pageAfterInsert: HeapPage = {
  ...ordersPage7,
  stateNote: 'After the INSERT by transaction 760 (still in progress)',
  header: { ...ordersPage7.header, pd_lsn: '0/1A2C0E58', pd_lower: 48, pd_upper: 7808 },
  linePointers: [...BASE_LPS, LP(6, 7808)],
  tuples: [
    ...ordersPage7.tuples,
    {
      lp: 6,
      t_xmin: 760,
      t_xmax: 0,
      t_cid: 0,
      t_ctid: '(7,6)',
      infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMAX_INVALID'],
      infomask2: [],
      values: { order_id: '44', customer_id: '1044', status: 'new', total: '310.00' },
      note: 'The new row. xmin 760 is still in progress, so other sessions skip it; only transaction 760 itself sees it. There is no HEAP_XMIN_COMMITTED hint bit yet.',
    },
  ],
}

/** Same page after transaction 760 committed: COMMIT does not touch the page at all. */
export const pageAfterCommit: HeapPage = {
  ...pageAfterInsert,
  stateNote: 'After COMMIT of 760: the page is byte-for-byte the same',
  tuples: pageAfterInsert.tuples.map((t) =>
    t.lp === 6
      ? {
          ...t,
          note: 'Unchanged by COMMIT. Transaction 760 is now marked committed in pg_xact, so every new snapshot sees this row. The first reader will look 760 up in pg_xact and then set HEAP_XMIN_COMMITTED here.',
        }
      : t,
  ),
}

/** After the first reader set the hint bit on tuple 6. */
export const pageHinted: HeapPage = {
  ...pageAfterInsert,
  stateNote: 'After the first reader set the hint bit',
  tuples: pageAfterInsert.tuples.map((t) =>
    t.lp === 6
      ? {
          ...t,
          infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_INVALID'],
          note: 'HEAP_XMIN_COMMITTED is now set, so later readers skip the pg_xact lookup. Setting it dirtied the page even though no data changed.',
        }
      : t,
  ),
}

/** UPDATE orders SET status = 'delivered' WHERE order_id = 42 by transaction 761 (HOT or not). */
function pageAfterUpdate(hot: boolean): HeapPage {
  return {
    ...ordersPage7,
    stateNote: hot ? 'After a HOT UPDATE by transaction 761 (in progress)' : 'After a non-HOT UPDATE by transaction 761 (in progress)',
    header: { ...ordersPage7.header, pd_lsn: '0/1A2C1F30', pd_lower: 48, pd_upper: 7808 },
    linePointers: [...BASE_LPS, LP(6, 7808)],
    tuples: [
      ...ordersPage7.tuples.map((t) =>
        t.lp === 3
          ? {
              ...t,
              t_xmax: 761,
              t_ctid: '(7,6)',
              infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED'] as HeapTuple['infomask'],
              infomask2: (hot ? ['HEAP_HOT_UPDATED'] : []) as HeapTuple['infomask2'],
              note: hot
                ? 'Old version. xmax = 761 (in progress) and t_ctid now points to the new version at (7,6). HEAP_HOT_UPDATED says the next version is in the same page and has no index entries of its own.'
                : 'Old version. xmax = 761 (in progress) and t_ctid points to (7,6). No HOT flag: the new version got its own index entries, so this one is a normal dead version once 761 commits.',
            }
          : t,
      ),
      {
        lp: 6,
        t_xmin: 761,
        t_xmax: 0,
        t_cid: 0,
        t_ctid: '(7,6)',
        infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMAX_INVALID', 'HEAP_UPDATED'],
        infomask2: hot ? ['HEAP_ONLY_TUPLE'] : [],
        values: { order_id: '42', customer_id: '1007', status: 'delivered', total: '129.90' },
        note: hot
          ? 'New version, a heap-only tuple. No index points here: an index scan arrives at (7,3) and follows the HOT chain to (7,6).'
          : 'New version with its own entries in every index on orders. Index entries for (7,3) stay until VACUUM removes them.',
      },
    ],
  }
}
export const pageUpdateHot = pageAfterUpdate(true)
export const pageUpdateCold = pageAfterUpdate(false)

/** DELETE FROM orders WHERE order_id = 41 by transaction 762, not yet committed. */
export const pageAfterDelete: HeapPage = {
  ...ordersPage7,
  stateNote: 'After the DELETE by transaction 762 (in progress)',
  header: { ...ordersPage7.header, pd_lsn: '0/1A2C2A10' },
  tuples: ordersPage7.tuples.map((t) =>
    t.lp === 2
      ? {
          ...t,
          t_xmax: 762,
          infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED'] as HeapTuple['infomask'],
          infomask2: ['HEAP_KEYS_UPDATED'] as HeapTuple['infomask2'],
          note: 'Still here, byte for byte, except the header: xmax = 762 and HEAP_KEYS_UPDATED. Until 762 commits, other sessions still see the row. Nothing was erased.',
        }
      : t,
  ),
}

/** Before VACUUM: row 41 was deleted by 762 (committed), row 43 was HOT-updated by 752. */
export const pageBeforeVacuum: HeapPage = {
  ...ordersPage7,
  stateNote: 'Before VACUUM: two dead tuples (lp 2 and lp 4)',
  header: { ...ordersPage7.header, pd_lsn: '0/1A2C2A10' },
  tuples: ordersPage7.tuples.map((t) =>
    t.lp === 2
      ? {
          ...t,
          t_xmax: 762,
          infomask: ['HEAP_HASVARWIDTH', 'HEAP_XMIN_COMMITTED', 'HEAP_XMAX_COMMITTED'] as HeapTuple['infomask'],
          infomask2: ['HEAP_KEYS_UPDATED'] as HeapTuple['infomask2'],
          note: 'Deleted by 762, which committed. Dead to every snapshot once no transaction older than 762 is running. orders_pkey still has an entry pointing here.',
        }
      : t,
  ),
}

/** After VACUUM's first heap pass: pruned and compacted. lp 2 is LP_DEAD until the indexes are cleaned. */
export const pagePruned: HeapPage = {
  ...ordersPage7,
  stateNote: 'After pruning: dead tuples gone, page compacted',
  header: { ...ordersPage7.header, pd_lsn: '0/1A2D0140', pd_upper: 8000, pd_prune_xid: 0 },
  linePointers: [LP(1, 8128), LP(2, 0, 'LP_DEAD'), LP(3, 8064), LP(4, 5, 'LP_REDIRECT'), LP(5, 8000)],
  tuples: [
    T[1],
    { ...T[3], note: 'Live. Its bytes moved to offset 8064 when the page was compacted, but its ctid (7,3) did not change: line pointers keep addresses stable.' },
    { ...T[5], note: 'Live, the only version of row 43 left. Reached through the redirect at lp 4.' },
  ],
}

/** After the whole VACUUM: index entries for lp 2 removed, lp 2 free, page all-visible. */
export const pageVacuumed: HeapPage = {
  ...pagePruned,
  stateNote: 'After VACUUM: lp 2 reusable (PD_HAS_FREE_LINES), page all-visible (PD_ALL_VISIBLE): pd_flags = 0x0005',
  header: { ...pagePruned.header, pd_lsn: '0/1A2D0398', pd_flags: 5 },
  linePointers: [LP(1, 8128), LP(2, 0, 'LP_UNUSED'), LP(3, 8064), LP(4, 5, 'LP_REDIRECT'), LP(5, 8000)],
}

export const pages8k: Record<string, HeapPage> = {
  relHeap: ordersPage7,
  'p7-insert': pageAfterInsert,
  'p7-commit': pageAfterCommit,
  'p7-hinted': pageHinted,
  'p7-update-hot': pageUpdateHot,
  'p7-update-cold': pageUpdateCold,
  'p7-delete': pageAfterDelete,
  'p7-before-vacuum': pageBeforeVacuum,
  'p7-pruned': pagePruned,
  'p7-vacuumed': pageVacuumed,
}

/** Bit values from src/include/access/htup_details.h, shown next to each flag. */
export const INFOMASK_BITS: Record<string, string> = {
  HEAP_HASNULL: '0x0001',
  HEAP_HASVARWIDTH: '0x0002',
  HEAP_XMAX_EXCL_LOCK: '0x0040',
  HEAP_XMAX_LOCK_ONLY: '0x0080',
  HEAP_XMIN_COMMITTED: '0x0100',
  HEAP_XMIN_INVALID: '0x0200',
  HEAP_XMAX_COMMITTED: '0x0400',
  HEAP_XMAX_INVALID: '0x0800',
  HEAP_XMAX_IS_MULTI: '0x1000',
  HEAP_UPDATED: '0x2000',
  HEAP_KEYS_UPDATED: '0x2000 (infomask2)',
  HEAP_HOT_UPDATED: '0x4000 (infomask2)',
  HEAP_ONLY_TUPLE: '0x8000 (infomask2)',
}

/** What each infomask flag means, in plain words. */
export const INFOMASK_HELP: Record<string, string> = {
  HEAP_HASNULL: 'The tuple has at least one NULL, so a null bitmap follows the header.',
  HEAP_HASVARWIDTH: 'The tuple has variable-length columns (text, numeric...).',
  HEAP_XMAX_EXCL_LOCK: 'xmax holds an exclusive row lock (SELECT ... FOR UPDATE).',
  HEAP_XMAX_LOCK_ONLY: 'xmax only locks the row; it did not delete or update it.',
  HEAP_XMIN_COMMITTED: 'Hint bit: the inserting transaction is known to have committed. Readers can skip the pg_xact lookup.',
  HEAP_XMIN_INVALID: 'Hint bit: the inserting transaction aborted, so the tuple never existed. Together with XMIN_COMMITTED it means "frozen".',
  HEAP_XMAX_COMMITTED: 'Hint bit: the deleting/updating transaction committed. The tuple is dead for snapshots that started after it.',
  HEAP_XMAX_INVALID: 'Hint bit: xmax is not valid (0, or its transaction aborted). The tuple has not been deleted.',
  HEAP_XMAX_IS_MULTI: 'xmax is a MultiXactId: several transactions lock the row (see pg_multixact).',
  HEAP_UPDATED: 'This tuple is the result of an UPDATE (a newer version of a row).',
  HEAP_KEYS_UPDATED: 'The update changed a key column, or the row was deleted.',
  HEAP_HOT_UPDATED: 'This old version was updated with HOT: the new version is on the same page and has no index entry of its own.',
  HEAP_ONLY_TUPLE: 'A HOT tuple: only reachable through the chain from an older version, not from the index.',
}

export const pageFieldHelp: FieldHelp[] = [
  { name: 'pd_lsn', size: '8 bytes', text: 'LSN of the last WAL record that changed this page. Before the page is written to disk, WAL must be flushed up to here (the write-ahead rule).' },
  { name: 'pd_checksum', size: '2 bytes', text: 'Page checksum, checked on every read when data checksums are on (the initdb default since PG 18).' },
  { name: 'pd_flags', size: '2 bytes', text: 'Bit flags: PD_HAS_FREE_LINES (0x0001, an unused line pointer exists), PD_PAGE_FULL (0x0002) and PD_ALL_VISIBLE (0x0004, every tuple is visible to everyone).' },
  { name: 'pd_lower', size: '2 bytes', text: 'Offset of the end of the line pointer array: where free space starts.' },
  { name: 'pd_upper', size: '2 bytes', text: 'Offset of the start of the newest tuple: where free space ends. Free space = pd_upper − pd_lower.' },
  { name: 'pd_special', size: '2 bytes', text: 'Start of the special space. Heap pages have none (8192); index pages keep their own data there.' },
  { name: 'pd_pagesize_version', size: '2 bytes', text: 'Page size (8192) and layout version (4) combined: 8192 + 4 = 8196.' },
  { name: 'pd_prune_xid', size: '4 bytes', text: 'Oldest XID that might have left prunable tuples here. When it is old enough, the next reader prunes the page (removes dead HOT versions) on the fly.' },
]

export const tupleFieldHelp: FieldHelp[] = [
  { name: 't_xmin', size: '4 bytes', text: 'XID of the transaction that inserted this version.' },
  { name: 't_xmax', size: '4 bytes', text: 'XID of the transaction that deleted or updated it (or locked it). 0 if none.' },
  { name: 't_cid', size: '4 bytes', text: 'Command number inside the inserting/deleting transaction, so a statement does not see its own changes too early.' },
  { name: 't_ctid', size: '6 bytes', text: 'Address (page, line pointer) of this version or of its newer version. Following t_ctid walks an update chain.' },
  { name: 't_infomask2', size: '2 bytes', text: 'Number of columns plus HOT and key-update flags.' },
  { name: 't_infomask', size: '2 bytes', text: 'Flags: hint bits for xmin/xmax status, lock bits, has-nulls, has-varwidth.' },
  { name: 't_hoff', size: '1 byte', text: 'Offset to the user data (header size, including the null bitmap and padding). 24 here.' },
]

/** Short descriptions of the relation forks, shown in the page panel. */
export const forkHelp: { id: string; name: string; text: string }[] = [
  { id: 'main', name: 'main (16385)', text: 'The table data itself: the pages you are looking at.' },
  { id: 'fsm', name: 'fsm (16385_fsm)', text: 'Free space map: about how much room each page has, so INSERT can find a page quickly.' },
  { id: 'vm', name: 'vm (16385_vm)', text: 'Visibility map: 2 bits per page (all-visible, all-frozen). Lets VACUUM skip pages and index-only scans skip the heap.' },
  { id: 'toast', name: 'TOAST (16388)', text: 'A separate table for long values, stored compressed and in chunks of about 2 KB.' },
]
