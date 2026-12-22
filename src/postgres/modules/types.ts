import type {
  BlockState,
  CameraTarget,
  Connection,
  OracleBridge,
  OracleComponent,
  Scenario,
  ScenarioStep,
  SimulationOptions,
  Vec3,
  VersionTag,
  WorldInit,
} from '../types'

/**
 * A learning module (Oracle, PostgreSQL...) is a data pack. The shell, the 3D
 * scene, the side panel and the pages read everything from the active pack, so
 * adding a module means adding data, not components.
 */
export type ModuleId = 'oracle' | 'postgres'

/** Pages a module can show in the top bar. */
export type ModuleView = 'explorer' | 'learning-path' | 'compare' | 'glossary' | 'labs' | 'troubleshoot'

export interface LayerLabelDef {
  position: Vec3
  title: string
  sub?: string
  color: string
  /** 'note' = small right-aligned annotation (e.g. "Online redo log groups →"). */
  kind?: 'layer' | 'note'
}

export interface OptionDef {
  key: string
  label: string
  title: string
}

export interface HudCounterDef {
  key: string
  label: string
  /** Tailwind text colour class for the value. */
  className?: string
  /** Value pulses when it changes (e.g. LSN). */
  pulse?: boolean
}

export interface HudBufferDef {
  stateKey: string
  label: string
  states: Partial<Record<BlockState, { text: string; color: string }>>
}

export interface QuizQuestion {
  id: string
  question: string
  options: string[]
  /** Index of the correct option. */
  answer: number
  explanation: string
  /** Component that glows in 3D when the learner picks a wrong answer. */
  hint: string
}

export interface GlossaryTerm {
  term: string
  category: string
  definition: string
  componentId?: string
  aka?: string[]
  since?: VersionTag
  /** Closest Oracle term, shown as "Oracle: ...". */
  oracle?: string
}

export interface LearningLevel {
  id: string
  title: string
  description: string
  scenarioIds: string[]
  /** Hands-on labs that belong to this level (PostgreSQL). */
  labIds?: string[]
  /** Troubleshooting cases that practise this level (PostgreSQL). */
  caseIds?: string[]
  /** Shown when the level's content arrives in a later release. */
  comingSoon?: string
}

/** A hands-on lab: the card on the Labs page. The lab's own texts live in its data file. */
export interface LabInfo {
  id: string
  title: string
  summary: string
  since?: VersionTag
}

export interface ComparisonSide {
  title: string
  color: string
  summary: string
  watch?: { scenarioId: string; options: Partial<SimulationOptions>; label: string }
}

export interface Comparison {
  id: string
  title: string
  left: ComparisonSide
  right: ComparisonSide
  rows: { aspect: string; left: string; right: string }[]
  takeaway: string
}

export type ParseResult =
  | { kind: 'empty' }
  | { kind: 'ok'; scenarioId: string; statementType: string; sql: string; tip?: string }
  | { kind: 'unsupported'; statementType?: string; message: string }

/** An 8 KB heap page, for the page inspector. Field names follow PageHeaderData / HeapTupleHeaderData. */
export interface HeapPage {
  /** Component id of the relation file this page belongs to. */
  fileId: string
  relation: string
  /** Path of the file under PGDATA, e.g. base/16384/16385. */
  path: string
  block: number
  header: {
    pd_lsn: string
    pd_checksum: number
    pd_flags: number
    pd_lower: number
    pd_upper: number
    pd_special: number
    pd_pagesize_version: number
    pd_prune_xid: number
  }
  linePointers: { lp: number; lp_off: number; lp_len: number; lp_flags: 'LP_UNUSED' | 'LP_NORMAL' | 'LP_REDIRECT' | 'LP_DEAD' }[]
  /** One tuple per LP_NORMAL line pointer. LP_UNUSED, LP_DEAD and LP_REDIRECT have none. */
  tuples: HeapTuple[]
  /** Column names for the tuple data. */
  columns: string[]
  /** What moment this version of the page shows, e.g. "After the INSERT, before COMMIT". */
  stateNote?: string
}

export type InfomaskFlag =
  | 'HEAP_HASNULL'
  | 'HEAP_HASVARWIDTH'
  | 'HEAP_XMAX_LOCK_ONLY'
  | 'HEAP_XMAX_EXCL_LOCK'
  | 'HEAP_XMIN_COMMITTED'
  | 'HEAP_XMIN_INVALID'
  | 'HEAP_XMAX_COMMITTED'
  | 'HEAP_XMAX_INVALID'
  | 'HEAP_XMAX_IS_MULTI'
  | 'HEAP_UPDATED'

