import { useEffect, useRef, useState } from 'react'
import type { ConsoleOutput, ResultTable } from '../../sim/psqlRouter'
import { caseUI } from '../../modules/postgres/data/cases/ui'

/** psql's aligned output: numbers right-aligned, text left-aligned, header centred. */
export function formatTable(t: ResultTable): string {
  const cell = (v: string | number | null) => (v === null ? '' : typeof v === 'number' ? v.toLocaleString('en-US').replace(/,/g, '') : v)
  const widths = t.columns.map((c, i) => Math.max(c.length, ...t.rows.map((r) => cell(r[i]).length)))
  const center = (s: string, w: number) => {
    const left = Math.floor((w - s.length) / 2)
    return ' '.repeat(left) + s + ' '.repeat(w - s.length - left)
  }
  const head = t.columns.map((c, i) => ` ${center(c, widths[i])} `).join('|')
  const rule = widths.map((w) => '-'.repeat(w + 2)).join('+')
  const body = t.rows.map((r) => r.map((v, i) => ` ${typeof v === 'number' ? cell(v).padStart(widths[i]) : cell(v).padEnd(widths[i])} `).join('|'))
  return [head, rule, ...body, caseUI.rows(t.rows.length)].join('\n')
}

function Output({ out }: { out: ConsoleOutput }) {
  if (out.kind === 'table') return <pre className="whitespace-pre text-slate-100">{formatTable(out.table)}</pre>
  if (out.kind === 'error') return <pre className="whitespace-pre-wrap text-rose-300">{out.text}</pre>
  if (out.code === 'text') return <pre className="whitespace-pre-wrap text-slate-200">{out.text}</pre>
  if (out.code === 'empty') return null
  return <p className="text-amber-200">{caseUI.notices[out.code]}</p>
}

/** A psql-like console: transcript, an input with history, and Enter to run. */
export function PsqlConsole({
  history,
  onRun,
  draft,
  setDraft,
  disabled,
  newEvidence,
}: {
  history: { sql: string; out: ConsoleOutput }[]
  onRun: (sql: string) => void
  draft: string
  setDraft: (s: string) => void
  disabled?: boolean
  newEvidence: (i: number) => boolean
}) {
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [pos, setPos] = useState<number | null>(null)
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [history.length])
  useEffect(() => {
    if (draft) inputRef.current?.focus()
  }, [draft])

  const submit = () => {
    if (!draft.trim()) return
    onRun(draft)
    setDraft('')
    setPos(null)
  }

  return (
    <div className="rounded-lg border border-white/10 bg-black/50 font-mono text-[12px] leading-snug">
      <div ref={logRef} className="scroll-thin max-h-[26rem] min-h-40 overflow-auto p-3" role="log" aria-live="polite">
        <div className="text-slate-500">psql (19.1) · appdb</div> {/* i18n-ignore */}
        {history.map((h, i) => (
          <div key={i} className="mt-2">
            <pre className="whitespace-pre-wrap text-sky-200">
              <span className="text-slate-500">appdb=# </span> {/* i18n-ignore */}
              {h.sql}
            </pre>
            <Output out={h.out} />
            {newEvidence(i) && <p className="mt-0.5 text-emerald-300">✓ {caseUI.evidenceNew}</p>}
          </div>
        ))}
      </div>
      <div className="flex items-start gap-2 border-t border-white/10 p-2">
        <span className="pt-1.5 text-slate-500">appdb=#</span> {/* i18n-ignore */}
        <label className="sr-only" htmlFor="psql-input">
          {caseUI.inputLabel}
        </label>
        <textarea
          id="psql-input"
          ref={inputRef}
          value={draft}
          disabled={disabled}
          rows={Math.min(6, Math.max(1, draft.split('\n').length))}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            } else if (e.key === 'ArrowUp' && !draft.includes('\n') && history.length) {
              e.preventDefault()
              const p = pos === null ? history.length - 1 : Math.max(0, pos - 1)
              setPos(p)
              setDraft(history[p].sql)
            } else if (e.key === 'ArrowDown' && pos !== null) {
              e.preventDefault()
              const p = pos + 1
              if (p >= history.length) {
                setPos(null)
                setDraft('')
              } else {
                setPos(p)
                setDraft(history[p].sql)
              }
            }
          }}
          className="min-w-0 flex-1 resize-none bg-transparent py-1 text-slate-100 outline-none placeholder:text-slate-600 disabled:opacity-50"
          spellCheck={false}
          autoComplete="off"
        />
        <button type="button" disabled={disabled || !draft.trim()} onClick={submit} className="rounded border border-sky-400/40 px-2.5 py-1 font-sans text-xs text-sky-100 hover:bg-sky-400/15 disabled:opacity-40">
          {caseUI.run}
        </button>
      </div>
    </div>
  )
}
