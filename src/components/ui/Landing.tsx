import { learnScenarios as scenarios } from '../../data/scenarios'
import { cases } from '../../data/cases'
import { quizzes } from '../../data/quizzes'
import { glossary } from '../../data/glossary'
import { useExplorerStore } from '../../store/useExplorerStore'
import { useProgressStore } from '../../store/useProgressStore'
import { tr } from '../../i18n'

/** Landing page shown over the slowly rotating architecture. */
export function Landing() {
  const setView = useExplorerStore((s) => s.setView)
  const resetCamera = useExplorerStore((s) => s.resetCamera)
  const started = useProgressStore((s) => Object.keys(s.completed).length + Object.keys(s.quizBest).length > 0)

  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-end bg-gradient-to-t from-bg via-bg/90 to-bg/30 md:bg-gradient-to-r md:from-bg/95 md:via-bg/70 md:to-transparent md:items-center">
      <div className="pointer-events-auto max-w-xl p-6 md:p-12">
        <p className="mb-3 text-sm font-semibold text-sky-300">{tr('landing.forNewAndFutureOracleDbas')}</p>
        <h2 className="text-[clamp(32px,5vw,52px)] font-bold leading-[1.05] text-white [text-wrap:balance]">
          {tr('landing.seeHowTheOracleDatabaseReally')}
        </h2>
        <p className="mt-4 text-base leading-relaxed text-slate-300 md:text-[17px]">{tr('landing.rotateTheInstanceClickAnyPart', { length: scenarios.length })}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setView('explorer')
              resetCamera()
            }}
            className="rounded-lg bg-sky-500 px-6 py-3 text-base font-semibold text-slate-950 shadow-[0_0_30px_rgba(56,189,248,0.35)] transition hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
          >
            {started ? tr('landing.continueLearning') : tr('landing.startLearning')}
          </button>
          <button
            type="button"
            onClick={() => setView('learning-path')}
            className="rounded-lg border border-white/20 px-5 py-3 text-base font-medium text-slate-100 transition hover:bg-white/10"
          >
            {tr('landing.seeTheLearningPath')}
          </button>
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-x-6 gap-y-2 text-sm text-slate-300">
          <li>{tr('landing.stepByStepScenarios', { length: scenarios.length })}</li>
          <li>{tr('landing.sqlPlayground')}</li>
          <li>{tr('landing.quizQuestions', { size: new Set(Object.values(quizzes).flat()).size })}</li>
          <li>{tr('landing.termGlossary', { length: glossary.length })}</li>
          <li>{tr('landing.undoLockAndIndexLabs')}</li>
          <li>{tr('landing.scoredTroubleshootingCases', { length: cases.length })}</li>
        </ul>
      </div>
    </div>
  )
}
