import { useMemo, useState } from 'react'
import type { CaseDef } from '../../modules/postgres/data/cases'
import { caseUI } from '../../modules/postgres/data/cases/ui'
import { defaultHandlers, queryLibrary } from '../../modules/postgres/data/cases/library'
import { chooseFix, counted, diagnose, newSession, query, score, takeHint, type CaseSession } from '../../sim/cases'
import { useExplorerStore } from '../../store/useExplorerStore'
import { LabShell, Panel } from '../labs/LabShell'
import { PsqlConsole } from './PsqlConsole'
import { saveBest } from './bestScores'

const VERDICT_STYLE: Record<string, string> = {
  best: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-100',
  ok: 'border-amber-400/50 bg-amber-500/10 text-amber-100',
  harmful: 'border-rose-400/50 bg-rose-500/10 text-rose-100',
}

function Library({ c, onPick }: { c: CaseDef; onPick: (sql: string) => void }) {
  const groups = [...(c.console.library?.length ? [{ group: caseUI.caseQueries, items: c.console.library }] : []), ...queryLibrary]
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-400">{caseUI.libraryNote}</p>
      {groups.map((g) => (
        <div key={g.group}>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.group}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {g.items.map((it) => (
              <button
                key={it.label}
                type="button"
                onClick={() => onPick(it.sql)}
                title={it.sql}
                className="rounded border border-white/15 bg-white/[0.04] px-2 py-1 text-left text-[11px] text-slate-100 hover:border-sky-400/50 hover:bg-sky-400/10"
              >
                {it.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** One case: ticket, console and library, evidence notebook, then diagnosis, fix, score and replay. */
export function CaseScreen({ c }: { c: CaseDef }) {
  const openCase = useExplorerStore((s) => s.openCase)
  const [s, setS] = useState<CaseSession>(newSession)
  const [draft, setDraft] = useState('')
  const [pickDiag, setPickDiag] = useState<string | null>(null)
  const [pickFix, setPickFix] = useState<string | null>(null)
  const sc = score(c, s)
  const done = s.fix !== null

  // Which console entries revealed new evidence (for the inline tick).
  const firstFind = useMemo(() => {
    const seen = new Set<string>()
    return s.queries.map((q) => {
      let isNew = false
      for (const e of c.evidence) {
        if (seen.has(e.id)) continue
        const sess = query(c, defaultHandlers, newSession(), q.sql)
        if (sess.found.includes(e.id)) {
          seen.add(e.id)
          isNew = true
        }
      }
      return isNew
    })
  }, [s.queries, c])

  const run = (sql: string) => setS((p) => query(c, defaultHandlers, p, sql))
  const diag = s.diagnosis ? c.diagnosis.find((d) => d.id === s.diagnosis)! : null
  const fix = s.fix ? c.fixes.find((f) => f.id === s.fix)! : null

  return (
    <LabShell title={c.title} intro={c.summary} oracle={c.oracle} since={c.since} onBack={() => openCase(null)} backLabel={caseUI.back}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <section className="rounded-xl border border-amber-400/40 bg-warn-surface/60 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-200">
              {caseUI.ticket} · {c.ticket.from}
            </div>
            <p className="mt-1 text-[15px] leading-relaxed text-slate-100">{c.ticket.text}</p>
          </section>

          <Panel title={caseUI.step1} note={caseUI.consoleNote}>
            <PsqlConsole history={s.queries} onRun={run} draft={draft} setDraft={setDraft} disabled={done} newEvidence={(i) => firstFind[i]} />
            <p className="mt-1 text-[11px] text-slate-400">{caseUI.queriesRun(counted(s), c.scoring.queryPenaltyAfter)}</p>
          </Panel>

          <Panel title={caseUI.library}>
            <Library c={c} onPick={setDraft} />
          </Panel>
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title={caseUI.evidenceTitle(s.found.length, c.evidence.length)}>
            <ul className="space-y-1.5 text-[13px]">
              {c.evidence.map((e) => {
                const got = s.found.includes(e.id) || done
                return (
                  <li key={e.id} className={`flex gap-2 rounded-md border p-2 ${s.found.includes(e.id) ? 'border-emerald-400/40 bg-emerald-500/[0.07] text-slate-100' : 'border-white/10 bg-black/20 text-slate-500'}`}>
                    <span className="mt-0.5 shrink-0">{s.found.includes(e.id) ? '✓' : '○'}</span>
                    <span>{got ? e.label : caseUI.evidenceLocked}</span>
                    <span className="ml-auto shrink-0 font-mono text-[11px]">{e.points}</span>
                  </li>
                )
              })}
            </ul>
            <div className="mt-3 space-y-1.5">
              {c.hints.slice(0, s.hintsUsed).map((h, i) => (
                <p key={i} className="rounded-md border border-sky-400/30 bg-sky-500/10 p-2 text-xs text-sky-100">
                  <span className="font-semibold">{caseUI.hintLabel(i + 1)}: </span>
                  {h}
                </p>
              ))}
              {!s.diagnosis && s.hintsUsed < c.hints.length && (
                <button type="button" onClick={() => setS((p) => takeHint(c, p))} className="text-xs text-sky-300 hover:text-sky-200">
                  {caseUI.hint(c.hints.length - s.hintsUsed, c.scoring.hintCost)}
                </button>
              )}
            </div>
          </Panel>

          <Panel title={caseUI.step2} note={caseUI.step2Note}>
            <fieldset className="space-y-1.5" disabled={!!s.diagnosis}>
              <legend className="sr-only">{caseUI.step2}</legend>
              {c.diagnosis.map((d) => {
                const chosen = s.diagnosis === d.id
                const reveal = !!s.diagnosis && (chosen || d.correct)
                return (
                  <label
                    key={d.id}
                    className={`block cursor-pointer rounded-md border p-2 text-[13px] ${
                      reveal ? (d.correct ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-rose-400/50 bg-rose-500/10') : pickDiag === d.id ? 'border-sky-400/60 bg-sky-500/10' : 'border-white/10 bg-black/20 hover:border-white/25'
                    }`}
                  >
                    <span className="flex gap-2">
                      <input type="radio" name={`diag-${c.id}`} checked={(s.diagnosis ?? pickDiag) === d.id} onChange={() => setPickDiag(d.id)} className="mt-0.5 accent-sky-400" />
                      <span className="text-slate-100">{d.label}</span>
                    </span>
                    {reveal && (
                      <span className="mt-1 block pl-6 text-xs text-slate-300">
                        <strong>{d.correct ? caseUI.right : caseUI.wrong}</strong> {d.why}
                      </span>
                    )}
                  </label>
                )
              })}
            </fieldset>
            {!s.diagnosis && (
              <button type="button" disabled={!pickDiag} onClick={() => pickDiag && setS((p) => diagnose(p, pickDiag))} className="mt-2 rounded-md border border-sky-400/50 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-400/15 disabled:opacity-40">
                {caseUI.submitDiagnosis}
              </button>
            )}
          </Panel>

          {s.diagnosis && (
            <Panel title={caseUI.step3} note={caseUI.step3Note}>
              <fieldset className="space-y-1.5" disabled={done}>
                <legend className="sr-only">{caseUI.step3}</legend>
                {c.fixes.map((f) => {
                  const reveal = done
                  return (
                    <label key={f.id} className={`block cursor-pointer rounded-md border p-2 text-[13px] ${reveal ? VERDICT_STYLE[f.verdict] : pickFix === f.id ? 'border-sky-400/60 bg-sky-500/10' : 'border-white/10 bg-black/20 hover:border-white/25'}`}>
                      <span className="flex gap-2">
                        <input type="radio" name={`fix-${c.id}`} checked={(s.fix ?? pickFix) === f.id} onChange={() => setPickFix(f.id)} className="mt-0.5 accent-sky-400" />
                        <span className="text-slate-100">{f.label}</span>
                      </span>
                      {f.sql && <pre className="mt-1 whitespace-pre-wrap pl-6 font-mono text-[11px] text-sky-200">{f.sql}</pre>}
                      {reveal && (
                        <span className="mt-1 block pl-6 text-xs">
                          <strong>
                            {caseUI.verdict[f.verdict]} · {f.points}
                          </strong>{' '}
                          {f.why}
                        </span>
                      )}
                    </label>
                  )
                })}
              </fieldset>
              {!done && (
                <button
                  type="button"
                  disabled={!pickFix}
                  onClick={() => {
                    if (!pickFix) return
                    const next = chooseFix(s, pickFix)
                    setS(next)
                    saveBest(c.id, score(c, next).total)
                  }}
                  className="mt-2 rounded-md border border-sky-400/50 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-400/15 disabled:opacity-40"
                >
                  {caseUI.applyFix}
                </button>
              )}
            </Panel>
          )}

          {done && diag && fix && (
            <Panel title={caseUI.scoreTitle(sc.total)}>
              <ul className="space-y-0.5 font-mono text-xs text-slate-200">
                <li>{caseUI.scoreRows.evidence(sc.evidence, sc.evidenceMax)}</li>
                <li>{caseUI.scoreRows.diagnosis(sc.diagnosis)}</li>
                <li>{caseUI.scoreRows.fix(sc.fix)}</li>
                {sc.queryPenalty > 0 && <li className="text-amber-200">{caseUI.scoreRows.queries(sc.queryPenalty)}</li>}
                {sc.hintPenalty > 0 && <li className="text-amber-200">{caseUI.scoreRows.hints(sc.hintPenalty)}</li>}
              </ul>
              <h4 className="mt-4 text-xs font-semibold text-white">{caseUI.replayTitle}</h4>
              <ol className="mt-1 list-decimal space-y-2 pl-5 text-[13px] text-slate-200">
                {c.replay.map((r, i) => (
                  <li key={i}>
                    {r.caption}
                    {r.sql && <pre className="mt-0.5 whitespace-pre-wrap font-mono text-[11px] text-sky-200">{r.sql}</pre>}
                  </li>
                ))}
              </ol>
              <h4 className="mt-4 text-xs font-semibold text-white">{caseUI.lessonTitle}</h4>
              <p className="mt-1 text-[13px] text-slate-200">{c.lesson}</p>
              <button
                type="button"
                onClick={() => {
                  setS(newSession())
                  setPickDiag(null)
                  setPickFix(null)
                  setDraft('')
                }}
                className="mt-3 text-xs text-sky-300 hover:text-sky-200"
              >
                {caseUI.retry}
              </button>
            </Panel>
          )}
        </div>
      </div>
    </LabShell>
  )
}
