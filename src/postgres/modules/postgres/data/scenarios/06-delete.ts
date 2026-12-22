import type { Scenario } from '../../../../types'
import { CAM } from './camera'

/** Walkthrough 6: DELETE only sets xmax. No branches. */
export const deleteScenario: Scenario = {
  id: 'pg-delete',
  title: 'DELETE: the row stays, xmax is set',
  summary:
    'Delete order 41 and look inside page 7: nothing is erased. The tuple gets an xmax, the indexes are left alone, and the space only comes back when VACUUM runs. You will also see what happens to a second session that wants the same row.',
  sqlExample: 'BEGIN;\nDELETE FROM orders WHERE order_id = 41;',
  result: { columns: ['command tag'], rows: [['DELETE 1']] },
  initialState: {
    buffers: { shared: 'present' },
    counters: { xid: 'none yet' },
  },
  oracle: {
    oracle: 'DELETE: row marked deleted in the block, whole row copied to undo',
    postgres: 'DELETE: xmax set in the tuple header, nothing copied anywhere',
    explanation:
      'Oracle saves the full row in undo so it can roll back and serve consistent reads. PostgreSQL does not need a copy: the row is still in the page, only its header changes. Deletes are therefore cheap to write, and the cost moves to VACUUM later.',
    gotchas: ['DELETE does not make a table smaller. To remove everything, TRUNCATE is instant and gives the space back immediately.'],
  },
  steps: [
    {
      id: 'd-find',
      title: 'Find order 41 at (7,2)',
      caption: 'Index scan on orders_pkey, then page 7 in shared_buffers.',
      explanation: 'The DELETE finds its row like a SELECT would: orders_pkey says order 41 is at ctid (7,2). The table gets a ROW EXCLUSIVE lock, and the transaction gets XID 762 when it starts to write.',
      highlight: ['backend', 'relIndex', 'sharedBuffers', 'lockTable'],
      packetPath: ['backend', 'sharedBuffers'],
      packetLabel: 'order 41 → (7,2)',
      packetColor: '#bff3ff',
      cameraTarget: CAM.buffers,
      targetBlock: true,
      effects: { counters: { xid: '762 · in progress' } },
    },
    {
      id: 'd-xmax',
      title: 'Set xmax = 762 on tuple (7,2)',
      caption: 'Only the header changes: xmax 762 and HEAP_KEYS_UPDATED. The data stays.',
      explanation:
        'The backend checks that xmax is 0 (nobody else holds the row), then writes 762 into xmax, clears HEAP_XMAX_INVALID and sets HEAP_KEYS_UPDATED (a delete counts as changing the key, which matters for foreign key locks). Those few bytes are the whole delete. The row data is untouched and the buffer is dirty.',
      whyItMatters: 'A DELETE of a million rows writes a million small header changes, not a million rows of undo, but leaves a million dead tuples for VACUUM.',
      dba: [{ title: 'See it yourself', sql: "SELECT lp, t_xmax, t_ctid, (heap_tuple_infomask_flags(t_infomask, t_infomask2)).raw_flags\n  FROM heap_page_items(get_raw_page('orders', 7)) WHERE lp = 2;", views: ['pageinspect'] }],
      highlight: ['backend', 'sharedBuffers'],
      packetPath: ['backend', 'sharedBuffers'],
      packetLabel: 'xmax := 762',
      packetShape: 'cube',
      packetColor: '#fca5a5',
      cameraTarget: CAM.page,
      targetBlock: true,
      effects: { buffers: { shared: 'dirty' }, zoom: { fileId: 'relHeap', pageId: 'p7-delete', lp: 2 } },
    },
    {
      id: 'd-wal',
      title: 'A small DELETE record goes to WAL',
      caption: 'The WAL record names the tuple; it does not contain the row.',
      explanation:
        'The WAL record says "delete tuple 2 on page 7 for transaction 762". It does not carry the row\'s data, because recovery only needs to redo the header change. The page\'s pd_lsn is set to the record\'s LSN.',
      notes: ['With REPLICA IDENTITY FULL (for logical replication), the old row is written to WAL too, so the record is much bigger.'],
      highlight: ['backend', 'walBuffers'],
      packetPath: ['backend', 'walBuffers'],
      packetLabel: 'DELETE off 2',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walBuf,
      effects: { zoom: null, counters: { lsn: '0/1A2C2A38' } },
    },
    {
      id: 'd-index',
      title: 'The indexes are not changed',
      caption: 'orders_pkey still has 41 → (7,2). Readers check visibility in the heap.',
      explanation:
        'A DELETE does not touch any index. The entry 41 → (7,2) stays. An index scan for order 41 still finds it, goes to the heap and checks the tuple\'s visibility there. VACUUM removes the index entry later, after the row is dead for everyone.',
      notes: ['This is also why an index-only scan must check the visibility map: the index alone cannot tell whether a row was deleted.'],
      highlight: ['relIndex'],
      packetPath: ['relIndex', 'sharedBuffers'],
      packetLabel: '41 → (7,2) still there',
      packetColor: '#bff3ff',
      cameraTarget: CAM.index,
      effects: { zoom: null },
    },
    {
      id: 'd-wait',
      title: 'A second session wants the same row',
      caption: 'Another UPDATE of order 41 waits on transaction 762.',
      explanation:
        'Another session runs UPDATE orders SET total = 20 WHERE order_id = 41. It finds (7,2), sees xmax = 762 still running, and waits by asking for a lock on transaction 762 in the lock table. Readers do not wait: they still see order 41, because 762 has not committed. When 762 commits, the waiting UPDATE finds the row deleted and reports "UPDATE 0". If 762 rolls back, it updates the row.',
      dba: [{ title: 'The wait, as seen in pg_locks', sql: "SELECT pid, locktype, transactionid, mode, granted\n  FROM pg_locks WHERE locktype = 'transactionid';", views: ['pg_locks'], waitEvents: ['transactionid'] }],
      highlight: ['lockTable', 'sharedBuffers'],
      packetPath: ['lockTable'],
      packetLabel: 'waits on XID 762',
      packetColor: '#fca5a5',
      cameraTarget: CAM.lockTable,
      effects: { zoom: null },
    },
    {
      id: 'd-done',
      title: '"DELETE 1": the space comes back only with VACUUM',
      caption: 'After COMMIT the tuple is dead, but its 64 bytes stay used until VACUUM.',
      explanation:
        'The backend replies "DELETE 1". After COMMIT, the tuple is dead to all new snapshots, and n_dead_tup goes up by one. Its space on page 7 is not reusable yet: VACUUM (or autovacuum) must first make sure no running transaction can still see it, then remove it and its index entries. The VACUUM walkthrough continues from here.',
      highlight: ['backend', 'psql'],
      packetPath: ['backend', 'psql'],
      packetLabel: 'DELETE 1',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.result,
      showResult: true,
      effects: { zoom: null },
    },
  ],
}
