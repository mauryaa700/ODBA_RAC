import type { MaaBadge } from '../../simulation/maaOrchestrator'
import { tr, tp } from '../../i18n'

const TONE: Record<string, string> = {
  get RAC() { return 'border-fuchsia-400/70 bg-fuchsia-500/15 text-fuchsia-100' },
  get 'Data Guard'() { return 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100' },
}
const tone = (by: string) => TONE[by] ?? 'border-amber-400/70 bg-amber-500/15 text-amber-100'
const CHAPTER: Record<string, string> = { get instance() { return tr('whoSavedYouBadge.ch1ServerCrash') }, site: 'Ch 2 · site disaster', get human() { return tr('whoSavedYouBadge.ch3HumanError') }, get corruption() { return tr('whoSavedYouBadge.blockCorruption') }, get maintenance() { return tr('whoSavedYouBadge.plannedMaintenance') } }

/** "Who saved you?" badges: one per failure that was survived, with its RPO and RTO. */
export function WhoSavedYouBadge({ badges, compact = false }: { badges: MaaBadge[]; compact?: boolean }) {
  if (!badges.length)
    return compact ? <span className="text-slate-500">{tr('whoSavedYouBadge.noIncidentYet')}</span> : <p className="text-xs text-slate-400">{tr('whoSavedYouBadge.noBadgeYetPlayTheChapter')}</p>
  if (compact)
    return (
      <span className="flex flex-wrap gap-1">
        {badges.map((b, i) => (
          <span key={i} className={`rounded-full border px-1.5 py-px font-sans text-[10px] font-bold ${tone(b.by)}`}>{tr('whoSavedYouBadge.savedBy', { by: b.by })}</span>
        ))}
      </span>
    )
  return (
    <div className="space-y-2">
      {badges.map((b, i) => (
        <div key={i} className={`rounded-lg border-2 p-2.5 ${tone(b.by)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-extrabold">{tr('whoSavedYouBadge.savedBy', { by: b.by })}</span>
            <span className="text-[10px] uppercase tracking-wider opacity-80">{CHAPTER[b.failure]}</span>
          </div>
          <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-[11px]">
            <span className="opacity-70">RPO</span>
            <span>{tp(b.rpo)}</span>
            <span className="opacity-70">RTO</span>
            <span>{tp(b.rto)}</span>
          </div>
          <p className="mt-1 text-[11px] leading-snug opacity-90">{tp(b.detail)}</p>
        </div>
      ))}
      <p className="text-[10px] text-slate-500">{tr('whoSavedYouBadge.timingsAreSimplifiedForTeaching')}</p>
    </div>
  )
}
