import { create } from 'zustand'
import { packetState } from '../animation/packetState'
import { useProgressStore } from './useProgressStore'
import { detectRenderMode, saveRenderMode, type RenderMode } from '../lib/renderMode'
import { getModule, routeFromPath } from '../modules/active'
import type { ModuleId, ModuleView } from '../modules/types'
import type { CameraTarget, PageZoom, ScenarioStep, ScenarioWorldState, SimulationOptions } from '../types'

/** A request for the camera rig to fly somewhere. `nonce` makes repeated requests fire. */
export interface CameraRequest {
  kind: 'component' | 'target' | 'reset'
  componentId?: string
  target?: CameraTarget
  nonce: number
}

interface ExplorerState {
  /** Which learning module is shown (Oracle, PostgreSQL...). */
  moduleId: ModuleId

  // selection
  selectedId: string | null
  hoveredId: string | null

  // scenario playback
  scenarioId: string
  /** -1 = scenario not started (overview). */
  stepIndex: number
  isPlaying: boolean
  speed: number
  options: SimulationOptions
  autoFollow: boolean
  /** Ids that are "active" in the current step; null when no step is running. */
  activeIds: string[] | null

  // ui
  panelOpen: boolean
  cameraRequest: CameraRequest | null
  /** Which page is shown. */
  view: View
  /** Open lab on the Labs page (null = the list of labs). */
  labId: string | null
  /** Open case on the Troubleshoot page (null = the list of cases). */
  caseId: string | null
  /** SQL typed in the playground (shown instead of the scenario's example). */
  customSql: string | null
  /** Quiz panel open for the current scenario. */
  quizOpen: boolean
  /** Component glowing as a quiz hint. */
  hintId: string | null
  /** 3D scene or 2D SVG diagram. */
  renderMode: RenderMode
  /** Why 2D was chosen automatically (shown once to the learner). */
  renderModeReason: string | null
  /** Show captions over the diagram. */
  captions: boolean
  /** 8 KB page inspector opened by the learner (file id + optional tuple), independent of the scenario. */
  inspect: PageZoom | null

  // actions
  select: (id: string | null) => void
  setHovered: (id: string | null) => void
  setScenario: (id: string) => void
  goToStep: (index: number) => void
  next: () => void
  prev: () => void
  play: () => void
  pause: () => void
  reset: () => void
  setSpeed: (speed: number) => void
  setOption: (key: string, value: boolean) => void
  setAutoFollow: (value: boolean) => void
  togglePanel: () => void
  resetCamera: () => void
  setView: (view: View) => void
  openLab: (id: string | null) => void
  openCase: (id: string | null) => void
  /** Go to the explorer and open a scenario, optionally with switches set, custom SQL and autoplay. */
  openScenario: (id: string, opts?: { options?: Partial<SimulationOptions>; sql?: string | null; play?: boolean }) => void
  setQuizOpen: (open: boolean) => void
  showHint: (id: string | null) => void
  setRenderMode: (mode: RenderMode, reason?: string | null, remember?: boolean) => void
  setCaptions: (on: boolean) => void
  /** Switch module (resets the scenario) and go to one of its pages. */
  setModule: (id: ModuleId, view?: View) => void
  /** Open / close the 8 KB page inspector. */
  setInspect: (target: PageZoom | null) => void
}

export type View = 'home' | ModuleView

let nonce = 0
const nextNonce = () => ++nonce

/** The steps of the current scenario after branch resolution. */
export function getActiveSteps(state: Pick<ExplorerState, 'scenarioId' | 'options'>): ScenarioStep[] {
  const m = getModule()
  const scenario = m.scenarioById[state.scenarioId]
  return scenario ? m.resolveSteps(scenario, state.options) : []
}

export function getCurrentStep(state: Pick<ExplorerState, 'scenarioId' | 'options' | 'stepIndex'>): ScenarioStep | null {
  if (state.stepIndex < 0) return null
  return getActiveSteps(state)[state.stepIndex] ?? null
}

/**
 * World state (block colour, SCN, current redo group...) = the scenario's
 * initial state + the effects of every step played so far, including the current one.
 */
