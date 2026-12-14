import type { CameraTarget, Scenario, ScenarioStep } from '../types'
import { maaId as id, maaNodeId as nid } from './maaComponents'

/**
 * Data Guard → MAA: "Which technology saves you?" (module 'maa'). Each step replays orchestrator
 * actions (`maa.actions`), which drive the existing RAC and Data Guard simulators. Chapter 2 plays
 * the protection mode and FSFO chosen on its first step; chapter 3 plays the recovery path chosen
 * with the path switch (branch steps) and the PURGE switch. Timings are simplified for teaching.
 */

export const MAA_CAM: Record<string, CameraTarget> = {
  overview: { position: [0, 34, 36], lookAt: [0, 0, 1.5] },
  mumbai: { position: [-15, 17, 17], lookAt: [-15, 1.5, -0.8] },
  hyderabad: { position: [15, 17, 17], lookAt: [15, 1.5, -0.8] },
  wan: { position: [0, 22, 19], lookAt: [0, 1, -2] },
  users: { position: [-4, 20, 30], lookAt: [-4, 1, 5] },
  vault: { position: [-12, 15, 27], lookAt: [-16, 1, 8] },
  hyd2: { position: [8, 17, 27], lookAt: [10, 1, 6] },
  storage: { position: [0, 24, 12], lookAt: [0, 1, -5] },
}
const CAM = MAA_CAM

type S = Omit<ScenarioStep, 'highlight' | 'packetPath' | 'packetLabel' | 'cameraTarget'> &
  Partial<Pick<ScenarioStep, 'highlight' | 'packetPath' | 'packetLabel' | 'cameraTarget'>>
const st = (x: S): ScenarioStep => ({ highlight: [], packetPath: [], packetLabel: '', cameraTarget: CAM.overview, ...x })

const nodes = (site: 'mum' | 'hyd') => [nid(site, 1), nid(site, 2)]
const REDO_PATH = [id('mum', 'tt'), 'maa-wan', id('hyd', 'rfs')]

/** First step of each chapter (in the resolved step list), for the matrix "replay" links. */
export const MAA_CHAPTER_STEP: Record<1 | 2 | 3 | 4, string> = { 1: 'maa-c1-crash', 2: 'maa-c2-setup', 3: 'maa-c3-home', 4: 'maa-summary' }

