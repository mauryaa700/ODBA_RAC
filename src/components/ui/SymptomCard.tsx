import type { Case } from '../../engine/caseTypes'
import { useEffect } from 'react'
import { tr } from '../../i18n'
import { narrationActive, speakText } from '../../narration'
import { SpeakButton } from './SpeakButton'

/** What voice-over reads for a case: only the ticket (never hints or the answer). */
export const symptomNarration = (c: Case) => [tr('symptomCard.spokenFrom', { reporter: c.symptom.reporter }), c.symptom.message, c.symptom.errorText ?? ''].filter(Boolean).join('. ')

/** The incoming ticket: who reported it, what they see, when, and any error text. */
export function SymptomCard({ caseDef, autoRead = false }: { caseDef: Case; autoRead?: boolean }) {
  const { symptom } = caseDef
  useEffect(() => {
    if (autoRead && narrationActive()) void speakText(`case/${caseDef.id}/symptom`, symptomNarration(caseDef))
  }, [autoRead, caseDef])
  return (
    <section aria-label={tr('symptomCard.symptom')} className="relative min-w-0 flex-1 overflow-hidden rounded-lg border border-amber-300/30 bg-warn-surface/80 px-4 py-2.5 pl-6">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[repeating-linear-gradient(180deg,#fbbf24_0_6px,transparent_6px_10px)]" />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[11px] uppercase tracking-wider text-amber-300">
        <span className="font-semibold">{tr('symptomCard.ticket')}</span>
        <span>{symptom.time}</span>
        <span className="normal-case tracking-normal text-amber-100/80">{tr('symptomCard.from', { reporter: symptom.reporter })}</span>
        <span className="ml-auto rounded border border-amber-300/30 px-1.5 py-px text-[10px] text-amber-200">{tr(`difficulty.${caseDef.difficulty}`)}</span>
        <span className="normal-case tracking-normal">
          <SpeakButton id={`case/${caseDef.id}/symptom`} speak={() => speakText(`case/${caseDef.id}/symptom`, symptomNarration(caseDef))} label={tr('narration.readTicket')} />
        </span>
      </div>
      <p className="mt-1 text-sm leading-snug text-amber-50">“{symptom.message}”</p>
      {symptom.errorText && <p className="mt-1 font-mono text-xs text-red-300">{symptom.errorText}</p>}
    </section>
  )
}
