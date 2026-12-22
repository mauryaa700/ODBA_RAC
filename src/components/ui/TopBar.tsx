import { useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { dgLearnScenarios, learnScenarios, racLearnScenarios } from '../../data/scenarios'
import { useExplorerStore } from '../../store/useExplorerStore'
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, ResetIcon } from './icons'
import { tr } from '../../i18n'
import { LanguageSwitcher } from './LanguageSwitcher'
import { ThemeSwitcher } from './ThemeSwitcher'
import { NarrationControls } from './NarrationControls'

/** Main tabs share the 3D scene; the others are reference pages. */
const TABS: { to: string; label: string }[] = [
  { to: '/learn', get label() { return tr('topBar.learn') } },
  { to: '/lab', get label() { return tr('topBar.lab') } },
  { to: '/troubleshoot', get label() { return tr('topBar.troubleshoot') } },
  { to: '/dataguard', get label() { return tr('topBar.dataGuard') } },
  { to: '/rac', label: 'RAC' },
]
const PAGES: { to: string; label: string }[] = [
  { to: '/learning-path', get label() { return tr('topBar.learningPath') } },
  { to: '/compare', get label() { return tr('topBar.compare') } },
  { to: '/glossary', get label() { return tr('topBar.glossary') } },
]
/** Where the PostgreSQL section portals its own nav and player into this bar. */
export const PG_HEADER_SLOT = 'pg-header-slot'
/** The Oracle page to return to from PostgreSQL. */
let lastOraclePath = '/learn'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${isActive ? 'bg-sky-500/25 text-sky-100' : 'text-slate-300 hover:bg-white/10 hover:text-slate-100'}`

const btn =
  'flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40'

export function TopBar() {
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const isPlaying = useExplorerStore((s) => s.isPlaying)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const speed = useExplorerStore((s) => s.speed)
  const view = useExplorerStore((s) => s.view)
  const labKind = useExplorerStore((s) => s.labKind)
  const { setScenario, play, pause, prev, next, reset, setSpeed, goToStep } = useExplorerStore.getState()
  const path = useLocation().pathname
  const dgLearn = view === 'dataguard' && path === '/dataguard'
  const racLearn = view === 'rac' && path === '/rac'
  const dgMaa = view === 'dataguard' && path === '/dataguard/maa'
  const pg = view === 'postgres'
  useEffect(() => {
    if (!path.startsWith('/postgres')) lastOraclePath = path === '/' ? '/learn' : path
  }, [pg, path])
  const showPlayer = view === 'explorer' || (view === 'lab' && labKind === 'undo') || dgLearn || racLearn || dgMaa

  return (
    <header className="z-10 flex flex-wrap items-center gap-3 border-b border-white/10 bg-surface/85 px-4 py-2 backdrop-blur">
      <Link
        to={pg ? '/postgres' : '/'}
        className="mr-1 flex items-center gap-2 rounded-md text-left"
        aria-label={pg ? tr('topBar.postgresExplorerGoToThe') : tr('topBar.oracleArchitectureExplorerGoToThe')}
      >
        <img src={pg ? './favicon-postgres.svg' : './favicon.svg'} alt="" width={28} height={28} className="h-7 w-7" />
        <span className="text-sm font-bold tracking-wide whitespace-nowrap text-white">
          {pg ? tr('topBar.postgresExplorer') : tr('topBar.oracleArchitectureExplorer')}
        </span>
      </Link>

      {/* Product switch: the rest of the bar shows only the chosen product's pages and controls. */}
      <nav className="flex items-center gap-0.5 rounded-lg border border-white/15 bg-white/[0.04] p-0.5" aria-label={tr('topBar.product')}>
        <NavLink
          to={lastOraclePath}
          className={() =>
            `rounded-md px-3 py-1 text-[13px] font-bold transition ${!pg ? 'bg-rose-500/25 text-rose-100 shadow-[inset_0_0_0_1px_rgba(251,113,133,0.45)]' : 'text-slate-300 hover:bg-white/10 hover:text-slate-100'}`
          }
          aria-current={!pg ? 'page' : undefined}
        >
          {tr('topBar.oracleSection')}
        </NavLink>
        <NavLink
          to="/postgres"
          className={() =>
            `rounded-md px-3 py-1 text-[13px] font-bold transition ${pg ? 'bg-sky-500/25 text-sky-100 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.5)]' : 'text-slate-300 hover:bg-white/10 hover:text-slate-100'}`
          }
          aria-current={pg ? 'page' : undefined}
        >
          {tr('topBar.postgres')}
        </NavLink>
      </nav>

      {/* The PostgreSQL section renders its pages and walkthrough player here (see src/postgres). */}
      <div id={PG_HEADER_SLOT} className="contents" />

      {!pg && (
        <>
      <nav className="scroll-thin flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-sky-400/25 bg-sky-500/[0.06] p-0.5" aria-label={tr('topBar.modes')}>
        {TABS.map((n) => (
          <NavLink key={n.to} to={n.to} className={tabClass}>
            {n.label}
          </NavLink>
        ))}
      </nav>
      <nav className="scroll-thin flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-white/[0.03] p-0.5" aria-label={tr('topBar.pages')}>
        {PAGES.map((n) => (
          <NavLink key={n.to} to={n.to} className={tabClass}>
            {n.label}
          </NavLink>
        ))}
      </nav>
        </>
      )}

      {view === 'lab' && (
        <nav className="flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-0.5" aria-label={tr('topBar.lab')}>
          <NavLink to="/lab/undo" className={tabClass}>
            {tr('topBar.undoLab')}
          </NavLink>
          <NavLink to="/lab/lock" className={tabClass}>
            {tr('topBar.lockLab')}
          </NavLink>
          <NavLink to="/lab/index" className={tabClass}>
            {tr('topBar.indexLab')}
          </NavLink>
        </nav>
      )}

      {view === 'dataguard' && (
        <nav className="flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/[0.06] p-0.5" aria-label={tr('topBar.dataGuard')}>
          <NavLink to="/dataguard" end className={tabClass}>
            {tr('topBar.learn')}
          </NavLink>
          <NavLink to="/dataguard/sandbox" className={tabClass}>
            {tr('topBar.sandbox')}
          </NavLink>
          <NavLink to="/dataguard/maa" className={tabClass}>
            MAA
          </NavLink>
          <NavLink to="/dataguard/cases" className={tabClass}>
            {tr('topBar.cases')}
          </NavLink>
        </nav>
      )}

      {view === 'rac' && (
        <nav className="flex items-center gap-1 rounded-lg border border-fuchsia-400/30 bg-fuchsia-400/[0.06] p-0.5" aria-label="RAC">
          <NavLink to="/rac" end className={tabClass}>
            {tr('topBar.learn')}
          </NavLink>
          <NavLink to="/rac/sandbox" className={tabClass}>
            {tr('topBar.sandbox')}
          </NavLink>
          <NavLink to="/rac/cases" className={tabClass}>
            {tr('topBar.cases')}
          </NavLink>
        </nav>
      )}

      {(view === 'explorer' || dgLearn || racLearn) && (
        <label className="flex items-center gap-2 text-xs text-slate-400">
          {tr('topBar.scenario')}
          <select
            value={scenarioId}
            onChange={(e) => setScenario(e.target.value)}
            className="h-8 max-w-64 rounded-md border border-white/10 bg-surface-2 px-2 text-xs text-slate-100 outline-none focus:border-sky-400"
          >
            {(dgLearn ? dgLearnScenarios : racLearn ? racLearnScenarios : learnScenarios).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
      )}

      {showPlayer && (
        <>

      <div className="flex items-center gap-1.5">
        <button className={btn} onClick={prev} disabled={stepIndex <= 0} title={tr('topBar.previousStep')}>
          <PrevIcon /> {tr('topBar.prev')}
        </button>
        {isPlaying ? (
          <button className={`${btn} border-amber-400/40 bg-amber-400/15 text-amber-200`} onClick={pause} title={tr('topBar.pauseSpace')}>
            <PauseIcon /> {tr('topBar.pause')}
          </button>
        ) : (
          <button className={`${btn} border-sky-400/50 bg-sky-500/20 text-sky-100`} onClick={play} title={tr('topBar.playSpace')}>
            <PlayIcon /> {tr('topBar.play')}
          </button>
        )}
        <button className={btn} onClick={() => (stepIndex < 0 ? goToStep(0) : next())} title={tr('topBar.nextStep')}>
          {tr('topBar.next')} <NextIcon />
        </button>
        <button className={btn} onClick={reset} title={tr('topBar.resetScenario')}>
          <ResetIcon /> {tr('topBar.reset')}
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-400">
        {tr('topBar.speed')}
        <input type="range" min={0.25} max={2.5} step={0.25} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-20" />
        <span className="w-9 tabular-nums text-slate-200">{speed.toFixed(2).replace(/\.?0+$/, '')}x</span>
      </label>

        </>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <NarrationControls />
        <ThemeSwitcher />
        <LanguageSwitcher />
      </div>
    </header>
  )
}
