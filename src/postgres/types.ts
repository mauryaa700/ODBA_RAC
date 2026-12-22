/** Shared types for the Oracle Architecture Explorer. */

export type Vec3 = [number, number, number]

/**
 * Vertical layers of the scene, top to bottom. Oracle uses client / instance / storage;
 * other modules define their own layer ids in their ModulePack.
 */
export type Layer = string

/** Colour families: memory = blue, processes = orange, files = green, client = purple. */
export type ColorFamily = 'memory' | 'process' | 'file' | 'client' | 'container'

/** Which 3D primitive is used to draw a component. */
export type ComponentShape =
  | 'laptop' // user process
  | 'tower' // listener
  | 'capsule' // server process
  | 'sphere' // background process
  | 'box' // memory area
  | 'ring' // redo log buffer (circular buffer)
  | 'grid' // database buffer cache (instanced blocks)
  | 'platform' // SGA / shared pool container plate
  | 'glass' // the Oracle instance glass box
  | 'cylinder' // a single disk file
  | 'cylinders' // a group of disk files

export interface InitParameter {
  name: string
  description: string
  example?: string
  /** PostgreSQL: default value and pg_settings.context (when a change takes effect). */
  default?: string
  context?: 'internal' | 'postmaster' | 'sighup' | 'superuser-backend' | 'backend' | 'superuser' | 'user'
  since?: VersionTag
}

export interface InterviewQuestion {
  question: string
  answer: string
}

export interface OracleComponent {
  id: string
  name: string
  /** Short name used for the floating 3D label (defaults to name). */
  shortName?: string
  layer: Layer
  family: ColorFamily
  shape: ComponentShape
  /** World position of the component's centre. */
  position: Vec3
  /** Size of the shape (meaning depends on the shape). */
  size: Vec3
  /** Hex colour of the component. */
  color: string
  /** One-paragraph explanation of the component's purpose. */
  description: string
  /** What the component contains / key facts. */
  details: string[]
  /** Related initialization parameters. */
  parameters: InitParameter[]
  /** Components this one interacts with. */
  relatedIds: string[]
  interviewQuestion?: InterviewQuestion
  /** Offset of the floating label from the component position. */
  labelOffset?: Vec3
  /** Only shown when this simulation option is on (and the scenario uses it). */
  visibleWhen?: string
  /** For online redo log groups: the group number (shows a CURRENT badge). */
  redoGroup?: number
  /** Containers can't be clicked through their mesh (only their label / plate). */
  isContainer?: boolean

  // ── Optional fields used by the PostgreSQL module (Oracle data does not need them) ──
  /** Plain-language first paragraph, shown before the technical description. */
  plain?: string
  /** "DBA view": real catalog SQL, views, settings and wait events. */
  dba?: DbaSnippet[]
  /** Version label, e.g. { since: 18 } renders "PG 18+". */
  since?: VersionTag
  /** "Coming from Oracle?" mapping. */
  oracle?: OracleBridge
  /** Value shown in pg_stat_activity.backend_type for this process. */
  backendType?: string
  /** Clicking opens the 8 KB page inspector for this relation file. */
  drillDown?: 'page'
  /** For 'grid' components: which buffer grid this is (layout + world-state key). */
  grid?: GridConfig
  /** Reviewer note: something to double-check against the docs. */
  verify?: string
}

/** Version label for PostgreSQL features. */
export interface VersionTag {
  since: number
  until?: number
  note?: string
}

/** The collapsible "Coming from Oracle?" panel. */
export interface OracleBridge {
  /** The Oracle concept, e.g. "Undo tablespace". */
  oracle: string
  /** The PostgreSQL equivalent, e.g. "No undo: old row versions stay in the heap". */
  postgres: string
  explanation: string
  gotchas?: string[]
}

/** Real SQL a DBA would run, with the views / settings / wait events it touches. */
export interface DbaSnippet {
  title: string
  sql: string
  note?: string
  views?: string[]
  settings?: string[]
  waitEvents?: string[]
  since?: VersionTag
}

/** Layout of an instanced buffer grid (Oracle buffer cache, PostgreSQL shared_buffers, OS page cache). */
export interface GridConfig {
  /** Key into the world state's `buffers` map. */
  stateKey: string
  center: Vec3
  cols: number
  rows: number
  levels: number
  blockSize: number
  pitch: number
  /** Index of the block the scenario follows. */
  targetBlock: number
  /** Colours: clean buffers and the glow of the followed block. */
  baseColor?: string
  emissive?: string
}

export interface Connection {
  id: string
  from: string
  to: string
  /** How high the curve bows between the two points. */
  arc?: number
  /** Only drawn while a packet travels along it (keeps the idle view clean). */
  hiddenUntilUsed?: boolean
}

export interface CameraTarget {
  position: Vec3
  lookAt: Vec3
}

/**
 * Simulation switches that decide which branch of a scenario is played.
 * Oracle uses cacheHit / softParse / archivelog / sharedServer; each module
 * declares its own switches (see ModulePack.options).
 */
