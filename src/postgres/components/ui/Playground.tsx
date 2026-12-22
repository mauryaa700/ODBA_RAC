import { useState } from 'react'
import { useModule } from '../../modules/useModule'
import type { ParseResult } from '../../modules/types'
import { useExplorerStore } from '../../store/useExplorerStore'
import { UI } from '../../modules/postgres/data/ui'

/** SQL Playground: type a statement, we detect its type and play the matching scenario. */
export function Playground() {
  const [sql, setSql] = useState('')
  const [result, setResult] = useState<ParseResult | null>(null)
  const [open, setOpen] = useState(true)
  const { sql: sqlDef, text: t } = useModule()

  const run = (text: string) => {
    const r = sqlDef.classify(text)
    setResult(r)
    if (r.kind === 'ok') useExplorerStore.getState().openScenario(r.scenarioId, { sql: r.sql, play: true })
  }

  return (
    <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/[0.06]">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left"
        aria-expanded={open}
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">{UI.playground.title}</span>
        <span className="text-xs text-slate-400">{open ? UI.playground.hide : UI.playground.show}</span>
      </button>
      {open && (
        <form
          className="space-y-2.5 px-4 pb-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(sql)
          }}
        >
          <p className="text-xs text-slate-400">{t.playgroundIntro}</p>
          <div className="flex items-stretch gap-2 rounded-md border border-white/10 bg-black/50 focus-within:border-emerald-400/60">
            <span className="pl-3 pt-2 font-mono text-xs text-slate-500">{sqlDef.prompt}</span>
            <textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  run(sql)
                }
              }}
              rows={2}
              spellCheck={false}
              placeholder={t.playgroundPlaceholder}
              aria-label={UI.playground.inputAria}
              className="min-w-0 flex-1 resize-none bg-transparent py-2 pr-2 font-mono text-[13px] text-sky-100 outline-none placeholder:text-slate-600"
            />
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400">
              {UI.playground.run}
            </button>
            <span className="text-[11px] text-slate-500">{UI.playground.keys}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sqlDef.examples.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setSql(ex)
                  run(ex)
                }}
                className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/15"
              >
                {ex.split(' ')[0].replace(';', '')}
              </button>
            ))}
          </div>
          {result && <ResultMessage result={result} />}
        </form>
      )}
    </div>
  )
}

function ResultMessage({ result }: { result: ParseResult }) {
  const { scenarioById, text } = useModule()
  if (result.kind === 'empty') return <p className="text-xs text-amber-300">{UI.playground.empty}</p>
  if (result.kind === 'unsupported') {
    return (
      <div className="rounded-md border border-amber-400/30 bg-amber-400/10 p-2.5 text-xs leading-relaxed text-amber-100">
        {result.statementType && <b className="text-amber-300">{result.statementType}: </b>}
        {result.message}
      </div>
    )
  }
  return (
    <div className="space-y-1 rounded-md border border-emerald-400/30 bg-emerald-400/10 p-2.5 text-xs text-emerald-100">
      <div>
        {UI.playground.detected} <b className="text-emerald-300">{result.statementType}</b>: {UI.playground.playing(scenarioById[result.scenarioId].title)}
      </div>
      {result.tip && <div className="text-amber-200">⚠ {result.tip}</div>}
      <div className="text-slate-400">{text.playgroundResultNote}</div>
    </div>
  )
}
