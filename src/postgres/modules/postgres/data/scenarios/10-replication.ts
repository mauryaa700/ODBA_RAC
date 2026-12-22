import type { Scenario } from '../../../../types'
import { CAM } from './camera'

/**
 * Walkthrough 10: physical streaming replication of one commit to a hot standby.
 * Branch: option `syncStandby` (synchronous replication).
 */
export const replicationScenario: Scenario = {
  id: 'pg-replication',
  title: 'Streaming replication to a hot standby',
  summary:
    'Follow the commit of order 44 from the primary to a standby: the walsender streams the WAL, the standby\'s walreceiver writes and flushes it, its startup process replays it, and a read-only query on the standby sees the row. Turn on the switch to make the replication synchronous.',
  sqlExample: "-- on the primary\nINSERT INTO orders VALUES (44, 1044, 'new', 310.00);   -- autocommit\n-- on the standby, a moment later\nSELECT * FROM orders WHERE order_id = 44;",
  result: { columns: ['order_id', 'customer_id', 'status', 'total'], rows: [['44', '1044', 'new', '310.00']] },
  initialState: {
    counters: { lsn: '0/1A2C0EB0', standbyLsn: '0/1A2C0EB0' },
  },
  oracle: {
    oracle: 'Data Guard physical standby (redo transport + MRP), Active Data Guard for reads',
    postgres: 'Streaming replication: walsender → walreceiver → startup process; hot standby for reads',
    explanation:
      'The building blocks map closely: walsender is the redo transport, walreceiver is RFS, and the startup process is MRP. Reading from the standby while it applies WAL (hot standby) is built in and free. Synchronous replication is set with synchronous_standby_names and synchronous_commit.',
    gotchas: [
      'There is no broker: switchover and failover are done with pg_ctl promote or pg_promote(), or by tools such as Patroni.',
      'A physical standby is a copy of the whole cluster: you cannot replicate one database or one table this way (that is logical replication).',
    ],
  },
  steps: [
    {
      id: 'sr-setup',
      title: 'The standby is connected',
      caption: 'The standby\'s walreceiver connected to the primary, which forked a walsender for it.',
      explanation:
        'The standby was built from a base backup and has standby.signal in its PGDATA. Its startup process never finishes recovery: it keeps replaying WAL. Its walreceiver connects to the primary using primary_conninfo, as a replication connection (pg_hba.conf needs a "replication" line). The primary\'s postmaster forks a walsender to serve it, using a replication slot so the primary keeps the WAL the standby still needs.',
      notes: ['The standby (right) has its own PGDATA, shared memory and pg_wal; only its two recovery processes are drawn.'],
      dba: [
        { title: 'On the primary: connected standbys', sql: 'SELECT application_name, state, sync_state, sent_lsn, replay_lsn FROM pg_stat_replication;', views: ['pg_stat_replication'] },
        { title: 'On the standby: the receiver', sql: 'SELECT status, sender_host, written_lsn, flushed_lsn FROM pg_stat_wal_receiver;', views: ['pg_stat_wal_receiver'] },
      ],
      highlight: ['walsender', 'walreceiver', 'startupProc'],
      packetPath: ['walreceiver', 'walsender'],
      packetLabel: 'START_REPLICATION SLOT standby1',
      packetColor: '#99f6e4',
      cameraTarget: CAM.replication,
    },
    {
      id: 'sr-commit',
      title: 'On the primary: the commit is flushed to pg_wal',
      caption: 'Order 44\'s INSERT and COMMIT records are written and flushed locally.',
      explanation:
        'A backend on the primary inserts order 44 and commits, exactly as in the COMMIT walkthrough: the WAL records are flushed to the primary\'s pg_wal up to 0/1A2C0ED8. The walsender is woken up because there is new WAL to send.',
      highlight: ['backend', 'walBuffers', 'walFiles'],
      packetPath: ['backend', 'walBuffers', 'walFiles'],
      packetLabel: 'COMMIT 760 flushed',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.walPath,
      effects: { counters: { lsn: '0/1A2C0ED8' } },
    },
    {
      id: 'sr-async-reply',
      title: 'Asynchronous: the client already has its answer',
      caption: 'COMMIT returned after the local flush. The standby is a little behind.',
      explanation:
        'With asynchronous replication (the default), COMMIT returns as soon as the WAL is flushed locally. If the primary failed right now, before the WAL reached the standby, a failover would lose this transaction. The lag is usually milliseconds, but it is not zero.',
      condition: '!syncStandby',
      branchLabel: 'Async',
      highlight: ['backend', 'psql'],
      packetPath: ['backend', 'psql'],
      packetLabel: 'COMMIT',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.session,
    },
    {
      id: 'sr-send',
      title: 'The walsender streams the new WAL',
      caption: 'WAL bytes from 0/1A2C0EB0 to 0/1A2C0ED8 travel to the standby.',
      explanation:
        'The walsender reads the new WAL (from the WAL buffers or the segment files) and sends it over the replication connection as a stream of bytes. It sends WAL, not SQL and not rows: the standby will apply exactly the same byte-level changes.',
      highlight: ['walFiles', 'walsender', 'walreceiver'],
      packetPath: ['walFiles', 'walsender', 'walreceiver'],
      packetLabel: 'WAL 0/1A2C0EB0..0ED8',
      packetColor: '#99f6e4',
      cameraTarget: CAM.replication,
    },
    {
      id: 'sr-flush',
      title: 'The standby writes and flushes it, then reports back',
      caption: 'walreceiver writes to the standby\'s pg_wal, fsyncs, and sends write/flush positions.',
      explanation:
        'The walreceiver writes the WAL to the standby\'s own pg_wal and flushes it. It sends feedback to the primary with three positions: written, flushed and replayed. The primary shows them in pg_stat_replication as write_lsn, flush_lsn and replay_lsn, with the matching lag times.',
      highlight: ['walreceiver', 'walsender'],
      packetPath: ['walreceiver', 'walsender'],
      packetLabel: 'flushed 0/1A2C0ED8',
      packetColor: '#99f6e4',
      cameraTarget: CAM.standby,
    },
    {
      id: 'sr-sync-reply',
      title: 'Synchronous: COMMIT waited for the standby',
      caption: 'The backend waited (SyncRep) until the standby confirmed the flush. Now COMMIT returns.',
      explanation:
        'With synchronous_standby_names naming this standby and synchronous_commit = on, the committing backend did not return after its local flush. It waited until the standby reported that it had flushed the commit record. Only now does the client get "COMMIT". A failover cannot lose this transaction.',
      notes: [
        'synchronous_commit = remote_apply waits until the standby has also replayed the commit, so a query there sees it at once. remote_write waits only for the standby\'s write, not its flush.',
        'If the synchronous standby goes away, commits on the primary hang. Name several standbys (FIRST 1 (s1, s2) or ANY 1 (...)) to avoid that.',
      ],
      whyItMatters: 'Synchronous replication trades commit latency (one network round trip plus the standby\'s fsync) for zero data loss on failover.',
      condition: 'syncStandby',
      branchLabel: 'Sync',
      dba: [{ title: 'Configure it', sql: "ALTER SYSTEM SET synchronous_standby_names = 'FIRST 1 (standby1)';\nSELECT pg_reload_conf();", settings: ['synchronous_standby_names', 'synchronous_commit'], waitEvents: ['SyncRep'] }],
      highlight: ['walsender', 'backend', 'psql'],
      packetPath: ['walsender', 'backend', 'psql'],
      packetLabel: 'COMMIT (standby has it)',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.walsender,
    },
    {
      id: 'sr-replay',
      title: 'The standby\'s startup process replays it',
      caption: 'Page 7 on the standby gets tuple 6; 760 is committed in the standby\'s pg_xact.',
      explanation:
        'The startup process on the standby reads the new WAL and applies it, exactly like crash recovery: the INSERT record adds tuple 6 to page 7 in the standby\'s shared_buffers, and the commit record marks 760 committed in its pg_xact. The standby\'s replay position moves to 0/1A2C0ED8.',
      highlight: ['walreceiver', 'startupProc'],
      packetPath: ['walreceiver', 'startupProc'],
      packetLabel: 'replay to 0/1A2C0ED8',
      packetColor: '#7dd3fc',
      cameraTarget: CAM.standby,
      effects: { counters: { standbyLsn: '0/1A2C0ED8' } },
    },
    {
      id: 'sr-read',
      title: 'A read-only query on the standby sees order 44',
      caption: 'Hot standby: the standby serves SELECTs while it replays.',
      explanation:
        'With hot_standby = on (the default), the standby accepts read-only queries. A SELECT for order 44 now finds the row. Writes are refused with "cannot execute INSERT in a read-only transaction".',
      notes: [
        'If replay must remove rows that a long standby query still needs, it waits up to max_standby_streaming_delay (30 s), then cancels the query: "canceling statement due to conflict with recovery".',
        'hot_standby_feedback = on avoids most of those cancellations, at the price of delaying VACUUM on the primary.',
        'PG 19: WAIT FOR LSN on the standby waits until a given LSN is replayed, for read-your-writes after a commit on the primary.',
      ],
      dba: [
        { title: 'On the standby: how far behind?', sql: 'SELECT pg_is_in_recovery(), pg_last_wal_replay_lsn(), now() - pg_last_xact_replay_timestamp() AS replay_delay;' },
        { title: 'On the primary: lag per standby', sql: 'SELECT application_name, write_lag, flush_lag, replay_lag FROM pg_stat_replication;', views: ['pg_stat_replication'] },
      ],
      highlight: ['startupProc'],
      packetPath: ['startupProc'],
      packetLabel: 'order 44 visible',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.standby,
      showResult: true,
    },
  ],
}
