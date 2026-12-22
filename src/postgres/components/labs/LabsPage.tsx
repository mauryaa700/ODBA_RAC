import { useModule } from '../../modules/useModule'
import { useExplorerStore } from '../../store/useExplorerStore'
import { PageShell } from '../pages/PageShell'
import { OracleBridgePanel } from '../ui/OracleBridgePanel'
import { VersionBadge } from '../ui/VersionBadge'
import { BloatLab } from './BloatLab'
import { MvccLab } from './MvccLab'
import { WraparoundLab } from './WraparoundLab'
import { LockLab } from './LockLab'
import { WalLab } from './WalLab'
import { UI } from '../../modules/postgres/data/ui'

/** Each lab id maps to its screen. Texts come from the module's data files. */
const LAB_SCREENS: Record<string, () => React.JSX.Element> = {
  mvcc: MvccLab,
  bloat: BloatLab,
  wraparound: WraparoundLab,
  locks: LockLab,
  wal: WalLab,
}

/** The Labs page: a card per lab, or the open lab (#/postgres/labs/<id>). */
export function LabsPage() {
  const { labs = [], text, pageBridges } = useModule()
  const labId = useExplorerStore((s) => s.labId)
  const openLab = useExplorerStore((s) => s.openLab)
  const Screen = labId ? LAB_SCREENS[labId] : undefined
  if (Screen && labs.some((l) => l.id === labId)) return <Screen />

  return (
    <PageShell title={UI.topBar.labs} intro={text.labsIntro ?? ''}>
      {pageBridges?.labs && (
        <div className="mb-6">
          <OracleBridgePanel bridge={pageBridges.labs} />
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        {labs.map((lab) => (
          <button
            key={lab.id}
            type="button"
            onClick={() => openLab(lab.id)}
            className="group flex flex-col rounded-xl border border-white/10 bg-surface/80 p-5 text-left transition hover:border-sky-400/50 hover:bg-surface-2"
          >
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-semibold text-white">{lab.title}</h3>
              {lab.since && <VersionBadge tag={lab.since} />}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{lab.summary}</p>
            <span className="mt-4 text-sm font-medium text-sky-300 group-hover:text-sky-200">{UI.labs.open}</span>
          </button>
        ))}
      </div>
    </PageShell>
  )
}