export function getWorldState(state: Pick<ExplorerState, 'scenarioId' | 'options' | 'stepIndex'>): ScenarioWorldState {
  const m = getModule()
  const key = `${m.id}|${state.scenarioId}|${state.stepIndex}|${JSON.stringify(state.options)}`
  if (key === worldCache.key && worldCache.value) return worldCache.value
  const scenario = m.scenarioById[state.scenarioId]
  const base = scenario ? m.initWorld(scenario, state.options) : {}
  const init = { ...base, ...(scenario?.initialState ?? {}) }
  const world: ScenarioWorldState = {
    block: 'absent',
    ...init,
    absent: [...(init.absent ?? [])],
    closed: [...(init.closed ?? [])],
    alert: [...(init.alert ?? [])],
    buffers: { ...(base.buffers ?? {}), ...(scenario?.initialState?.buffers ?? {}) },
    counters: { ...(base.counters ?? {}), ...(scenario?.initialState?.counters ?? {}) },
    zoom: init.zoom ?? null,
    pages: { ...(init.pages ?? {}) },
  }
  if (state.stepIndex >= 0) {
    for (const step of getActiveSteps(state).slice(0, state.stepIndex + 1)) {
      const e = step.effects
      if (!e) continue
      if (e.block !== undefined) world.block = e.block
      if (e.scn !== undefined) world.scn = e.scn
      if (e.currentRedoGroup !== undefined) world.currentRedoGroup = e.currentRedoGroup
      if (e.logSequence !== undefined) world.logSequence = e.logSequence
      if (e.instanceStatus !== undefined) world.instanceStatus = e.instanceStatus
      world.absent = applyList(world.absent, e.hide, e.show)
      world.closed = applyList(world.closed, e.close, e.open)
      world.alert = applyList(world.alert, e.alert, e.clearAlert)
      if (e.buffers) world.buffers = { ...world.buffers, ...e.buffers }
      if (e.counters) world.counters = { ...world.counters, ...e.counters }
      if (e.zoom !== undefined) world.zoom = e.zoom
      // Remember which version of the page the scenario has reached, for clicks on the file later.
      if (e.zoom?.pageId) world.pages = { ...world.pages, [e.zoom.fileId]: e.zoom.pageId }
    }
  }
  worldCache.key = key
  worldCache.value = world
  return world
}

const worldCache: { key: string; value: ScenarioWorldState | null } = { key: '', value: null }

function applyList(list: string[], add?: string[], remove?: string[]): string[] {
  if (!add && !remove) return list
  const set = new Set(list)
  add?.forEach((id) => set.add(id))
  remove?.forEach((id) => set.delete(id))
  return [...set]
}

/** Whether a component is part of the scene right now (Shared Server parts only in that mode). */
export function isComponentVisible(state: Pick<ExplorerState, 'scenarioId' | 'options'>, id: string): boolean {
  const m = getModule()
  const c = m.componentById[id]
  if (!c?.visibleWhen) return true
  const scenario = m.scenarioById[state.scenarioId]
  return !!state.options[c.visibleWhen] && !!scenario && m.optionsUsedBy(scenario).includes(c.visibleWhen)
}

/** normal | closed (dimmed file) | absent (vanished) for one component. */
export type Availability = 'normal' | 'closed' | 'absent'
export function getAvailability(state: Pick<ExplorerState, 'scenarioId' | 'options' | 'stepIndex'>, id: string): Availability {
  const w = getWorldState(state)
  if (w.absent.includes(id)) return 'absent'
  if (w.closed.includes(id)) return 'closed'
  return 'normal'
}

function idsForStep(step: ScenarioStep): string[] {
  return Array.from(new Set([...step.highlight, ...step.packetPath]))
}

const initialRoute = routeFromPath(typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, ''))

