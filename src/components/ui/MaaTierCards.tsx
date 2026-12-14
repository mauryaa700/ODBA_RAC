import { tr } from '../../i18n'
/** MAA reference architectures (Oracle's Bronze, Silver, Gold and Platinum tiers). */
const TIERS = [
  {
    get name() { return tr('maaTierCards.bronze') },
    color: 'border-orange-400/60 bg-orange-500/[0.08] text-orange-100',
    get adds() { return tr('maaTierCards.singleInstanceRmanBackupsFlashbackOracle') },
    get protects() { return tr('maaTierCards.humanErrorCorruptionFromBackupA') },
  },
  {
    get name() { return tr('maaTierCards.silver') },
    color: 'border-slate-300/60 bg-slate-300/[0.08] text-slate-100',
    get adds() { return tr('maaTierCards.racOrRacOneNodeClusterware') },
    get protects() { return tr('maaTierCards.instanceAndServerFailuresInSeconds') },
  },
  {
    get name() { return tr('maaTierCards.gold') },
    color: 'border-yellow-400/60 bg-yellow-500/[0.08] text-yellow-100',
    get adds() { return tr('maaTierCards.dataGuardActiveDataGuardIn') },
    get protects() { return tr('maaTierCards.siteDisastersAndStorageCorruptionAbmr') },
  },
  {
    get name() { return tr('maaTierCards.platinum') },
    color: 'border-cyan-300/60 bg-cyan-400/[0.08] text-cyan-100',
    get adds() { return tr('maaTierCards.goldengateActiveActiveEditionBasedRedefi') },
    get protects() { return tr('maaTierCards.nearZeroDowntimeForUpgradesAnd') },
  },
]

export function MaaTierCards() {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {TIERS.map((t) => (
        <div key={t.name} className={`rounded-lg border p-2.5 ${t.color}`}>
          <div className="text-sm font-extrabold">{t.name}</div>
          <div className="mt-0.5 text-[11px] font-semibold opacity-90">{t.adds}</div>
          <p className="mt-1 text-[11px] leading-snug text-slate-300">{t.protects}</p>
        </div>
      ))}
    </div>
  )
}
