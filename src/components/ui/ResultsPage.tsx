import { useNavigate } from 'react-router'
import { cases } from '../../data/cases'
import { useCaseStore } from '../../engine/caseEngine'
import { POINTS } from '../../engine/scoring'
import { getActiveSteps, getCurrentStep, useExplorerStore } from '../../store/useExplorerStore'
import { useCaseProgress } from '../../store/progressStore'
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from './icons'
import { RankBadge } from './RankBadge'
import { tr } from '../../i18n'
import { useEffect } from 'react'
import { narrationActive, speakText } from '../../narration'
import { SpeakButton } from './SpeakButton'

/** Score breakdown, "What really happened" replay, the SQL a DBA would run, retry / next. */
export function ResultsPage({ onRetry }: { onRetry: () => void }) {
  const caseDef = useCaseStore((s) => s.caseDef)!
  const result = useCaseStore((s) => s.result)!
  const answers = useCaseStore((s) => s.answers)!
  const rec = useCaseProgress((s) => s.cases[caseDef.id])
  const navigate = useNavigate()
  const idx = cases.findIndex((c) => c.id === caseDef.id)
  // Voice-over reads the final explanation (never the hints or the answer options).
  useEffect(() => {
    if (narrationActive()) void speakText(`case/${caseDef.id}/explanation`, caseDef.explanation)
  }, [caseDef])
  const next = cases[(idx + 1) % cases.length]
  const opt = (list: { id: string; text: string }[], id: string | null) => list.find((o) => o.id === id)?.text ?? '(none)'

  const lines: [string, number, number, string][] = [
    [tr('resultsPage.rootCause'), result.rootCause, POINTS.rootCause, answers.diagnosisId === caseDef.correctDiagnosisId ? 'correct' : tr('resultsPage.correctAnswer', { v0: opt(caseDef.diagnosisOptions, caseDef.correctDiagnosisId) })],
    [tr('resultsPage.keyEvidence'), result.evidence, POINTS.evidence, tr('resultsPage.ofKeyClues', { keyFound: result.keyFound, keyTotal: result.keyTotal, v2: result.redHerringsPicked ? tr('resultsPage.redHerringPickedEach', { redHerringsPicked: result.redHerringsPicked, v1: result.redHerringsPicked > 1 ? 's' : '', redHerring: POINTS.redHerring }) : '' })],
    [tr('resultsPage.immediateFix'), result.fix, POINTS.fix, result.fix ? 'correct' : tr('resultsPage.correctAnswer', { v0: opt(caseDef.fixOptions, caseDef.correctFixId) })],
    [tr('resultsPage.longTermPrevention'), result.prevention, POINTS.prevention, result.prevention ? 'correct' : tr('resultsPage.correctAnswer', { v0: opt(caseDef.preventionOptions, caseDef.correctPreventionId) })],
    [tr('resultsPage.efficiencyBonus'), result.efficiency, POINTS.efficiency, tr('resultsPage.parIsSteps', { parSteps: caseDef.parSteps })],
  ]

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-sky-400/30 bg-sky-500/[0.06] p-4 text-center">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">{tr('resultsPage.caseClosed')}</div>
        <div className="mt-1 text-5xl font-bold tabular-nums text-white">
          {result.total}
          <span className="text-xl text-slate-400">/100</span>
        </div>
        <div className="mt-2">
          <RankBadge badge={result.badge} size="lg" />
        </div>
        {rec && (
          <p className="mt-2 text-xs text-slate-400">
            {tr('resultsPage.best')} {rec.best} · {rec.attempts} {tr('resultsPage.attempt')}{rec.attempts === 1 ? '' : 's'}
          </p>
        )}
      </section>

      <section aria-label={tr('resultsPage.scoreBreakdown')}>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('resultsPage.scoreBreakdown')}</h3>
        <table className="w-full text-xs">
          <tbody>
            {lines.map(([label, got, max, note]) => (
              <tr key={label} className="border-b border-white/5 align-top">
                <td className="py-1.5 pr-2 text-slate-200">
                  {label}
                  <div className="text-[11px] text-slate-500">{note}</div>
                </td>
                <td className={`py-1.5 text-right tabular-nums ${got === max ? 'text-emerald-300' : got > 0 ? 'text-amber-200' : 'text-red-300'}`}>
                  {got}/{max}
                </td>
              </tr>
            ))}
            {result.hintPenalty > 0 && (
              <tr className="border-b border-white/5">
                <td className="py-1.5 text-slate-200">{tr('resultsPage.hints')}</td>
                <td className="py-1.5 text-right tabular-nums text-red-300">-{result.hintPenalty}</td>
              </tr>
            )}
            {result.pausePenalty > 0 && (
              <tr className="border-b border-white/5">
                <td className="py-1.5 text-slate-200">{tr('resultsPage.pauseTime')}</td>
                <td className="py-1.5 text-right tabular-nums text-red-300">-{result.pausePenalty}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <ReplayCard />

      <section>
        <h3 className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {tr('resultsPage.whatReallyHappened')}
          <SpeakButton id={`case/${caseDef.id}/explanation`} speak={() => speakText(`case/${caseDef.id}/explanation`, caseDef.explanation)} />
        </h3>
        <p className="text-sm leading-relaxed text-slate-300">{caseDef.explanation}</p>
      </section>

      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('resultsPage.theSqlADbaWouldRun')}</h3>
        <div className="space-y-1.5">
          {caseDef.dbaSql.map((sql) => (
            <pre key={sql} className="overflow-x-auto rounded-md border border-white/10 bg-black/50 px-3 py-2 font-mono text-[11px] leading-relaxed text-sky-200">
              {sql}
            </pre>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-2 pb-4">
        <button type="button" onClick={onRetry} className="rounded-lg border border-white/20 px-4 py-2 text-sm text-slate-100 hover:bg-white/10">
          {tr('resultsPage.retryCase')}
        </button>
        <button type="button" onClick={() => navigate(`/troubleshoot/${next.id}`)} className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400">{tr('resultsPage.nextCase', { title: next.title })}</button>
        <button type="button" onClick={() => navigate('/troubleshoot')} className="rounded-lg px-3 py-2 text-sm text-slate-300 hover:text-white">
          {tr('resultsPage.allCases')}
        </button>
      </div>
    </div>
  )
}

/** Step-by-step replay of the case through the normal scenario engine (highlights, packets, explanations on). */
function ReplayCard() {
  const step = useExplorerStore((s) => getCurrentStep(s))
  const index = useExplorerStore((s) => s.stepIndex)
  const total = useExplorerStore((s) => getActiveSteps(s).length)
  const isPlaying = useExplorerStore((s) => s.isPlaying)
  const { play, pause, prev, next, goToStep } = useExplorerStore.getState()
  const btn = 'flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 text-xs text-slate-200 hover:bg-white/15 disabled:opacity-40'
  return (
    <section aria-label={tr('resultsPage.replay')} className="rounded-lg border border-emerald-400/30 bg-emerald-400/[0.05] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">{tr('resultsPage.replayWhatReallyHappened')}</h3>
        <span className="ml-auto text-[11px] text-slate-400">{index < 0 ? tr('resultsPage.steps', { total }) : tr('resultsPage.stepOf', { v0: index + 1, total })}</span>
      </div>
      <div className="mb-2 flex gap-1.5">
        <button type="button" className={btn} onClick={prev} disabled={index <= 0}>
          <PrevIcon /> {tr('resultsPage.prev')}
        </button>
        {isPlaying ? (
          <button type="button" className={btn} onClick={pause}>
            <PauseIcon /> {tr('resultsPage.pause')}
          </button>
        ) : (
          <button type="button" className={btn} onClick={play}>
            <PlayIcon /> {tr('resultsPage.play')}
          </button>
        )}
        <button type="button" className={btn} onClick={() => (index < 0 ? goToStep(0) : next())} disabled={index >= total - 1}>
          {tr('resultsPage.next')} <NextIcon />
        </button>
      </div>
      {step ? (
        <div>
          <h4 className="text-sm font-semibold text-white">{step.title}</h4>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">{step.explanation}</p>
          {step.waitEvent && <p className="mt-1.5 font-mono text-[11px] text-amber-200">{tr('resultsPage.waitEvent', { waitEvent: step.waitEvent })}</p>}
          {step.whyItMatters && <p className="mt-1.5 text-xs text-emerald-100/90">{tr('resultsPage.whyThisMatters', { whyItMatters: step.whyItMatters })}</p>}
        </div>
      ) : (
        <p className="text-xs text-slate-400">{tr('resultsPage.pressPlayToWatchTheCase')}</p>
      )}
    </section>
  )
}