export const useExplorerStore = create<ExplorerState>((set, get) => ({
  moduleId: 'postgres',
  selectedId: null,
  hoveredId: null,
  scenarioId: getModule().defaultScenarioId ?? getModule().scenarios[0].id,
  stepIndex: -1,
  isPlaying: false,
  speed: 1,
  options: { ...getModule().defaultOptions },
  autoFollow: true,
  activeIds: null,
  panelOpen: true,
  cameraRequest: null,
  view: 'home',
  labId: initialRoute.view === 'labs' ? initialRoute.sub : null,
  caseId: initialRoute.view === 'troubleshoot' ? initialRoute.sub : null,
  customSql: null,
  quizOpen: false,
  hintId: null,
  ...(() => {
    const d = detectRenderMode()
    return { renderMode: d.mode, renderModeReason: d.reason }
  })(),
  captions: true,
  inspect: null,

  select: (id) =>
    set({
      selectedId: id,
      inspect: id && getModule().componentById[id]?.drillDown === 'page' ? { fileId: id } : get().inspect,
      panelOpen: id ? true : get().panelOpen,
      cameraRequest: id ? { kind: 'component', componentId: id, nonce: nextNonce() } : get().cameraRequest,
    }),

  setHovered: (id) => set({ hoveredId: id }),

  setScenario: (id) => {
    set({ scenarioId: id, customSql: null, quizOpen: false, hintId: null, inspect: null })
    get().reset()
  },

  goToStep: (index) => {
    const steps = getActiveSteps(get())
    if (index < 0 || steps.length === 0) {
      set({ stepIndex: -1, activeIds: null, isPlaying: false })
      return
    }
    const clamped = Math.min(index, steps.length - 1)
    packetState.progress = 0
    const step = steps[clamped]
    if (clamped === steps.length - 1) useProgressStore.getState().markCompleted(get().scenarioId)
    set({
      stepIndex: clamped,
      activeIds: idsForStep(step),
      cameraRequest: get().autoFollow ? { kind: 'target', target: step.cameraTarget, nonce: nextNonce() } : get().cameraRequest,
    })
  },

  next: () => {
    const { stepIndex } = get()
    const steps = getActiveSteps(get())
    if (stepIndex >= steps.length - 1) {
      // Played to the end: offer the quiz.
      set({ isPlaying: false, quizOpen: get().isPlaying ? true : get().quizOpen, panelOpen: true })
      return
    }
    get().goToStep(stepIndex + 1)
  },

  prev: () => {
    const { stepIndex } = get()
    if (stepIndex <= 0) return
    get().goToStep(stepIndex - 1)
  },

  play: () => {
    const { stepIndex } = get()
    const steps = getActiveSteps(get())
    // Restart from the beginning if we're at the end, start if not started.
    if (stepIndex < 0 || stepIndex >= steps.length - 1) {
      set({ isPlaying: true })
      get().goToStep(stepIndex < 0 ? 0 : stepIndex >= steps.length - 1 ? 0 : stepIndex)
      return
    }
    set({ isPlaying: true })
  },

  pause: () => set({ isPlaying: false }),

  reset: () => {
    set({ stepIndex: -1, activeIds: null, isPlaying: false })
    if (get().autoFollow) get().resetCamera()
  },

  setSpeed: (speed) => set({ speed }),

  setOption: (key, value) => {
    // Changing a branch changes the list of steps, so restart the scenario.
    set({ options: { ...get().options, [key]: value } })
    set({ stepIndex: -1, activeIds: null, isPlaying: false })
  },

  setAutoFollow: (value) => set({ autoFollow: value }),

  togglePanel: () => set({ panelOpen: !get().panelOpen }),

  resetCamera: () => set({ cameraRequest: { kind: 'reset', nonce: nextNonce() } }),

  setView: (view) => set({ view, isPlaying: false }),
  openLab: (id) => set({ view: 'labs', labId: id, isPlaying: false }),
  openCase: (id) => set({ view: 'troubleshoot', caseId: id, isPlaying: false }),

  openScenario: (id, opts) => {
    set({
      view: 'explorer',
      scenarioId: id,
      options: { ...get().options, ...(opts?.options as SimulationOptions | undefined) },
      customSql: opts?.sql ?? null,
      quizOpen: false,
      hintId: null,
      panelOpen: true,
    })
    get().reset()
    if (opts?.play) get().play()
  },

  setQuizOpen: (open) => set({ quizOpen: open, hintId: null, panelOpen: true }),

  setRenderMode: (mode, reason = null, remember = true) => {
    if (remember) saveRenderMode(mode)
    set({ renderMode: mode, renderModeReason: reason })
  },

  setCaptions: (on) => set({ captions: on }),

  setModule: (id, view = 'home') => {
    if (id === get().moduleId) {
      if (view !== get().view) get().setView(view)
      return
    }
    const m = getModule()
    set({
      moduleId: id,
      view,
      scenarioId: m.defaultScenarioId ?? m.scenarios[0].id,
      options: { ...m.defaultOptions },
      stepIndex: -1,
      activeIds: null,
      isPlaying: false,
      selectedId: null,
      hoveredId: null,
      hintId: null,
      customSql: null,
      quizOpen: false,
      inspect: null,
      cameraRequest: null,
    })
  },

  setInspect: (target) => set({ inspect: target, panelOpen: true }),

  showHint: (id) =>
    set({
      hintId: id,
      cameraRequest: id ? { kind: 'component', componentId: id, nonce: nextNonce() } : get().cameraRequest,
    }),
}))
