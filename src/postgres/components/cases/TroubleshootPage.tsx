import { cases, caseById } from '../../modules/postgres/data/cases'
import { caseUI } from '../../modules/postgres/data/cases/ui'
import { useExplorerStore } from '../../store/useExplorerStore'
import { PageShell } from '../pages/PageShell'
import { OracleBridgePanel } from '../ui/OracleBridgePanel'
import { readBest } from './bestScores'
import { CaseScreen } from './CaseScreen'

const DOTS = ['', 'bg-emerald-400', 'bg-amber-400', 'bg-rose-400']

/** The Troubleshoot tab: a card per case, or the open case (#/postgres/troubleshoot/<id>). */
export function TroubleshootPage() {
  const caseId = useExplorerStore((s) => s.caseId)
  const openCase = useExplorerStore((s) => s.openCase)
  const open = caseId ? caseById[caseId] : undefined
  if (open) return <CaseScreen key={open.id} c={open} />
  const best = readBest()
  return (
    <PageShell title={caseUI.pageTitle} intro={caseUI.pageIntro}>
      <div className="mb-6">
        <OracleBridgePanel bridge={caseUI.pageBridge} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cases.map((c, i) => (
          <button
            key={c.id}
            type="button"
            onClick={() => openCase(c.id)}
            className="group flex flex-col rounded-xl border border-white/10 bg-surface/80 p-5 text-left transition hover:border-sky-400/50 hover:bg-surface-2"
          >
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="font-mono">#{i + 1}</span>
              <span className="flex items-center gap-1">
                {[1, 2, 3].map((d) => (
                  <span key={d} className={`h-1.5 w-1.5 rounded-full ${d <= c.difficulty ? DOTS[c.difficulty] : 'bg-white/15'}`} />
                ))}
                <span className="ml-1">{caseUI.difficulty(c.difficulty)}</span>
              </span>
              <span className="ml-auto">{best[c.id] !== undefined ? caseUI.best(best[c.id]) : caseUI.notTried}</span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-white">{c.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">{c.ticket.text}</p>
            <span className="mt-auto pt-4 text-sm font-medium text-sky-300 group-hover:text-sky-200">{caseUI.open}</span>
          </button>
        ))}
      </div>
    </PageShell>
  )
}
