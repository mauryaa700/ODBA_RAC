import type { ModulePack } from '../types'
import { componentById, components, connections } from './data/components'
import { glossary } from './data/glossary'
import { COLORS, DEFAULT_CAMERA, LAYER_Y } from './data/layout'
import { LAYOUT_2D } from './data/layout2d'
import { learningPath, PASS_SCORE } from './data/learningPath'
import { forkHelp, INFOMASK_BITS, INFOMASK_HELP, pageFieldHelp, pages8k, tupleFieldHelp } from './data/page'
import { quizzes } from './data/quizzes'
import { optionsUsedBy, resolveSteps, scenarioById, scenarios } from './data/scenarios'
import { bloatInfo } from './data/labs/bloat'
import { mvccInfo } from './data/labs/mvcc'
import { wrapInfo } from './data/labs/wraparound'
import { lockInfo } from './data/labs/locks'
import { walInfo } from './data/labs/wal'
import { classifySql, PLAYGROUND_EXAMPLES } from './sqlParser'

const quizCount = Object.values(quizzes).reduce((n, q) => n + q.length, 0)

/** PostgreSQL 19 module. All texts live in ./data; this file only wires them together. */
export const postgresModule: ModulePack = {
  id: 'postgres',
  title: 'PostgreSQL Architecture Explorer',
  shortName: 'PostgreSQL',
  hashPrefix: '/postgres',
  pages: ['explorer', 'labs', 'troubleshoot', 'learning-path', 'glossary'],
  labs: [mvccInfo, bloatInfo, wrapInfo, lockInfo, walInfo],

  components,
  componentById,
  connections,
  scenarios,
  // The connection walkthrough starts without a backend, so open on SELECT for a complete scene.
  defaultScenarioId: 'pg-select',
  scenarioById,
  resolveSteps,
  optionsUsedBy,
  options: [
    {
      key: 'bufferHit',
      label: 'Simulate: page already in shared_buffers',
      title: 'On: buffer hit, no read at all. Off: the page has to be read through the operating system.',
    },
    {
      key: 'osCacheHit',
      label: 'Simulate: page in the OS page cache',
      title: 'Only matters on a buffer miss. On: the kernel serves the read from memory. Off: a real disk read.',
    },
    {
      key: 'firstChange',
      label: 'Simulate: first change to page 7 since the last checkpoint',
      title: 'On: full_page_writes puts a copy of the whole page into WAL. Off: only the small change record.',
    },
    {
      key: 'notHot',
      label: 'Simulate: status is indexed (no HOT)',
      title: 'On: an index on status means the new version needs new index entries. Off: a HOT update.',
    },
    {
      key: 'asyncCommit',
      label: 'Simulate: synchronous_commit = off',
      title: 'On: COMMIT returns before the WAL is flushed; the WAL writer flushes it shortly after. Off: COMMIT waits for the flush.',
    },
    {
      key: 'immediateStop',
      label: 'Simulate: pg_ctl stop -m immediate',
      title: 'On: no shutdown checkpoint, the next start runs crash recovery. Off: the default fast shutdown.',
    },
    {
      key: 'syncStandby',
      label: 'Simulate: synchronous standby',
      title: 'On: synchronous_standby_names is set, so COMMIT waits for the standby. Off: asynchronous replication.',
    },
    {
      key: 'oldSnapshot',
      label: 'Simulate: an old transaction is still open',
      title: 'On: a session opened a transaction before the deletes and is still idle in it, so VACUUM cannot remove the dead rows.',
    },
  ],
  defaultOptions: { bufferHit: false, osCacheHit: false, firstChange: false, notHot: false, asyncCommit: false, immediateStop: false, syncStandby: false, oldSnapshot: false },
  initWorld: (_scenario, options) => ({
    buffers: {
      shared: options.bufferHit ? 'present' : 'absent',
      oscache: options.osCacheHit ? 'present' : 'absent',
    },
  }),

  defaultCamera: DEFAULT_CAMERA,
  floorY: LAYER_Y.storage - 1.4,
  layerLabels: [
    { position: [12.5, LAYER_Y.client + 1.6, 1], title: 'Connections', sub: 'Client · postmaster · backend + its private memory', color: COLORS.client },
    { position: [12.5, LAYER_Y.server + 4.2, -5.5], title: 'PostgreSQL server', sub: 'Shared memory + background processes', color: COLORS.memory },
    { position: [12.5, LAYER_Y.oscache - 0.6, -3.5], title: 'Operating system', sub: 'OS page cache (second cache layer)', color: COLORS.os },
    { position: [12.5, LAYER_Y.storage + 0.6, -4.5], title: 'Disk: PGDATA', sub: 'base/ · global/ · pg_wal/ · pg_xact/ · pg_tblspc/', color: COLORS.file },
  ],
  layerNames: { client: 'Connection layer', server: 'Server (shared memory + processes)', oscache: 'Operating system', storage: 'Disk (PGDATA)' },
  legend: [
    { label: 'Memory', color: COLORS.memory },
    { label: 'Processes', color: COLORS.process },
    { label: 'OS cache', color: COLORS.os },
    { label: 'Files', color: COLORS.file },
    { label: 'Client', color: COLORS.client },
  ],
  hud: {
    title: 'Live state',
    counters: [
      { key: 'clusterState', label: 'Cluster state', className: 'text-emerald-300' },
      { key: 'connections', label: 'Connections', className: 'text-yellow-300', pulse: true },
      { key: 'xid', label: 'Transaction', className: 'text-amber-200', pulse: true },
      { key: 'lsn', label: 'WAL insert LSN', className: 'text-sky-300', pulse: true },
      { key: 'flushLsn', label: 'WAL flushed to', className: 'text-sky-200', pulse: true },
      { key: 'redoLsn', label: 'REDO point', className: 'text-violet-300', pulse: true },
      { key: 'standbyLsn', label: 'Standby replay', className: 'text-teal-300', pulse: true },
      { key: 'deadTuples', label: 'orders dead rows', className: 'text-rose-300', pulse: true },
    ],
    buffers: [
      {
        stateKey: 'shared',
        label: 'orders page 7 · shared_buffers',
        states: {
          absent: { text: 'not cached', color: '#64748b' },
          present: { text: 'cached', color: '#4f9dff' },
          loaded: { text: 'just read in', color: '#35d07f' },
          hit: { text: 'buffer hit', color: '#35d07f' },
          dirty: { text: 'DIRTY', color: '#ff3b4e' },
          written: { text: 'clean (written)', color: '#4f9dff' },
        },
      },
      {
        stateKey: 'oscache',
        label: 'orders page 7 · OS page cache',
        states: {
          absent: { text: 'not cached', color: '#64748b' },
          present: { text: 'cached by the kernel', color: '#2dd4bf' },
          loaded: { text: 'read from disk', color: '#35d07f' },
          hit: { text: 'OS cache hit', color: '#35d07f' },
        },
      },
    ],
  },

  quizzes,
  passScore: PASS_SCORE,
  glossary,
  learningPath,
  comparisons: [],

  sql: { prompt: 'appdb=>', classify: classifySql, examples: PLAYGROUND_EXAMPLES },
  text: {
    landingKicker: 'For PostgreSQL DBAs, including those coming from Oracle',
    landingTitle: 'See how PostgreSQL 19 really works',
    landingBody:
      'Rotate the server, click any process, memory area or file to learn what it does, and open a real 8 KB page down to the xmin and xmax of each row. Follow eleven walkthroughs, from startup and connections through SELECT, INSERT, UPDATE, DELETE and COMMIT to checkpoints, crash recovery, streaming replication and VACUUM. Every screen maps the idea to its Oracle equivalent.',
    landingBullets: [
      `${scenarios.length} step-by-step walkthroughs`,
      '8 KB page and tuple header explorer',
      `${quizCount} quiz questions`,
      `${glossary.length}-term glossary with Oracle equivalents`,
    ],
    sceneAria: 'Interactive 3D model of the PostgreSQL server architecture',
    diagramAria: 'PostgreSQL architecture diagram. Each part is a button: press Enter to read about it.',
    scenarioHint: 'use the switches under the 3D view (when the walkthrough has them) to try its other branches.',
    inspectHint:
      'Click any part in the 3D view (or its label) for a plain-language explanation, the related settings, the catalog views a DBA would query, and how it maps to Oracle. Click the orders table file to open one of its 8 KB pages.',
    parametersTitle: 'Related settings (GUCs)',
    glossarySearchPlaceholder: 'Search terms, e.g. xmin, WAL, autovacuum…',
    glossaryIntro: '{count} PostgreSQL terms in plain language, each with its closest Oracle equivalent. Search, filter by category, and jump to the part in 3D.',
    learningPathIntro:
      'Nine levels, from the foundation to troubleshooting. A walkthrough is mastered when you have played it to the end and scored at least 4 out of 5 in its quiz. Levels marked "coming" arrive in later releases. Your progress is saved in this browser.',
    labsIntro:
      'Hands-on simulators. Run statements yourself and watch what PostgreSQL does underneath: row versions, snapshots, dead rows, autovacuum, freezing, locks and WAL. Each lab has challenges to solve and shows the catalog views a DBA would query.',
    playgroundIntro: 'Type a statement (SELECT, INSERT, UPDATE, DELETE, COMMIT, VACUUM, CHECKPOINT) or a psql or pg_ctl command, and watch PostgreSQL run it.',
    playgroundPlaceholder: 'SELECT * FROM orders WHERE order_id = 42;',
    playgroundResultNote: 'The animation uses the example orders table; your statement follows the same path.',
  },

  pages8k,
  pageFieldHelp,
  tupleFieldHelp,
  infomaskHelp: INFOMASK_HELP,
  infomaskBits: INFOMASK_BITS,
  forkHelp,
  layout2d: LAYOUT_2D,
  pageBridges: {
    labs: {
      oracle: 'Undo, read consistency and segment space',
      postgres: 'Row versions in the heap, snapshots and VACUUM',
      explanation:
        'These labs cover the part of PostgreSQL that differs most from Oracle. Oracle keeps old data in undo and cleans it up automatically; PostgreSQL keeps old row versions in the table and relies on VACUUM. Most production surprises for Oracle DBAs (bloat, long-running transactions, wraparound) come from this one difference.',
    },
    'learning-path': {
      oracle: 'Oracle DBA skills',
      postgres: 'What carries over, and what is new',
      explanation:
        'Most of what you know carries over: buffer caches, redo, checkpoints, locks, optimiser statistics. The biggest new ideas are MVCC in the heap (no undo, so VACUUM is essential), process-per-connection (so poolers matter), and the OS page cache as a second cache layer.',
      gotchas: ['Start with Foundation even if you are experienced: the PostgreSQL words for familiar things (cluster, relation, tuple, GUC) differ.'],
    },
  },
}
