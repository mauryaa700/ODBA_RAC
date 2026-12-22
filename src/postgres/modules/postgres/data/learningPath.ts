import type { LearningLevel } from '../../types'

/** The nine-level path: walkthroughs, then labs, then cases. `comingSoon` says what a level still waits for. */
export const learningPath: LearningLevel[] = [
  {
    id: 'foundation',
    title: 'Foundation',
    description: 'How a PostgreSQL server is built and how a session starts: postmaster, backends, shared memory and PGDATA.',
    scenarioIds: ['pg-connect', 'pg-startup'],
  },
  {
    id: 'core',
    title: 'Core walkthroughs',
    description: 'What really happens for SELECT, INSERT, UPDATE, DELETE and COMMIT, page by page.',
    scenarioIds: ['pg-select', 'pg-insert', 'pg-update', 'pg-delete', 'pg-commit'],
  },
  { id: 'mvcc', title: 'MVCC & Vacuum', description: 'Row versions, snapshots, isolation levels, bloat, VACUUM and freezing.', scenarioIds: ['pg-vacuum'], labIds: ['mvcc', 'bloat', 'wraparound'], caseIds: ['bloated-orders', 'vacuum-cannot-clean', 'must-be-vacuumed'] },
  { id: 'locking', title: 'Locking', description: 'Row locks in tuple headers, the eight table lock modes, lock queues and deadlocks.', scenarioIds: [], labIds: ['locks'], caseIds: ['deploy-outage'] },
  { id: 'wal', title: 'WAL & Recovery', description: 'LSNs, checkpoints, full-page writes and crash recovery without an undo phase.', scenarioIds: ['pg-checkpoint', 'pg-recovery'], labIds: ['wal'], caseIds: ['import-latency'] },
  { id: 'replication', title: 'Replication & HA', description: 'Streaming replication, replication slots, hot standby and logical replication.', scenarioIds: ['pg-replication'], caseIds: ['pg-wal-full'] },
  { id: 'backup', title: 'Backup', description: 'Base backups, WAL archiving and point-in-time recovery.', scenarioIds: [], comingSoon: 'A backup and point-in-time recovery lab is planned. Until then, the WAL walkthroughs and the WAL Lab cover the parts it builds on.' },
  { id: 'planner', title: 'Planner', description: 'Statistics, costs, EXPLAIN (ANALYZE, BUFFERS) and why plans go wrong.', scenarioIds: [], caseIds: ['slow-customer-page', 'report-after-load'], comingSoon: 'A planner lab is planned. The two cases below already practise reading EXPLAIN.' },
  { id: 'troubleshooting', title: 'Troubleshooting', description: 'Nine scored cases with a simulated psql console: bloat, wraparound, lock pile-ups, full disks and more.', scenarioIds: [], caseIds: ['too-many-clients', 'bloated-orders', 'slow-customer-page', 'vacuum-cannot-clean', 'deploy-outage', 'import-latency', 'pg-wal-full', 'report-after-load', 'must-be-vacuumed'] },
]

/** A walkthrough counts as mastered when it was played to the end and its quiz scored 4/5 or better. */
export const PASS_SCORE = 4
