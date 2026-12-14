import { scenarioById } from '../../data/scenarios'
import { getWorldState, useExplorerStore } from '../../store/useExplorerStore'
import type { BlockState } from '../../types'
import { tr } from '../../i18n'

const BLOCK_LABEL: Record<BlockState, { text: string; color: string }> = {
  absent: { get text() { return tr('hud.notInCache') }, color: '#64748b' },
  present: { get text() { return tr('hud.cleanCached') }, get color() { return '#4f9dff' } },
  loaded: { get text() { return tr('hud.justReadFromDisk') }, color: '#35d07f' },
  hit: { get text() { return tr('hud.foundInCache') }, color: '#35d07f' },
  dirty: { get text() { return tr('hud.dirtyChangedInMemory') }, get color() { return '#ff3b4e' } },
  written: { get text() { return tr('hud.cleanWrittenByDbwn') }, get color() { return '#4f9dff' } },
}

const STATUS_COLOR: Record<string, string> = {
  OPEN: '#35d07f',
  MOUNTED: '#fbbf24',
  STARTED: '#60a5fa',
  NOMOUNT: '#60a5fa',
  SHUTDOWN: '#94a3b8',
  CRASHED: '#ff3b4e',
  'OPENING: recovery': '#fbbf24',
}

/** Live counters over the 3D view: SCN, current redo group, EMP block state, log mode. */
export function Hud() {
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const scn = useExplorerStore((s) => getWorldState(s).scn)
  const group = useExplorerStore((s) => getWorldState(s).currentRedoGroup)
  const seq = useExplorerStore((s) => getWorldState(s).logSequence)
  const block = useExplorerStore((s) => getWorldState(s).block)
  const archivelog = useExplorerStore((s) => s.options.archivelog)
  const status = useExplorerStore((s) => getWorldState(s).instanceStatus)
  const snapshotScn = useExplorerStore((s) => getWorldState(s).undo?.snapshotScn ?? null)
  const scenario = scenarioById[scenarioId]
  const showsBlock =
    scenario.initialState?.block !== undefined ||
    scenario.steps.some((st) => st.effects?.block || st.highlight.includes('bufferCache') || st.packetPath.includes('bufferCache'))
  const showsLogMode = scenario.steps.some((st) => st.condition === 'archivelog' || st.condition === 'noarchivelog')

  if (scn === undefined && group === undefined && status === undefined) return null
  const b = BLOCK_LABEL[block]

  return (
    <div className="pointer-events-none absolute left-3 top-3 z-40 flex flex-col gap-1.5 rounded-lg border border-white/10 bg-surface/80 px-3 py-2.5 font-mono text-[11px] text-slate-300 backdrop-blur">
      {status !== undefined && (
        <div className="flex items-baseline gap-2">
          <span className="w-24 text-slate-500">{tr('hud.instance')}</span>
          <span className="font-bold" style={{ color: STATUS_COLOR[status] ?? '#e2e8f0' }}>
            {status}
          </span>
        </div>
      )}
      {scn !== undefined && (
        <div className="flex items-baseline gap-2">
          <span className="w-24 text-slate-500">SCN</span>
          <span key={scn} className="animate-[pulse_1s_ease-out_1] text-base font-bold tabular-nums text-yellow-300">
            {scn.toLocaleString('en-US')}
          </span>
        </div>
      )}
      {snapshotScn !== null && (
        <div className="flex items-baseline gap-2">
          <span className="w-24 text-slate-500">{tr('hud.aSQueryScn')}</span>
          <span className="font-bold tabular-nums text-sky-300">{snapshotScn.toLocaleString('en-US')}</span>
        </div>
      )}
      {group !== undefined && !scenario.module && (
        <div className="flex items-baseline gap-2">
          <span className="w-24 text-slate-500">{tr('hud.currentRedo')}</span>
          <span className="font-semibold text-emerald-300">
            {tr('hud.group')} {group}
            {seq !== undefined && <span className="text-slate-400">{tr('hud.seq', { seq })}</span>}
          </span>
        </div>
      )}
      {showsBlock && (
        <div className="flex items-baseline gap-2">
          <span className="w-24 text-slate-500">{tr('hud.empBlock')}</span>
          <span className="font-semibold" style={{ color: b.color }}>
            {b.text}
          </span>
        </div>
      )}
      {showsLogMode && (
        <div className="flex items-baseline gap-2">
          <span className="w-24 text-slate-500">{tr('hud.logMode')}</span>
          <span className={`font-semibold ${archivelog ? 'text-emerald-300' : 'text-red-300'}`}>{archivelog ? 'ARCHIVELOG' : 'NOARCHIVELOG'}</span>
        </div>
      )}
    </div>
  )
}
