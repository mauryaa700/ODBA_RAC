import { useModule } from '../../modules/useModule'
import { getWorldState, useExplorerStore } from '../../store/useExplorerStore'

/** Live counters over the 3D view (LSN, XID...), from the module's HUD config. */
export function Hud() {
  return <CounterHud />
}

/** Module-defined counters (LSN, backends...) and the state of the followed block in each buffer grid. */
function CounterHud() {
  const m = useModule()
  const counters = useExplorerStore((s) => getWorldState(s).counters)
  const buffers = useExplorerStore((s) => getWorldState(s).buffers)
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const started = useExplorerStore((s) => s.stepIndex >= 0)
  if (m.hud === 'oracle' || !started) return null
  const scenario = m.scenarioById[scenarioId]
  const shownCounters = m.hud.counters.filter((c) => counters[c.key] !== undefined)
  // Only show a buffer row when the scenario is about that grid.
  const shownBuffers = m.hud.buffers.filter(
    (b) => buffers[b.stateKey] !== undefined && scenario?.steps.some((st) => st.effects?.buffers?.[b.stateKey] !== undefined),
  )
  if (shownCounters.length === 0 && shownBuffers.length === 0) return null

  return (
    <div className="pointer-events-none absolute left-3 top-3 z-40 flex max-sm:hidden flex-col gap-1.5 rounded-lg border border-white/10 bg-surface/80 px-3 py-2.5 font-mono text-[11px] text-slate-300 backdrop-blur">
      {m.hud.title && <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{m.hud.title}</div>}
      {shownCounters.map((c) => {
        const v = counters[c.key]
        return (
          <div key={c.key} className="flex items-baseline gap-2">
            <span className="w-28 text-slate-500">{c.label}</span>
            <span key={String(v)} className={`font-bold tabular-nums ${c.pulse ? 'animate-[pulse_1s_ease-out_1]' : ''} ${c.className ?? 'text-slate-100'}`}>
              {typeof v === 'number' ? v.toLocaleString('en-US') : v}
            </span>
          </div>
        )
      })}
      {shownBuffers.map((b) => {
        const st = b.states[buffers[b.stateKey]]
        return (
          <div key={b.stateKey} className="flex items-baseline gap-2">
            <span className="w-28 text-slate-500">{b.label}</span>
            <span className="font-semibold" style={{ color: st?.color ?? '#e2e8f0' }}>
              {st?.text ?? buffers[b.stateKey]}
            </span>
          </div>
        )
      })}
    </div>
  )
}
