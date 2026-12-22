import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { PG_HEADER_SLOT } from '../../../components/ui/TopBar'
import { useModule } from '../../modules/useModule'
import { useExplorerStore } from '../../store/useExplorerStore'
import type { View } from '../../store/useExplorerStore'
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, ResetIcon } from './icons'
import { UI } from '../../modules/postgres/data/ui'

const NAV: { view: View; label: string }[] = [
  { view: 'explorer', label: UI.topBar.explorer },
  { view: 'learning-path', label: UI.topBar.learningPath },
  { view: 'labs', label: UI.topBar.labs },
  { view: 'troubleshoot', label: UI.topBar.troubleshoot },
  { view: 'compare', label: UI.topBar.compare },
  { view: 'glossary', label: UI.topBar.glossary },
]

const btn =
  'flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40'

/** The PostgreSQL section's pages and walkthrough player, shown inside the app's top bar. */
export function PgTopBar() {
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const isPlaying = useExplorerStore((s) => s.isPlaying)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const speed = useExplorerStore((s) => s.speed)
  const view = useExplorerStore((s) => s.view)
  const { setScenario, play, pause, prev, next, reset, setSpeed, goToStep, setView, openLab, openCase } = useExplorerStore.getState()
  const { pages, scenarios } = useModule()
  // The app's top bar renders an empty slot while the PostgreSQL section is open.
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => setSlot(document.getElementById(PG_HEADER_SLOT)), [])

  if (!slot) return null
  return createPortal(
    <>
      <nav className="scroll-thin flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-white/[0.03] p-0.5" aria-label={UI.topBar.pagesAria}>
        {NAV.filter((n) => pages.includes(n.view as (typeof pages)[number])).map((n) => (
          <button
            key={n.view}
            type="button"
            onClick={() => (n.view === 'labs' ? openLab(null) : n.view === 'troubleshoot' ? openCase(null) : setView(n.view))}
            aria-current={view === n.view ? 'page' : undefined}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
              view === n.view ? 'bg-sky-500/25 text-sky-100' : 'text-slate-300 hover:bg-white/10 hover:text-slate-100'
            }`}
          >
            {n.label}
          </button>
        ))}
      </nav>

      {view === 'explorer' && (
        <>
      <label className="flex items-center gap-2 text-xs text-slate-400">
        {UI.topBar.scenario}
        <select
          value={scenarioId}
          onChange={(e) => setScenario(e.target.value)}
          className="h-8 max-w-64 rounded-md border border-white/10 bg-surface-2 px-2 text-xs text-slate-100 outline-none focus:border-sky-400"
        >
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-center gap-1.5">
        <button className={btn} onClick={prev} disabled={stepIndex <= 0} title={UI.topBar.prevTitle}>
          <PrevIcon /> {UI.topBar.prev}
        </button>
        {isPlaying ? (
          <button className={`${btn} border-amber-400/40 bg-amber-400/15 text-amber-200`} onClick={pause} title={UI.topBar.pauseTitle}>
            <PauseIcon /> {UI.topBar.pause}
          </button>
        ) : (
          <button className={`${btn} border-sky-400/50 bg-sky-500/20 text-sky-100`} onClick={play} title={UI.topBar.playTitle}>
            <PlayIcon /> {UI.topBar.play}
          </button>
        )}
        <button className={btn} onClick={() => (stepIndex < 0 ? goToStep(0) : next())} title={UI.topBar.nextTitle}>
          {UI.topBar.next} <NextIcon />
        </button>
        <button className={btn} onClick={reset} title={UI.topBar.resetTitle}>
          <ResetIcon /> {UI.topBar.reset}
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-400">
        {UI.topBar.speed}
        <input type="range" min={0.25} max={2.5} step={0.25} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-20" />
        <span className="w-9 tabular-nums text-slate-200">{speed.toFixed(2).replace(/\.?0+$/, '')}x</span>
      </label>

        </>
      )}
    </>,
    slot,
  )
}