export type Infomask2Flag = 'HEAP_KEYS_UPDATED' | 'HEAP_HOT_UPDATED' | 'HEAP_ONLY_TUPLE'

export interface HeapTuple {
  lp: number
  t_xmin: number
  t_xmax: number
  t_cid?: number
  /** '(block,lp)' of the newest version of this row. */
  t_ctid: string
  infomask: InfomaskFlag[]
  infomask2: Infomask2Flag[]
  values: Record<string, string>
  /** Plain-language status shown next to the tuple. */
  note?: string
}

/** Explanations shown when a page or tuple field is clicked. */
export interface FieldHelp {
  name: string
  size?: string
  text: string
  since?: VersionTag
}

export interface ModuleText {
  /** Small line above the landing title. */
  landingKicker: string
  landingTitle: string
  landingBody: string
  landingBullets: string[]
  sceneAria: string
  diagramAria: string
  scenarioHint: string
  inspectHint: string
  parametersTitle: string
  glossaryIntro: string
  glossarySearchPlaceholder: string
  learningPathIntro: string
  /** Labs page intro (modules with labs). */
  labsIntro?: string
  compareIntro?: string
  playgroundIntro: string
  playgroundPlaceholder: string
  playgroundResultNote: string
}

export interface ModulePack {
  id: ModuleId
  /** Name in the top bar, e.g. "Oracle Architecture Explorer". */
  title: string
  /** Short name for the module switcher. */
  shortName: string
  /** Prefix of the URL hash: '' for Oracle (#explorer), '/postgres' for PostgreSQL (#/postgres/explorer). */
  hashPrefix: string
  pages: ModuleView[]

  components: OracleComponent[]
  componentById: Record<string, OracleComponent>
  connections: Connection[]
  scenarios: Scenario[]
  /** Scenario selected when the module opens (defaults to the first one). */
  defaultScenarioId?: string
  scenarioById: Record<string, Scenario>
  resolveSteps: (scenario: Scenario, options: SimulationOptions) => ScenarioStep[]
  optionsUsedBy: (scenario: Scenario) => string[]
  options: OptionDef[]
  defaultOptions: SimulationOptions
  initWorld: WorldInit

  defaultCamera: CameraTarget
  /** Y of the floor grid under the scene. */
  floorY: number
  layerLabels: LayerLabelDef[]
  /** Layer id → label for the side panel badges. */
  layerNames: Record<string, string>
  legend: { label: string; color: string }[]

  /** 'oracle' keeps the original Oracle HUD; otherwise counters + buffer states. */
  hud: 'oracle' | { title?: string; counters: HudCounterDef[]; buffers: HudBufferDef[] }

  quizzes: Record<string, QuizQuestion[]>
  passScore: number
  glossary: GlossaryTerm[]
  learningPath: LearningLevel[]
  comparisons: Comparison[]

  sql: { prompt: string; classify: (input: string) => ParseResult; examples: string[] }
  text: ModuleText

  /** Page inspector data (PostgreSQL). */
  pages8k?: Record<string, HeapPage>
  pageFieldHelp?: FieldHelp[]
  tupleFieldHelp?: FieldHelp[]
  infomaskHelp?: Record<string, string>
  infomaskBits?: Record<string, string>
  forkHelp?: { id: string; name: string; text: string }[]
  /** "Coming from Oracle?" for a whole page (glossary, learning path...). */
  pageBridges?: Partial<Record<ModuleView, OracleBridge>>
  /**
   * Optional hand-made layout for the 2D view. Without it the 2D view projects
   * the 3D positions (what Oracle does). Wide scenes read better with their own.
   */
  layout2d?: Layout2D
  /** Hands-on labs (Labs page). */
  labs?: LabInfo[]
}

/** Flat 2D placement for one component (world units, z ignored). */
export interface Node2DPlacement {
  position: Vec3
  size?: Vec3
  /** Moves the label by this many SVG pixels [dx, dy]. */
  labelNudge?: [number, number]
}

export interface Layout2D {
  /** Extra empty space above the drawing (SVG pixels), so overlays do not cover it. */
  padTop?: number
  /** Extra empty space below the drawing (SVG pixels), for the caption. */
  padBottom?: number
  nodes: Record<string, Node2DPlacement>
}
