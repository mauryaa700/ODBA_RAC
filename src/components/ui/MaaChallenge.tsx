import { FAILURE_LABEL, MAA_TECHS, type MaaTech } from '../../simulation/maaOrchestrator'
import { useMaaChallengeScore } from '../../store/progressStore'
import { useExplorerStore } from '../../store/useExplorerStore'
import { tr, tp } from '../../i18n'

const TECH_HINT: Record<MaaTech, string> = {
  get RAC() { return tr('maaChallenge.moreInstancesOnSharedStorage') },
  get 'Data Guard'() { return tr('maaChallenge.aStandbyCopyInAnotherSite') },
  get Flashback() { return tr('maaChallenge.rewindUsingTheRecycleBinFlashback') },
  get RMAN() { return tr('maaChallenge.restoreAndRecoverFromBackups') },
}

/**
 * Challenge mode: five rounds, one random failure each (no labels: read the scene and the HUD).
 * The right technology plays its recovery in the scene; a wrong one explains why it won't help.
 */
export function MaaChallenge() {
  const c = useExplorerStore((s) => s.maaChallenge)
  const best = useMaaChallengeScore((s) => s.best)
  if (!c) return null
  const { pickMaaTech, nextMaaRound, closeMaaChallenge, startMaaChallenge, revealMaaAnswer } = useExplorerStore.getState()
  const last = c.round === c.order.length - 1
  return (
    <div className="absolute inset-x-2 bottom-2 z-[46] flex justify-center md:inset-x-auto md:right-3 md:bottom-3 md:w-[25rem]" role="dialog" aria-label={tr('maaChallenge.maaChallenge')}>
      <div className="w-full rounded-xl border border-violet-400/50 bg-surface-3/95 p-3.5 shadow-2xl backdrop-blur">
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-violet-300">
          <span>{tr('maaChallenge.challengeRoundOf', { v1: Math.min(c.round + 1, c.order.length), length: c.order.length })}</span>
          <span>{tr('maaChallenge.score', { score: c.score, length: c.order.length })}</span>
        </div>
        {c.done ? (
          <div className="space-y-2">
            <div className="text-lg font-extrabold text-white">{tr('maaChallenge.youScored', { score: c.score, length: c.order.length })}</div>
            <ul className="space-y-0.5 text-xs">
              {c.answers.map((a, i) => (
                <li key={i} className={a.right ? 'text-emerald-300' : 'text-red-300'}>
                  {a.right ? '✓' : '✕'} {FAILURE_LABEL[a.failure]}{tr('maaChallenge.youChose')} {a.tech}
                </li>
              ))}
            </ul>
            {best !== null && <p className="text-[11px] text-slate-400">{tr('maaChallenge.bestScoreSavedOnThisDevice', { best, length: c.order.length })}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={startMaaChallenge} className="rounded-md border border-violet-400/60 bg-violet-500/25 px-3 py-1.5 text-xs font-bold text-violet-100 hover:bg-violet-500/40">
                {tr('maaChallenge.playAgain')}
              </button>
              <button type="button" onClick={closeMaaChallenge} className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10">
                {tr('maaChallenge.close')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">{tr('maaChallenge.somethingJustHappenedLookAtThe')}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {MAA_TECHS.map((t) => {
                const picked = c.picked === t
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={!!c.picked}
                    onClick={() => pickMaaTech(t)}
                    className={`rounded-md border px-2 py-1.5 text-left transition disabled:cursor-default ${
                      picked ? (c.right ? 'border-emerald-400 bg-emerald-500/25' : 'animate-[shake_0.4s] border-red-400 bg-red-500/25') : 'border-white/15 bg-white/[0.04] hover:bg-white/10 disabled:opacity-50'
                    }`}
                  >
                    <div className="text-sm font-bold text-white">{t}</div>
                    <div className="text-[10.5px] text-slate-400">{TECH_HINT[t]}</div>
                  </button>
                )
              })}
            </div>
            {c.picked && (
              <div className={`rounded-md border p-2 text-[12.5px] leading-snug ${c.right ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-100' : 'border-red-400/50 bg-red-500/10 text-red-100'}`}>
                <div className="font-bold">{c.right ? tr('maaChallenge.rightSavesYou', { picked: c.picked }) : tr('maaChallenge.wonTHelpHere', { picked: c.picked })}</div>
                <p className="mt-0.5">{tp(c.reason)}</p>
                <p className="mt-0.5 text-[11px] opacity-80">{tr('maaChallenge.theFailureWas', { v1: FAILURE_LABEL[c.order[c.round]] })}</p>
              </div>
            )}
            {c.picked && (
              <div className="flex flex-wrap gap-2">
                {c.right === false && !c.revealed && (
                  <button type="button" onClick={revealMaaAnswer} className="rounded-md border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/35">
                    {tr('maaChallenge.showTheRightRecovery')}
                  </button>
                )}
                <button type="button" onClick={nextMaaRound} className="rounded-md border border-violet-400/60 bg-violet-500/25 px-3 py-1.5 text-xs font-bold text-violet-100 hover:bg-violet-500/40">
                  {last ? tr('maaChallenge.seeMyScore') : tr('maaChallenge.nextRound')}
                </button>
              </div>
            )}
            <button type="button" onClick={closeMaaChallenge} className="text-[11px] text-slate-500 underline hover:text-slate-300">
              {tr('maaChallenge.quitTheChallenge')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
