import { useState } from 'react'
import { MAA_CHAPTER_STEP } from '../../data/maaScenarios'
import { FAILURE_CHAPTER, FAILURE_LABEL, MAA_FAILURES, MAA_MATRIX, MAA_TECHS, type MaaFailure, type MaaTech, type Verdict } from '../../simulation/maaOrchestrator'
import { useMaaChallengeScore } from '../../store/progressStore'
import { getActiveSteps, useExplorerStore } from '../../store/useExplorerStore'
import { MaaTierCards } from './MaaTierCards'
import { tr, tp } from '../../i18n'

const MARK: Record<Verdict, { sign: string; cls: string; label: string }> = {
  yes: { sign: '✓', cls: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200', label: 'protects' },
  no: { sign: '✕', cls: 'border-red-400/50 bg-red-500/15 text-red-300', get label() { return tr('maaMatrix.doesNotProtect') } },
  partial: { sign: 'partly', cls: 'border-amber-400/50 bg-amber-500/15 text-amber-200', get label() { return tr('maaMatrix.onlyPartly') } },
}

/** Jump to the first step of a chapter and play it. */
export function replayChapter(ch: 1 | 2 | 3 | 4) {
  const st = useExplorerStore.getState()
  const i = getActiveSteps(st).findIndex((s) => s.id === MAA_CHAPTER_STEP[ch])
  if (i >= 0) {
    st.goToStep(i)
    if (ch !== 4) st.play()
  }
}

/** The MAA matrix: failures × technologies. Click a cell for its reason or to replay its chapter. */
export function MaaMatrix({ onClose }: { onClose?: () => void }) {
  const [cell, setCell] = useState<{ f: MaaFailure; t: MaaTech }>({ f: 'human', t: 'Data Guard' })
  const best = useMaaChallengeScore((s) => s.best)
  const rounds = useMaaChallengeScore((s) => s.rounds)
  const c = MAA_MATRIX[cell.f][cell.t]
  const ch = FAILURE_CHAPTER[cell.f]
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">{tr('maaMatrix.theMaaMatrixWhichTechnologySaves')}</h2>
          <p className="text-xs text-slate-400">{tr('maaMatrix.eachTechnologyAnswersADifferentFailure')}</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-md border border-white/15 px-2 py-1 text-xs text-slate-300 hover:bg-white/10" aria-label={tr('maaMatrix.closeTheMatrix')}>
            {tr('maaMatrix.close')}
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-xs" aria-label={tr('maaMatrix.maaMatrix')}>
          <thead>
            <tr>
              <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('maaMatrix.failure')}</th>
              {MAA_TECHS.map((t) => (
                <th key={t} className="px-1 text-center text-[11px] font-semibold text-slate-200">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MAA_FAILURES.map((f) => (
              <tr key={f}>
                <th scope="row" className="whitespace-nowrap pr-2 text-left font-medium text-slate-200">
                  {FAILURE_LABEL[f]}
                </th>
                {MAA_TECHS.map((t) => {
                  const m = MARK[MAA_MATRIX[f][t].verdict]
                  const sel = cell.f === f && cell.t === t
                  return (
                    <td key={t} className="p-0">
                      <button
                        type="button"
                        onClick={() => setCell({ f, t })}
                        aria-pressed={sel}
                        aria-label={`${FAILURE_LABEL[f]}, ${t}: ${m.label}`}
                        className={`w-full rounded-md border py-1.5 text-center font-bold transition ${m.sign === 'partly' ? 'text-[11px] uppercase tracking-wide' : 'text-base'} ${m.cls} ${sel ? 'ring-2 ring-sky-300' : 'hover:brightness-125'}`}
                      >
                        {m.sign}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rounded-md border border-sky-400/30 bg-sky-500/[0.08] p-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
          {FAILURE_LABEL[cell.f]} × {cell.t}: {MARK[c.verdict].label}
        </div>
        <p className="mt-0.5 text-[13px] text-slate-100">{tp(c.reason)}</p>
        {ch ? (
          <button type="button" onClick={() => replayChapter(ch)} className="mt-1.5 rounded-md border border-sky-400/50 bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-100 hover:bg-sky-500/35">{tr('maaMatrix.replayChapter', { ch })}</button>
        ) : (
          <p className="mt-1 text-[11px] text-slate-400">{tr('maaMatrix.notAChapterOfTheGuided')}</p>
        )}
      </div>
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('maaMatrix.maaTiers')}</div>
        <MaaTierCards />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => useExplorerStore.getState().startMaaChallenge()}
          className="rounded-md border border-violet-400/60 bg-violet-500/25 px-3 py-1.5 text-sm font-bold text-violet-100 hover:bg-violet-500/40"
        >
          {tr('maaMatrix.challenge5RandomFailures')}
        </button>
        {best !== null && (
          <span className="text-xs text-slate-400">{tr('maaMatrix.bestScore', { best, rounds })}</span>
        )}
      </div>
    </div>
  )
}

/** The matrix as an overlay over the scene (summary step). */
export function MaaMatrixOverlay() {
  const show = useExplorerStore((s) => s.maaMatrixOpen && !s.maaChallenge && s.stepIndex >= 0 && getActiveSteps(s)[s.stepIndex]?.maa?.card === 'matrix')
  if (!show) return null
  return (
    <div className="absolute inset-0 z-[45] flex items-start justify-center overflow-y-auto bg-surface-3/70 p-3 backdrop-blur-[2px] md:items-center">
      <div className="w-full max-w-3xl rounded-xl border border-sky-400/30 bg-surface/95 p-4 shadow-2xl">
        <MaaMatrix onClose={() => useExplorerStore.getState().setMaaMatrixOpen(false)} />
      </div>
    </div>
  )
}