export type SimulationOptions = Record<string, boolean>

/**
 * Oracle: 'cacheHit' | 'cacheMiss' | 'softParse' | 'hardParse' | 'archivelog' | 'noarchivelog' | 'sharedServer' | 'dedicatedServer'.
 * PostgreSQL: an option key, '!key', or several joined with '&' (e.g. '!bufferHit&osCacheHit').
 */
export type StepCondition = string

/**
 * State of the scenario's target block in the buffer cache:
 * absent (not cached), present (clean, cached), loaded / hit (just read: green),
 * dirty (modified, not yet written: red), written (written by DBWn: clean again).
 */
export type BlockState = 'absent' | 'present' | 'loaded' | 'hit' | 'dirty' | 'written'

/** World state a step changes. Effects accumulate as the scenario plays. */
export interface StepEffects {
  block?: BlockState
  /** System Change Number shown in the HUD. */
  scn?: number
  /** Which online redo log group (1, 2 or 3) is CURRENT. */
  currentRedoGroup?: number
  /** Log sequence number of the current group (HUD). */
  logSequence?: number
  /** Instance status shown in the HUD (e.g. SHUTDOWN, NOMOUNT, MOUNTED, OPEN, CRASHED). */
  instanceStatus?: string
  /** Components that vanish (e.g. SGA lost in a crash) / come back. */
  hide?: string[]
  show?: string[]
  /** Files that are closed (dimmed) / opened by the instance. */
  close?: string[]
  open?: string[]
  /** Components that flash red / stop flashing. */
  alert?: string[]
  clearAlert?: string[]
  /** State of the followed block in named buffer grids, e.g. { shared: 'loaded', oscache: 'hit' }. */
  buffers?: Record<string, BlockState>
  /** HUD counters, e.g. { lsn: '0/3000148', backends: 7 }. */
  counters?: Record<string, number | string>
  /** Open the 8 KB page inspector (or close it with null). */
  zoom?: PageZoom | null
}

/** Which page / tuple the page inspector shows. */
export interface PageZoom {
  /** Component id of the relation file. */
  fileId: string
  /** Line pointer of the tuple to open, if any. */
  lp?: number
  /** Which version of the page to show (key in the module's pages8k). Defaults to fileId. */
  pageId?: string
}

/** Live state derived from a scenario's initial state + the effects of played steps. */
export interface ScenarioWorldState {
  block: BlockState
  scn?: number
  currentRedoGroup?: number
  logSequence?: number
  instanceStatus?: string
  /** Ids of components that are currently gone. */
  absent: string[]
  /** Ids of files that are currently closed. */
  closed: string[]
  /** Ids of components flashing red. */
  alert: string[]
  /** Followed block per buffer grid. */
  buffers: Record<string, BlockState>
  /** HUD counters. */
  counters: Record<string, number | string>
  /** Page inspector requested by the current step. */
  zoom: PageZoom | null
  /** Current version of each relation file's page (fileId → key in pages8k), as the scenario changes it. */
  pages: Record<string, string>
}

export interface ResultTable {
  columns: string[]
  rows: string[][]
}

export interface ScenarioStep {
  id: string
  title: string
  explanation: string
  /** Extra bullet points shown under the explanation. */
  notes?: string[]
  /** Components that pulse during this step (everything else dims to 30%). */
  highlight: string[]
  /** Ordered list of component ids the data packet travels through. */
  packetPath: string[]
  packetLabel: string
  /** 'sphere' for messages, 'cube' for a data block. */
  packetShape?: 'sphere' | 'cube'
  /** Packet colour (defaults to white-cyan). */
  packetColor?: string
  cameraTarget: CameraTarget
  /** Only play this step when the condition matches the simulation options. */
  condition?: StepCondition
  /** Label shown on the timeline when the step is a branch. */
  branchLabel?: string
  /** Changes to the world state (block colour, SCN, current redo group). */
  effects?: StepEffects
  /** Make the packet start/end on the scenario's target block instead of the cache centre. */
  targetBlock?: boolean
  /** "Why this matters" note shown under the explanation. */
  whyItMatters?: string
  /** Show the query result table in the side panel. */
  showResult?: boolean
  /** Short caption (about 100 characters) for the on-screen captions. Falls back to the title. */
  caption?: string
  /** PostgreSQL module: real catalog SQL for this step. */
  dba?: DbaSnippet[]
  since?: VersionTag
  oracle?: OracleBridge
  verify?: string
}

export interface Scenario {
  id: string
  title: string
  summary: string
  sqlExample: string
  result?: ResultTable
  /** World state before step 1 (e.g. the block is already dirty for COMMIT). */
  initialState?: Partial<ScenarioWorldState>
  steps: ScenarioStep[]
  /** PostgreSQL module: version label and Oracle mapping for the whole walkthrough. */
  since?: VersionTag
  oracle?: OracleBridge
}

/** The world state a module starts from, before any scenario step (e.g. block cached when cacheHit is on). */
export type WorldInit = (scenario: Scenario, options: SimulationOptions) => Partial<ScenarioWorldState>
