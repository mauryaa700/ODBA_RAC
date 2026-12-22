import type { DbaSnippet } from '../../types'
import { VersionBadge } from './VersionBadge'
import { UI } from '../../modules/postgres/data/ui'

/** "DBA view": the real catalog SQL, views, settings and wait events behind a concept. */
export function DbaSnippets({ snippets, prompt = 'postgres=#' }: { snippets: DbaSnippet[]; prompt?: string }) {
  return (
    <div className="space-y-2.5">
      {snippets.map((d) => (
        <div key={d.title} className="rounded-md border border-white/10 bg-black/30 p-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-200">
            {d.title}
            {d.since && <VersionBadge tag={d.since} />}
          </div>
          <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap rounded bg-black/50 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-sky-200">
            <span className="select-none text-slate-500">{prompt} </span>
            {d.sql}
          </pre>
          {d.note && <p className="mt-1.5 text-xs text-slate-400">{d.note}</p>}
          {(d.views?.length || d.settings?.length || d.waitEvents?.length) && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {d.views?.map((v) => (
                <span key={v} className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200" title={UI.dba.view}>
                  {v}
                </span>
              ))}
              {d.settings?.map((v) => (
                <span key={v} className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200" title={UI.dba.setting}>
                  {v}
                </span>
              ))}
              {d.waitEvents?.map((v) => (
                <span key={v} className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] text-violet-200" title={UI.dba.waitEvent}>
                  {v}
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
