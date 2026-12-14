import { useState } from 'react'
import { componentById } from '../../data/components'
import { PASS_SCORE } from '../../data/learningPath'
import { quizzes } from '../../data/quizzes'
import { scenarioById } from '../../data/scenarios'
import { useExplorerStore } from '../../store/useExplorerStore'
import { useProgressStore } from '../../store/useProgressStore'
import { CloseIcon } from './icons'
import { tr } from '../../i18n'

/** Five questions for the current scenario. Wrong answers make the relevant component glow. */
export function QuizPanel() {
  const scenarioId = useExplorerStore((s) => s.scenarioId)
  const questions = quizzes[scenarioId] ?? []
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)
  const { setQuizOpen, showHint, openScenario } = useExplorerStore.getState()
  const best = useProgressStore((s) => s.quizBest[scenarioId])

  if (questions.length === 0) return null
  const q = questions[index]
  const answered = picked !== null
  const correct = picked === q.answer

  const choose = (i: number) => {
    if (answered) return
    setPicked(i)
    if (i === q.answer) {
      setScore((s) => s + 1)
      showHint(null)
    } else {
      showHint(q.hint)
    }
  }

  const next = () => {
    showHint(null)
    if (index === questions.length - 1) {
      const final = score
      useProgressStore.getState().recordQuiz(scenarioId, final)
      setDone(true)
      return
    }
    setIndex(index + 1)
    setPicked(null)
  }

  const restart = () => {
    setIndex(0)
    setPicked(null)
    setScore(0)
    setDone(false)
    showHint(null)
  }

  return (
    <div className="space-y-4 rounded-lg border border-amber-400/35 bg-amber-400/[0.06] p-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">{tr('quizPanel.quiz')}</div>
          <div className="text-sm font-semibold text-white">{scenarioById[scenarioId].title}</div>
        </div>
        <button type="button" onClick={() => setQuizOpen(false)} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" title={tr('quizPanel.closeQuiz')}>
          <CloseIcon />
        </button>
      </div>

      {done ? (
        <div className="space-y-3">
          <div className="text-3xl font-bold text-white">
            {score} / {questions.length}
          </div>
          <p className="text-sm text-slate-300">
            {score >= PASS_SCORE
              ? tr('quizPanel.greatJobThisScenarioCountsAs')
              : tr('quizPanel.youNeedCorrectAnswersToMaster', { PASS_SCORE })}
          </p>
          {best !== undefined && <p className="text-xs text-slate-500">{tr('quizPanel.bestScoreSavedInThisBrowser', { best, length: questions.length })}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={restart} className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300">
              {tr('quizPanel.tryAgain')}
            </button>
            <button
              type="button"
              onClick={() => openScenario(scenarioId, { play: true })}
              className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
            >
              {tr('quizPanel.replayScenario')}
            </button>
            <button
              type="button"
              onClick={() => useExplorerStore.getState().setView('learning-path')}
              className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
            >
              {tr('quizPanel.learningPath')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            {tr('quizPanel.question')} {index + 1} {tr('quizPanel.of')} {questions.length}
            <div className="flex gap-1">
              {questions.map((qq, i) => (
                <span key={qq.id} className={`h-1.5 w-5 rounded-full ${i < index ? 'bg-amber-400' : i === index ? 'bg-amber-200' : 'bg-slate-700'}`} />
              ))}
            </div>
          </div>
          <p className="text-[15px] font-medium leading-snug text-white">{q.question}</p>
          <div className="space-y-2">
            {q.options.map((opt, i) => {
              const isAnswer = i === q.answer
              const isPicked = i === picked
              const style = !answered
                ? 'border-white/15 bg-white/[0.03] hover:border-amber-300/60 hover:bg-white/10'
                : isAnswer
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                  : isPicked
                    ? 'border-red-400 bg-red-500/20 text-red-100'
                    : 'border-white/10 opacity-60'
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => choose(i)}
                  disabled={answered}
                  className={`flex w-full items-start gap-2 rounded-md border px-3 py-2 text-left text-sm text-slate-200 transition ${style}`}
                >
                  <span className="font-mono text-xs text-slate-500">{String.fromCharCode(65 + i)}</span>
                  {opt}
                </button>
              )
            })}
          </div>
          {answered && (
            <div className={`rounded-md p-3 text-sm ${correct ? 'bg-emerald-500/10 text-emerald-100' : 'bg-red-500/10 text-red-100'}`}>
              <b>{correct ? `${tr('quizPanel.correct')} ` : `${tr('quizPanel.notQuite')} `}</b>
              {q.explanation}
              {!correct && componentById[q.hint] && (
                <div className="mt-1.5 text-xs text-amber-200">
                  {tr('quizPanel.hintLookAtTheGlowing')} <b>{componentById[q.hint].shortName ?? componentById[q.hint].name}</b> {tr('quizPanel.inThe3dView')}
                </div>
              )}
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">{tr('quizPanel.score', { score })}</span>
            <button
              type="button"
              onClick={next}
              disabled={!answered}
              className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
            >
              {index === questions.length - 1 ? tr('quizPanel.seeResult') : tr('quizPanel.nextQuestion')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
