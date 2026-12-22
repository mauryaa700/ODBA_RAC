import { caseById } from '../../modules/postgres/data/cases'
import { readBest } from '../cases/bestScores'
import { labDone } from '../labs/LabQuiz'
import { useState } from 'react'
import { useModule } from '../../modules/useModule'
import { OracleBridgePanel } from '../ui/OracleBridgePanel'
import { useExplorerStore } from '../../store/useExplorerStore'
import { useProgressStore } from '../../store/useProgressStore'
import { PageShell } from './PageShell'
import { UI } from '../../modules/postgres/data/ui'

/** Level colours in order (Oracle's three levels keep green, blue, violet). */
const LEVEL_COLORS = ['#35d07f', '#4f9dff', '#b07cff', '#ff9a3c', '#f472b6', '#22d3ee', '#fbbf24', '#a3e635', '#f87171']

/** Beginner → Intermediate → Advanced, with progress saved in this browser. */
export function LearningPathPage() {
  const { learningPath, passScore: PASS_SCORE, quizzes, scenarioById, text, pageBridges, labs = [] } = useModule()
  const completed = useProgressStore((s) => s.completed)
  const quizBest = useProgressStore((s) => s.quizBest)
  const resetProgress = useProgressStore((s) => s.resetProgress)
  const [confirmReset, setConfirmReset] = useState(false)
  const openScenario = useExplorerStore((s) => s.openScenario)
  const setQuizOpen = useExplorerStore((s) => s.setQuizOpen)
  const openLab = useExplorerStore((s) => s.openLab)
  const openCase = useExplorerStore((s) => s.openCase)
  const bestCase = readBest()

  const all = learningPath.flatMap((l) => l.scenarioIds)
  const isMastered = (id: string) => !!completed[id] && (quizBest[id] ?? 0) >= PASS_SCORE
  const masteredCount = all.filter(isMastered).length
  const nextUp = all.find((id) => !isMastered(id))

  return (
    <PageShell
      title={UI.topBar.learningPath}
      intro={text.learningPathIntro}
    >
      {pageBridges?.['learning-path'] && (
        <div className="mb-6">
          <OracleBridgePanel bridge={pageBridges['learning-path']} />
        </div>
      )}
      <div className="mb-8 flex flex-wrap items-center gap-6 rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div>
          <div className="text-4xl font-bold text-white">
            {masteredCount}
            <span className="text-xl text-slate-500"> / {all.length}</span>
          </div>
          <div className="text-xs text-slate-400">{UI.path.mastered}</div>
        </div>
        <div className="h-3 min-w-40 flex-1 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-violet-400 transition-all" style={{ width: `${(masteredCount / all.length) * 100}%` }} />
        </div>
        {nextUp && (
          <button
            type="button"
            onClick={() => openScenario(nextUp, { play: true })}
            className="rounded-md bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
          >
            {UI.path.continue(scenarioById[nextUp].title.split(' (')[0])}
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {learningPath.map((level, li) => {
          const done = level.scenarioIds.filter(isMastered).length
          const color = LEVEL_COLORS[li % LEVEL_COLORS.length]
          return (
            <section key={level.id} className="flex flex-col rounded-xl border border-white/10 bg-surface/80 p-5">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color }}>
                  {UI.path.level(li + 1)}
                </span>
                <span className="text-xs text-slate-400">
                  {done}/{level.scenarioIds.length}
                </span>
              </div>
              <h3 className="text-xl font-semibold text-white">{level.title}</h3>
              <p className="mt-1 text-sm text-slate-400">{level.description}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full" style={{ width: `${level.scenarioIds.length ? (done / level.scenarioIds.length) * 100 : 0}%`, background: color }} />
              </div>
              {level.comingSoon && (
                <p className="mt-4 rounded-lg border border-dashed border-white/15 p-3 text-xs text-slate-400">{level.comingSoon}</p>
              )}
              <ol className="mt-4 space-y-2.5">
                {level.scenarioIds.map((id) => {
                  const sc = scenarioById[id]
                  const played = !!completed[id]
                  const best = quizBest[id]
                  const mastered = isMastered(id)
                  return (
                    <li key={id} className="rounded-lg border border-white/10 bg-black/20 p-3">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            mastered ? 'text-slate-950' : 'border border-white/20 text-slate-500'
                          }`}
                          style={mastered ? { background: color } : undefined}
                          aria-label={mastered ? UI.path.isMastered : UI.path.notMastered}
                        >
                          {mastered ? '✓' : ''}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-slate-100">{sc.title}</div>
                          <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500">
                            <span className={played ? 'text-emerald-300' : ''}>{played ? UI.path.played : UI.path.notPlayed}</span>
                            <span className={best !== undefined && best >= PASS_SCORE ? 'text-emerald-300' : ''}>
                              {UI.path.quizScore(best, quizzes[id]?.length ?? 5)}
                            </span>
                          </div>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => openScenario(id, { play: true })}
                              className="rounded border border-sky-400/40 px-2 py-0.5 text-[11px] text-sky-200 hover:bg-sky-400/15"
                            >
                              {played ? UI.path.replay : UI.path.start}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                openScenario(id)
                                setQuizOpen(true)
                              }}
                              className="rounded border border-amber-400/40 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-400/15"
                            >
                              {UI.quiz.title}
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ol>
              {level.labIds && level.labIds.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {level.labIds.map((id) => {
                    const lab = labs.find((l) => l.id === id)
                    if (!lab) return null
                    const done = labDone(id)
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={() => openLab(id)}
                          className="flex w-full items-center gap-2 rounded-lg border border-dashed border-sky-400/40 bg-sky-500/[0.05] p-3 text-left text-sm text-slate-100 hover:bg-sky-500/10"
                        >
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-200">{UI.path.lab}</span>
                          <span className="min-w-0 flex-1">{lab.title}</span>
                          {done && <span className="text-xs text-emerald-300">✓ {UI.path.labDone}</span>}
                          <span className="text-sky-300" aria-hidden="true">→</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
              {level.caseIds && level.caseIds.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {level.caseIds.map((id) => {
                    const c = caseById[id]
                    if (!c) return null
                    const b = bestCase[id]
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={() => openCase(id)}
                          className="flex w-full items-center gap-2 rounded-lg border border-dashed border-amber-400/40 bg-amber-500/[0.05] p-3 text-left text-sm text-slate-100 hover:bg-amber-500/10"
                        >
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">{UI.path.case}</span>
                          <span className="min-w-0 flex-1">{c.title}</span>
                          {b !== undefined && <span className={`text-xs ${b >= 70 ? 'text-emerald-300' : 'text-slate-400'}`}>{b >= 70 ? '✓ ' : ''}{UI.path.caseBest(b)}</span>}
                          <span className="text-amber-300" aria-hidden="true">→</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      <div className="mt-8 text-right">
        <button
          type="button"
          onClick={() => {
            if (!confirmReset) {
              setConfirmReset(true)
              return
            }
            resetProgress()
            setConfirmReset(false)
          }}
          onBlur={() => setConfirmReset(false)}
          className={`text-xs underline-offset-2 hover:underline ${confirmReset ? 'text-red-300' : 'text-slate-500 hover:text-slate-300'}`}
        >
          {confirmReset ? UI.path.confirmReset : UI.path.reset}
        </button>
      </div>
    </PageShell>
  )
}
