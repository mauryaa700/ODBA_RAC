import { AUTOEXTEND_MAX, clock, DEFAULT_UNDO_LAB, getUndoSimulation, type UndoLabSettings } from '../../simulation/undoSimulator'
import { useExplorerStore } from '../../store/useExplorerStore'
import { Toggle } from './Toggle'
import { tr, tp } from '../../i18n'

const SIZES: UndoLabSettings['ringSize'][] = [4, 8, 16]
const SIZE_LABEL = { get 4() { return tr('undoLabPanel.small') }, get 8() { return tr('undoLabPanel.medium') }, get 16() { return tr('undoLabPanel.large') } } as const

const PRESETS: { label: string; patch: Partial<UndoLabSettings> }[] = [
  { get label() { return tr('undoLabPanel.busySystemOra01555') }, patch: DEFAULT_UNDO_LAB },
  { get label() { return tr('undoLabPanel.fixLargerUndo') }, patch: { ...DEFAULT_UNDO_LAB, ringSize: 16 } },
  { label: 'Fix: AUTOEXTEND', patch: { ...DEFAULT_UNDO_LAB, autoextend: true } },
  { label: 'Fix: GUARANTEE', patch: { ...DEFAULT_UNDO_LAB, guarantee: true } },
]

/** Undo Lab: the sliders that drive the ring-buffer simulation of the ORA-01555 scenario. */
export function UndoLabPanel() {
  const lab = useExplorerStore((s) => s.undoLab)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const setUndoLab = useExplorerStore((s) => s.setUndoLab)
  const sim = getUndoSimulation(lab)
  const finished = stepIndex >= 0 && sim.frames.length > 0

  return (
    <section aria-label={tr('undoLabPanel.undoLab')} className="space-y-3 rounded-lg border border-amber-400/30 bg-amber-400/[0.05] p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">{tr('undoLabPanel.undoLab')}</h3>
        <span className="text-[10px] text-slate-400">{tr('undoLabPanel.changingASettingRestartsTheScenario')}</span>
      </div>

      <Slider
        label={tr('undoLabPanel.undoTablespaceSize')}
        value={SIZES.indexOf(lab.ringSize)}
        min={0}
        max={2}
        step={1}
        display={tr('undoLabPanel.undoBlocks', { v0: SIZE_LABEL[lab.ringSize], ringSize: lab.ringSize })}
        onChange={(v) => setUndoLab({ ringSize: SIZES[v] })}
      />
      <Slider
        label="UNDO_RETENTION"
        value={lab.retention}
        min={60}
        max={1800}
        step={60}
        display={`${lab.retention} s (⏱ ${clock(lab.retention)})`}
        onChange={(v) => setUndoLab({ retention: v })}
      />
      <Slider
        label={tr('undoLabPanel.sessionAQueryDuration')}
        value={lab.queryDuration}
        min={60}
        max={1800}
        step={60}
        display={`⏱ ${clock(lab.queryDuration)}`}
        onChange={(v) => setUndoLab({ queryDuration: v })}
      />
      <Slider
        label={tr('undoLabPanel.otherTransactionsDuringTheQuery')}
        value={lab.otherTxns}
        min={0}
        max={24}
        step={1}
        display={`${lab.otherTxns}`}
        onChange={(v) => setUndoLab({ otherTxns: v })}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <Toggle checked={lab.autoextend} onChange={(v) => setUndoLab({ autoextend: v })} label="AUTOEXTEND" title={tr('undoLabPanel.theUndoTablespaceCanGrowUp', { AUTOEXTEND_MAX })} />
        <Toggle checked={lab.guarantee} onChange={(v) => setUndoLab({ guarantee: v })} label="RETENTION GUARANTEE" title={tr('undoLabPanel.neverOverwriteUnexpiredUndo')} />
      </div>
      {lab.autoextend && (
        <p className="text-[11px] text-slate-400">{tr('undoLabPanel.withAutoextendOracleAutoTunesRetention', { v1: clock(sim.effectiveRetention) })}</p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setUndoLab(p.patch)}
            className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/15"
          >
            {p.label}
          </button>
        ))}
      </div>
      {!finished && <p className="text-[11px] text-slate-400">{tr('undoLabPanel.pressPlayToRunTheSimulation')}</p>}
    </section>
  )
}

function Slider(props: { label: string; value: number; min: number; max: number; step: number; display: string; onChange: (v: number) => void }) {
  const id = `lab-${props.label.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs text-slate-300">
          {props.label}
        </label>
        <span className="font-mono text-[11px] text-amber-200">{props.display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        aria-valuetext={props.display}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="w-full accent-amber-400"
      />
    </div>
  )
}

/** The simulator's event log, with the simulated clock. */
export function UndoSimLog() {
  const lab = useExplorerStore((s) => s.undoLab)
  const sim = getUndoSimulation(lab)
  return (
    <div className="rounded-md border border-white/10 bg-black/40 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {tr('undoLabPanel.simulationLog')}
        <span className={sim.outcome === 'ok' ? 'text-emerald-300' : 'text-red-300'}>{sim.outcome === 'ok' ? tr('undoLabPanel.undoKept') : tr('undoLabPanel.undoOverwritten')}</span>
      </div>
      <ol className="space-y-0.5 font-mono text-[10.5px] leading-snug text-slate-300">
        {sim.log.map((line, i) => (
          <li key={i} className={line.includes('✗') ? 'text-red-300' : line.includes('✓') ? 'text-emerald-300' : ''}>
            {tp(line)}
          </li>
        ))}
      </ol>
      <div className="mt-1.5 text-[10.5px] text-slate-400">
        {sim.settings.otherTxns} {tr('undoLabPanel.otherTransactions')} {sim.failedTxns > 0 ? `${tr('undoLabPanel.failedWithOra30036', { failedTxns: sim.failedTxns })} ` : ''}
        {sim.extendedBy > 0 ? `${tr('undoLabPanel.tablespaceGrewByBlocks', { extendedBy: sim.extendedBy })} ` : ''}
        {tr('undoLabPanel.effectiveRetention')} {clock(sim.effectiveRetention)}
      </div>
    </div>
  )
}
