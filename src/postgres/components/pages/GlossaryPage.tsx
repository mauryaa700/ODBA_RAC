import { useMemo, useState } from 'react'
import { getModule } from '../../modules/active'
import { useModule } from '../../modules/useModule'
import { VersionBadge } from '../ui/VersionBadge'
import { useExplorerStore } from '../../store/useExplorerStore'
import { PageShell } from './PageShell'
import { UI } from '../../modules/postgres/data/ui'

/** Category colours, in display order. Only categories used by the module's glossary are shown. */
const CAT_COLOR: Record<string, string> = {
  Memory: '#4f9dff',
  Process: '#ff9a3c',
  File: '#35d07f',
  Network: '#b07cff',
  Recovery: '#fbbf24',
  Concept: '#94a3b8',
  MVCC: '#f472b6',
  WAL: '#22d3ee',
  Monitoring: '#a3e635',
}

/** Open the explorer focused on a component (switching on Shared Server first if needed). */
function showInExplorer(componentId: string) {
  const store = useExplorerStore.getState()
  const { componentById, scenarios, optionsUsedBy } = getModule()
  const c = componentById[componentId]
  if (c?.visibleWhen) {
    const key = c.visibleWhen
    const sc = scenarios.find((s) => optionsUsedBy(s).includes(key))
    if (sc) store.openScenario(sc.id, { options: { [key]: true } })
  } else {
    store.setView('explorer')
  }
  // Let the 3D view mount before flying the camera.
  window.setTimeout(() => useExplorerStore.getState().select(componentId), 350)
}

/** Searchable glossary of Oracle terms. */
export function GlossaryPage() {
  const { glossary, componentById, text } = useModule()
  const CATEGORIES = useMemo(() => Object.keys(CAT_COLOR).filter((c) => glossary.some((t) => t.category === c)), [glossary])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('All')

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return glossary
      .filter((t) => category === 'All' || t.category === category)
      .filter((t) => !q || [t.term, t.definition, ...(t.aka ?? [])].some((x) => x.toLowerCase().includes(q)))
      .sort((a, b) => a.term.localeCompare(b.term))
  }, [query, category, glossary])

  return (
    <PageShell title={UI.topBar.glossary} intro={text.glossaryIntro.replace('{count}', String(glossary.length))}>
      <div className="sticky top-0 z-10 -mx-2 mb-6 flex flex-wrap items-center gap-3 bg-surface/95 px-2 py-3 backdrop-blur">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={text.glossarySearchPlaceholder}
          aria-label={UI.glossary.searchAria}
          className="h-10 min-w-64 flex-1 rounded-md border border-white/15 bg-black/40 px-3 text-base text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-400"
        />
        <div className="flex flex-wrap gap-1.5">
          {['All', ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              aria-pressed={category === cat}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                category === cat ? 'border-sky-400 bg-sky-500/25 text-sky-100' : 'border-white/15 text-slate-300 hover:bg-white/10'
              }`}
            >
              {cat === 'All' ? UI.glossary.all : cat}
            </button>
          ))}
        </div>
      </div>

      {results.length === 0 ? (
        <p className="rounded-lg border border-dashed border-white/15 p-6 text-center text-slate-400">{UI.glossary.none(query)}</p>
      ) : (
        <dl className="grid gap-3 md:grid-cols-2">
          {results.map((t) => (
            <div key={t.term} className="rounded-lg border border-white/10 bg-surface/80 p-4">
              <dt className="flex items-start justify-between gap-2">
                <span className="text-base font-semibold text-white">
                  {t.term} {t.since && <VersionBadge tag={t.since} />}
                </span>
                <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase" style={{ color: CAT_COLOR[t.category], background: `${CAT_COLOR[t.category]}1f` }}>
                  {t.category}
                </span>
              </dt>
              {t.aka && <div className="mt-0.5 text-xs text-slate-500">{UI.glossary.aka(t.aka)}</div>}
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-300">{t.definition}</dd>
              {t.oracle && (
                <dd className="mt-1.5 text-xs text-rose-200/90">
                  <b className="text-rose-300">{UI.glossary.oracle} </b>
                  {t.oracle}
                </dd>
              )}
              {t.componentId && componentById[t.componentId] && (
                <button
                  type="button"
                  onClick={() => showInExplorer(t.componentId!)}
                  className="mt-2 rounded border border-sky-400/40 px-2 py-0.5 text-[11px] text-sky-200 hover:bg-sky-400/15"
                >
                  {UI.glossary.show3d}
                </button>
              )}
            </div>
          ))}
        </dl>
      )}
    </PageShell>
  )
}
