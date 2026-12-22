import { useMemo, useState } from 'react'
import { compareText, compareTopics, type CompareLink } from '../../modules/postgres/data/compare'
import { useModule } from '../../modules/useModule'
import { labsById } from '../../modules/postgres/data/labs'
import { caseById } from '../../modules/postgres/data/cases'
import { useExplorerStore } from '../../store/useExplorerStore'
import { PageShell } from './PageShell'

function LinkButton({ link }: { link: CompareLink }) {
  const { scenarioById } = useModule()
  const { openScenario, openLab, openCase } = useExplorerStore.getState()
  const name = link.kind === 'scenario' ? scenarioById[link.id]?.title : link.kind === 'lab' ? labsById[link.id]?.title : caseById[link.id]?.title
  if (!name) return null
  const go = () => (link.kind === 'scenario' ? openScenario(link.id) : link.kind === 'lab' ? openLab(link.id) : openCase(link.id))
  return (
    <button type="button" onClick={go} className="mt-1.5 inline-flex items-center gap-1 rounded border border-sky-400/40 px-1.5 py-0.5 text-[11px] text-sky-200 hover:bg-sky-400/15">
      <span className="text-slate-400">{compareText.open[link.kind]}:</span> {name} →
    </button>
  )
}

/** Oracle vs PostgreSQL, topic by topic, with a filter and links into the walkthroughs, labs and cases. */
export function ComparePage() {
  const [q, setQ] = useState('')
  const topics = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return compareTopics
    return compareTopics
      .map((t) => ({ ...t, rows: t.rows.filter((r) => [t.title, r.aspect, r.oracle, r.postgres, r.gotcha ?? ''].some((s) => s.toLowerCase().includes(needle))) }))
      .filter((t) => t.rows.length)
  }, [q])
  const total = topics.reduce((a, t) => a + t.rows.length, 0)

  return (
    <PageShell title={compareText.title} intro={compareText.intro}>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-300">
          {compareText.search}
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={compareText.searchPlaceholder}
            className="w-72 rounded-md border border-white/15 bg-surface-2 px-3 py-1.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-sky-400"
          />
        </label>
        <span className="text-xs text-slate-400" aria-live="polite">
          {compareText.count(total)}
        </span>
        <nav className="flex w-full flex-wrap gap-1.5" aria-label={compareText.title}>
          {topics.map((t) => (
            <a key={t.id} href={`#cmp-${t.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`cmp-${t.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="rounded-full border border-white/10 px-2.5 py-0.5 text-xs text-slate-300 hover:border-sky-400/50 hover:text-white">
              {t.title}
            </a>
          ))}
        </nav>
      </div>
      {topics.length === 0 && <p className="text-slate-400">{compareText.none}</p>}
      <div className="space-y-10">
        {topics.map((t) => (
          <section key={t.id} id={`cmp-${t.id}`} className="scroll-mt-4">
            <h3 className="text-xl font-semibold text-white">{t.title}</h3>
            <p className="mt-1 text-sm text-slate-300">{t.summary}</p>
            <div className="mt-3 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="bg-white/[0.04] text-left text-xs uppercase tracking-wider">
                    <th scope="col" className="w-[18%] px-4 py-2.5 font-semibold text-slate-400">{compareText.aspect}</th>
                    <th scope="col" className="w-[36%] px-4 py-2.5 font-semibold text-rose-300">{compareText.oracle}</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold text-sky-300">{compareText.postgres}</th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => (
                    <tr key={r.aspect} className="border-t border-white/5 align-top">
                      <th scope="row" className="px-4 py-2.5 text-left font-medium text-slate-200">{r.aspect}</th>
                      <td className="px-4 py-2.5 text-slate-300">{r.oracle}</td>
                      <td className="px-4 py-2.5 text-slate-100">
                        {r.postgres}
                        {r.gotcha && (
                          <p className="mt-1.5 rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-100">
                            <b>{compareText.watch}: </b>
                            {r.gotcha}
                          </p>
                        )}
                        {r.link && (
                          <div>
                            <LinkButton link={r.link} />
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </PageShell>
  )
}