export const maaScenarios: Scenario[] = [
  {
    id: 'maa-which',
    title: 'MAA: Which technology saves you?',
    summary:
      'A Maximum Availability Architecture: a 2-node RAC primary in Mumbai, a 2-node RAC standby in Hyderabad kept in sync by Data Guard, and backups, flashback and a delayed standby for mistakes. Three failures, three different heroes: a server crash (RAC), a site disaster (Data Guard) and a human error that RAC and Data Guard copy perfectly (Flashback / RMAN).',
    sqlExample: 'DGMGRL> SHOW CONFIGURATION;',
    module: 'maa',
    maa: { init: {} },
    steps: [
      // ─────────────────────────────── setup ───────────────────────────────
      st({
        id: 'maa-tour',
        title: 'The deployment: two RAC clusters joined by Data Guard',
        explanation:
          'Mumbai runs the primary database on a 2-node RAC cluster; Hyderabad runs a 2-node RAC physical standby on its own storage. Redo from both instances\' threads streams over the WAN, and the Backup & Recovery vault and the delayed standby hyd2 wait for mistakes.',
        whyItMatters: 'Each layer protects against a different failure; MAA is about knowing which one answers which problem.',
        highlight: [...nodes('mum'), ...nodes('hyd'), 'maa-wan', 'maa-vault', 'maa-hyd2'],
        packetPath: REDO_PATH,
        packetLabel: 'redo (threads 1 + 2)',
        views: ['GV$INSTANCE', 'V$DATABASE (DATABASE_ROLE)', 'V$DATAGUARD_STATS', 'V$RMAN_BACKUP_JOB_DETAILS'],
        cameraTarget: CAM.overview,
        travelSeconds: 2.2,
        maa: { actions: [{ type: 'tick', seconds: 3 }], card: 'tour', cmds: ['DGMGRL> SHOW CONFIGURATION;', '$ srvctl status database -db mum'] },
      }),
      // ─────────────────────────────── chapter 1 ───────────────────────────────
      st({
        id: 'maa-c1-crash',
        title: 'Chapter 1 · A server dies: Mumbai node1 crashes',
        explanation:
          'node1 in Mumbai loses power: instance orcl1, its heartbeats and its VIP stop at once. Its users freeze in mid-transaction, while users on node2 keep working because orcl2 is still open on the same database.',
        whyItMatters: 'This is the most common failure, and it is exactly what RAC is built for.',
        highlight: [nid('mum', 1), nid('mum', 2), id('mum', 'ic')],
        packetPath: [nid('mum', 2), id('mum', 'ic'), nid('mum', 1)],
        packetLabel: 'heartbeat: no answer',
        packetColor: '#fca5a5',
        views: ['crsctl stat res -t', 'olsnodes -n -s', 'GV$INSTANCE'],
        cameraTarget: CAM.mumbai,
        travelSeconds: 1.6,
        maa: { actions: [{ type: 'crashNode', site: 'mum', node: 1 }, { type: 'tick', seconds: 2 }], cmds: ['$ olsnodes -n -s'] },
      }),
      st({
        id: 'maa-c1-evict',
        title: 'Eviction, VIP failover and FAN: users move to node2',
        explanation:
          'After the CSS misscount (30 s, compressed here) node1 is evicted, its VIP moves to node2 and the OLTP service relocates to orcl2. FAN tells the clients, and Application Continuity reconnects orcl1\'s users through SCAN to orcl2.',
        whyItMatters: 'Users see a pause of seconds, not an outage, and nobody has to touch Data Guard.',
        highlight: [nid('mum', 2), id('mum', 'scan'), 'maa-clients'],
        packetPath: ['maa-clients', id('mum', 'scan'), nid('mum', 2)],
        packetLabel: 'reconnect via SCAN',
        packetColor: '#86efac',
        views: ['GV$SESSION (FAILED_OVER)', 'srvctl status service -db mum', 'srvctl status vip -node node1'],
        cameraTarget: CAM.users,
        travelSeconds: 2,
        maa: { actions: [{ type: 'tick', seconds: 30 }], cmds: ['$ srvctl status service -db mum'] },
      }),
      st({
        id: 'maa-c1-recover',
        title: 'orcl2 recovers orcl1 from redo thread 1',
        explanation:
          'SMON on orcl2 reads orcl1\'s redo thread 1 from the shared ASM storage, rolls forward orcl1\'s changes and rolls back its uncommitted transactions with UNDOTBS1. Every committed transaction survives.',
        whyItMatters: 'RPO is zero because orcl1\'s committed work is in its redo thread on storage both nodes share.',
        highlight: [id('mum', 'redo'), nid('mum', 2, 'smon'), id('mum', 'asm')],
        packetPath: [id('mum', 'redo'), nid('mum', 2, 'smon')],
        packetLabel: 'redo thread 1',
        views: ['GV$INSTANCE', 'V$INSTANCE_RECOVERY', 'alert_orcl2.log'],
        cameraTarget: CAM.mumbai,
        travelSeconds: 1.8,
        maa: { actions: [{ type: 'tick', seconds: 20 }] },
      }),
      st({
        id: 'maa-c1-dg',
        title: 'Data Guard does nothing: no failover is needed',
        explanation:
          'The primary database never went down, because one RAC instance stayed open. So the observer saw no failure, Hyderabad kept applying redo, and the roles did not change.',
        whyItMatters: 'Failing over for a single server would move the whole database for nothing; RAC handles it in seconds.',
        highlight: [id('hyd', 'mrp'), 'maa-wan', id('hyd', 'rfs')],
        packetPath: REDO_PATH,
        packetLabel: 'redo keeps flowing',
        views: ['V$DATAGUARD_STATS (apply lag)', 'DGMGRL> SHOW CONFIGURATION'],
        cameraTarget: CAM.overview,
        travelSeconds: 2.2,
        maa: { actions: [{ type: 'tick', seconds: 4 }], card: 'badge', cmds: ['DGMGRL> SHOW CONFIGURATION;'] },
      }),
      // ─────────────────────────────── chapter 2 ───────────────────────────────
      st({
        id: 'maa-c2-setup',
        title: 'Chapter 2 · Before the disaster: choose the protection',
        explanation:
          'node1 is repaired and rejoins the cluster. Pick the protection mode for this chapter: SYNC (Maximum Availability) makes every commit wait until Hyderabad has the redo, while ASYNC (Maximum Performance) ships it a moment later. Optionally start the observer for Fast-Start Failover.',
        whyItMatters: 'This choice, made in advance, decides how much data a disaster can cost (RPO) and how fast you are back (RTO).',
        highlight: ['maa-wan', id('mum', 'tt'), id('hyd', 'rfs')],
        packetPath: REDO_PATH,
        packetLabel: 'redo',
        views: ['V$DATABASE (PROTECTION_MODE)', "DGMGRL> SHOW DATABASE hyd LogXptMode", 'DGMGRL> SHOW FAST_START FAILOVER'],
        cameraTarget: CAM.wan,
        travelSeconds: 2,
        maa: { actions: [{ type: 'restartNode', site: 'mum', node: 1 }, { type: 'tick', seconds: 22 }], card: 'protection' },
      }),
      st({
        id: 'maa-c2-disaster',
        title: 'Disaster in Mumbai: the whole site goes dark',
        explanation:
          'A flood takes out the Mumbai data centre: both RAC nodes and the shared ASM storage are gone at the same moment. Every user loses the database.',
        whyItMatters: 'A site disaster removes every copy that lives in that site, however many nodes it had.',
        highlight: [...nodes('mum'), id('mum', 'asm')],
        views: ['DGMGRL> SHOW CONFIGURATION (from Hyderabad)', 'V$DATAGUARD_STATS (transport lag)'],
        cameraTarget: CAM.mumbai,
        travelSeconds: 1.2,
        maa: { actions: [{ type: 'siteDisaster', site: 'mum' }, { type: 'tick', seconds: 2 }], cmds: ['DGMGRL> SHOW CONFIGURATION;'] },
      }),
      st({
        id: 'maa-c2-norac',
        title: 'RAC can\'t help: there is no surviving node',
        explanation:
          'RAC recovery needs one surviving instance that can read the failed instance\'s redo thread on the shared storage. Here the nodes and the storage are all gone, so there is nothing left in Mumbai to recover from.',
        whyItMatters: 'RAC protects against server failure inside one site, never against losing the site.',
        highlight: [...nodes('mum'), id('mum', 'redo')],
        views: ['crsctl check cluster -all (no answer)'],
        cameraTarget: CAM.mumbai,
        travelSeconds: 1.2,
        maa: { actions: [{ type: 'tick', seconds: 3 }] },
      }),
      st({
        id: 'maa-c2-fsfo',
        condition: 'maaFsfo',
        branchLabel: 'FSFO',
        title: 'Fast-Start Failover: the observer fails over to Hyderabad',
        explanation:
          'The observer in Bangalore lost contact with the primary, while Hyderabad still sees the observer. After FastStartFailoverThreshold (30 s, compressed here) it fails over automatically: Hyderabad applies all the redo it received and opens as the new PRIMARY.',
        whyItMatters: 'No one has to be woken up: RTO drops from minutes to about the threshold.',
        highlight: [...nodes('hyd'), id('hyd', 'mrp')],
        packetPath: [id('hyd', 'srl'), id('hyd', 'mrp'), id('hyd', 'data')],
        packetLabel: 'terminal recovery',
        views: ['DGMGRL> SHOW FAST_START FAILOVER', 'V$DATABASE (DATABASE_ROLE, FS_FAILOVER_STATUS)'],
        cameraTarget: CAM.hyderabad,
        travelSeconds: 2,
        maa: { actions: [{ type: 'tick', seconds: 32 }], cmds: ['DGMGRL> SHOW CONFIGURATION;'] },
      }),
      st({
        id: 'maa-c2-manual',
        condition: 'maaManual',
        branchLabel: 'manual',
        title: 'The DBA fails over to Hyderabad',
        explanation:
          'Without an observer, nothing happens until a DBA is paged, confirms Mumbai is really lost and runs FAILOVER (about 4 minutes here). Hyderabad applies all the redo it received and opens as the new PRIMARY.',
        whyItMatters: 'Manual failover is safe but slow: most of the RTO is people, not the database.',
        highlight: [...nodes('hyd'), id('hyd', 'mrp')],
        packetPath: [id('hyd', 'srl'), id('hyd', 'mrp'), id('hyd', 'data')],
        packetLabel: 'FAILOVER TO hyd',
        views: ['DGMGRL> FAILOVER TO hyd;', 'V$DATABASE (DATABASE_ROLE)'],
        cameraTarget: CAM.hyderabad,
        travelSeconds: 2,
        maa: { actions: [{ type: 'tick', seconds: 240 }, { type: 'failover', to: 'hyd' }, { type: 'tick', seconds: 1 }], cmds: ['DGMGRL> FAILOVER TO hyd;'] },
      }),
      st({
        id: 'maa-c2-users',
        title: 'Users reconnect through Hyderabad\'s SCAN',
        explanation:
          'The crown moves to Hyderabad and the role-based services OLTP and REPORTS start there. Clients have both SCAN names in their connect string, so they reconnect to Hyderabad\'s RAC instances without any change.',
        whyItMatters: 'RPO here comes from the protection mode chosen earlier: 0 with SYNC, the last few seconds of commits with ASYNC.',
        highlight: [id('hyd', 'scan'), 'maa-clients', ...nodes('hyd')],
        packetPath: ['maa-clients', id('hyd', 'scan'), nid('hyd', 1)],
        packetLabel: 'reconnect via hyd-scan',
        packetColor: '#86efac',
        views: ['srvctl status service -db hyd', 'V$DATABASE (DATABASE_ROLE)', 'GV$SESSION'],
        cameraTarget: CAM.users,
        travelSeconds: 2,
        maa: { actions: [{ type: 'tick', seconds: 5 }], card: 'badge', cmds: ['$ srvctl status service -db hyd'] },
      }),
      // ─────────────────────────────── chapter 3 ───────────────────────────────
      st({
        id: 'maa-c3-home',
        title: 'Chapter 3 · Back home: Mumbai reinstated and switched back',
        explanation:
          'Mumbai is rebuilt. Flashback Database lets the broker REINSTATE the old primary as a standby of Hyderabad, and a planned SWITCHOVER then makes Mumbai the primary again with no data loss.',
        whyItMatters: 'Reinstate needs Flashback Database on the old primary; without it you rebuild the standby from a backup.',
        highlight: [...nodes('mum'), 'maa-wan', 'maa-fra'],
        packetPath: [id('hyd', 'tt'), 'maa-wan', id('mum', 'rfs')],
        packetLabel: 'redo, then switchover',
        views: ['DGMGRL> REINSTATE DATABASE mum;', 'DGMGRL> SWITCHOVER TO mum;'],
        cameraTarget: CAM.overview,
        travelSeconds: 2.2,
        maa: {
          actions: [
            { type: 'restoreSite', site: 'mum' },
            { type: 'tick', seconds: 25 },
            { type: 'reinstate', site: 'mum' },
            { type: 'tick', seconds: 3 },
            { type: 'switchover', to: 'mum' },
            { type: 'tick', seconds: 3 },
          ],
          cmds: ['DGMGRL> REINSTATE DATABASE mum;', 'DGMGRL> SWITCHOVER TO mum;'],
        },
      }),
      st({
        id: 'maa-c3-work',
        title: 'Normal work, with a safety net',
        explanation:
          'Before a release the DBA creates restore point BEFORE_RELEASE; flashback logging and the recycle bin are on and last night\'s RMAN backup is valid. Then the application keeps working: 340 payments and 120 new orders are committed.',
        whyItMatters: 'Every tool against human error must be in place before the mistake; none can be switched on afterwards.',
        highlight: ['maa-vault', 'maa-fra', 'maa-rman', 'maa-recyclebin'],
        packetPath: [nid('mum', 1), id('mum', 'data')],
        packetLabel: 'INSERT … COMMIT',
        views: ['V$RESTORE_POINT', 'V$DATABASE (FLASHBACK_ON)', 'V$RMAN_BACKUP_JOB_DETAILS', 'SHOW PARAMETER recyclebin'],
        cameraTarget: CAM.vault,
        travelSeconds: 1.6,
        maa: {
          actions: [
            { type: 'createRestorePoint', name: 'before_release' },
            { type: 'tick', seconds: 30 },
            { type: 'dml', table: 'PAYMENTS', rows: 340, note: 'INSERT INTO payments' },
            { type: 'tick', seconds: 30 },
            { type: 'dml', table: 'ORDERS', rows: 120, note: 'INSERT INTO orders' },
            { type: 'tick', seconds: 30 },
          ],
          cmds: ['SQL> CREATE RESTORE POINT before_release;', "SQL> SELECT flashback_on FROM v$database;"],
        },
      }),
      st({
        id: 'maa-c3-drop',
        title: 'Someone drops a table by mistake',
        explanation:
          'A developer connected to production by mistake runs DROP TABLE orders; on the primary. The drop is a normal, valid change: it goes into the redo like any other, and the redo streams to Hyderabad.',
        whyItMatters: 'To Oracle a mistake looks exactly like a legitimate change, so everything that copies changes copies it.',
        highlight: [nid('mum', 1), id('mum', 'data'), 'maa-recyclebin'],
        packetPath: [id('mum', 'tt'), 'maa-wan', id('hyd', 'rfs')],
        packetLabel: 'redo: DROP TABLE orders',
        packetColor: '#f87171',
        views: ['DBA_RECYCLEBIN', 'V$LOGMNR_CONTENTS (LogMiner)'],
        cameraTarget: CAM.wan,
        travelSeconds: 2.2,
        maa: { actions: [{ type: 'dropTable', table: 'orders' }, { type: 'tick', seconds: 0.5 }], card: 'mistake', cmds: ['SQL> DROP TABLE orders;'] },
      }),
      st({
        id: 'maa-c3-copied',
        title: 'RAC and Data Guard copied the mistake perfectly',
        explanation:
          'Both RAC instances see the same database, so ORDERS is gone on node1 and node2 at once. Redo Apply on Hyderabad applies the DROP seconds later, so the standby lost it too; only hyd2, which waits 60 minutes before applying, still has it.',
        whyItMatters: 'High availability is not a backup: RAC and Data Guard faithfully replicate logical errors.',
        highlight: [id('hyd', 'mrp'), id('hyd', 'data'), ...nodes('mum'), 'maa-hyd2'],
        packetPath: [id('hyd', 'rfs'), id('hyd', 'srl'), id('hyd', 'mrp'), id('hyd', 'data')],
        packetLabel: 'DROP applied',
        packetColor: '#f87171',
        views: ['DBA_TABLES on both sites', 'V$DATAGUARD_STATS (apply lag of hyd2 ≈ 60 min)'],
        cameraTarget: CAM.overview,
        travelSeconds: 2.2,
        maa: {
          actions: [
            { type: 'tick', seconds: 6 },
            { type: 'dml', table: 'CUSTOMERS', rows: 25, note: 'INSERT INTO customers' },
            { type: 'tick', seconds: 2 },
            { type: 'headline', text: 'RAC and Data Guard copied the mistake perfectly.', level: 'error' },
          ],
          card: 'mistake',
          cmds: ['SQL> SELECT COUNT(*) FROM orders;   -- ORA-00942: table or view does not exist (orcl1, orcl2 and hyd)'],
        },
      }),
      st({
        id: 'maa-c3-fbdrop',
        condition: 'maaFlashbackDrop',
        branchLabel: 'a) Flashback Drop',
        title: 'Recovery a) Flashback Drop from the recycle bin',
        explanation:
          'The dropped table is still in its tablespace, renamed BIN$…, so FLASHBACK TABLE orders TO BEFORE DROP renames it back in seconds. It works only if the recycle bin was on and the table was not dropped with PURGE.',
        whyItMatters: 'The fastest fix for a dropped table, with no downtime and no data loss.',
        highlight: ['maa-recyclebin', id('mum', 'data')],
        packetPath: ['maa-recyclebin', id('mum', 'data')],
        packetLabel: 'BIN$… → ORDERS',
        packetColor: '#86efac',
        views: ['USER_RECYCLEBIN', 'SHOW RECYCLEBIN'],
        cameraTarget: CAM.mumbai,
        travelSeconds: 1.6,
        maa: { actions: [{ type: 'recover', path: 'flashbackDrop' }, { type: 'tick', seconds: 5 }], card: 'paths' },
      }),
      st({
        id: 'maa-c3-fbdb',
        condition: 'maaFlashbackDb',
        branchLabel: 'b) Flashback Database',
        title: 'Recovery b) Flashback Database to the restore point',
        explanation:
          'The database is stopped, mounted and rewound with FLASHBACK DATABASE TO RESTORE POINT before_release using the flashback logs, then opened with RESETLOGS. ORDERS is back, but so is everything else: the payments, orders and customers committed after the restore point are gone.',
        whyItMatters: 'Powerful for whole-database mistakes (a bad release), but it throws away good work and needs an outage.',
        highlight: ['maa-fra', id('mum', 'data'), ...nodes('mum')],
        packetPath: ['maa-fra', id('mum', 'data')],
        packetLabel: 'rewind to BEFORE_RELEASE',
        packetColor: '#fbbf24',
        views: ['V$FLASHBACK_DATABASE_LOG', 'V$RESTORE_POINT', 'V$DATABASE (RESETLOGS_CHANGE#)'],
        cameraTarget: CAM.vault,
        travelSeconds: 2,
        maa: { actions: [{ type: 'recover', path: 'flashbackDb' }, { type: 'tick', seconds: 5 }], card: 'paths' },
      }),
      st({
        id: 'maa-c3-rman',
        condition: 'maaRman',
        branchLabel: 'c) RMAN',
        title: 'Recovery c) RMAN RECOVER TABLE to a point in time',
        explanation:
          'RMAN RECOVER TABLE (12c and later) restores the needed tablespaces from backup into a temporary auxiliary instance, recovers them to just before the drop, and imports ORDERS back with Data Pump. The rest of the database stays open and untouched.',
        whyItMatters: 'Works even with PURGE or when flashback is off, as long as valid backups and archived logs exist; it is just slower.',
        highlight: ['maa-rman', 'maa-vault', id('mum', 'data')],
        packetPath: ['maa-rman', id('mum', 'data')],
        packetLabel: 'RECOVER TABLE orders',
        packetColor: '#fbbf24',
        views: ['V$RMAN_BACKUP_JOB_DETAILS', 'RMAN> LIST BACKUP SUMMARY;'],
        cameraTarget: CAM.vault,
        travelSeconds: 2,
        maa: { actions: [{ type: 'recover', path: 'rman' }, { type: 'tick', seconds: 5 }], card: 'paths' },
      }),
      st({
        id: 'maa-c3-delayed',
        condition: 'maaDelayed',
        branchLabel: 'd) delayed standby',
        title: 'Recovery d) Copy it back from the delayed standby',
        explanation:
          'hyd2 has received the DROP but will only apply it after DelayMins = 60, so ORDERS still exists there. Stop its apply, open it read-only and pull the table back over a database link with Data Pump.',
        whyItMatters: 'A delayed standby turns Data Guard into protection against recent mistakes, at the cost of one more database.',
        highlight: ['maa-hyd2', 'maa-wan', id('mum', 'data')],
        packetPath: ['maa-hyd2', 'maa-wan', id('mum', 'data')],
        packetLabel: 'ORDERS via DB link',
        packetColor: '#5eead4',
        views: ['V$DATAGUARD_STATS (apply lag)', 'DGMGRL> SHOW DATABASE hyd2 DelayMins'],
        cameraTarget: CAM.hyd2,
        travelSeconds: 2.4,
        maa: { actions: [{ type: 'recover', path: 'delayed' }, { type: 'tick', seconds: 5 }], card: 'paths' },
      }),
      st({
        id: 'maa-c3-badge',
        title: 'Who saved you? Flashback / RMAN',
        explanation:
          'ORDERS is back on the primary, and the redo of the recovery brought it back on Hyderabad too. Compare the paths: Flashback Drop is instant, Flashback Database loses later work, RMAN is slow but always there, and a delayed standby misses the most recent rows.',
        whyItMatters: 'Against human error the heroes are the recovery tools, not the availability features.',
        highlight: ['maa-vault', 'maa-recyclebin', 'maa-fra', 'maa-rman', 'maa-hyd2'],
        views: ['DBA_TABLES', 'V$RESTORE_POINT'],
        cameraTarget: CAM.overview,
        maa: { actions: [{ type: 'tick', seconds: 2 }], card: 'badge' },
      }),
      // ─────────────────────────────── summary ───────────────────────────────
      st({
        id: 'maa-summary',
        title: 'Summary · The MAA matrix',
        explanation:
          'Each technology protects against a different kind of failure, so a complete HA/DR design combines them. Click a cell for the reason or to replay its chapter, compare the MAA tiers, then take the Challenge.',
        whyItMatters: 'In design reviews and interviews the question is always "what happens if…?": the matrix is the answer.',
        highlight: [...nodes('mum'), ...nodes('hyd'), 'maa-vault'],
        views: ['Oracle MAA reference architectures (Bronze, Silver, Gold, Platinum)'],
        cameraTarget: CAM.overview,
        maa: { card: 'matrix' },
      }),
    ],
  },
]
