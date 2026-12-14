import { useExplorerStore } from '../../store/useExplorerStore'
import type { SimulationOptions } from '../../types'
import { PageShell } from './PageShell'
import { tr } from '../../i18n'

interface Side {
  title: string
  color: string
  summary: string
  watch: { scenarioId: string; options: Partial<SimulationOptions>; label: string }
}

interface Comparison {
  id: string
  title: string
  left: Side
  right: Side
  rows: { aspect: string; left: string; right: string }[]
  takeaway: string
}

const COMPARISONS: Comparison[] = [
  {
    id: 'parse',
    get title() { return tr('comparePage.softParseVsHardParse') },
    left: {
      get title() { return tr('comparePage.softParse') },
      color: '#35d07f',
      get summary() { return tr('comparePage.aShareableCursorForTheExact') },
      watch: { scenarioId: 'select-query', options: { softParse: true }, get label() { return tr('comparePage.watchASoftParse') } },
    },
    right: {
      get title() { return tr('comparePage.hardParse') },
      color: '#ff9a3c',
      get summary() { return tr('comparePage.noShareableCursorExistsSoThe') },
      watch: { scenarioId: 'select-query', options: { softParse: false }, get label() { return tr('comparePage.watchAHardParse') } },
    },
    rows: [
      { get aspect() { return tr('comparePage.libraryCacheLookup') }, get left() { return tr('comparePage.sqlIdFoundCursorShareable') }, get right() { return tr('comparePage.notFoundOrNotShareable') } },
      { get aspect() { return tr('comparePage.optimizerRuns') }, get left() { return tr('comparePage.noPlanReused') }, get right() { return tr('comparePage.yesComparesAccessPathsWithStatistics') } },
      { get aspect() { return tr('comparePage.cost') }, get left() { return tr('comparePage.cheapLittleCpuFewLatches') }, get right() { return tr('comparePage.expensiveCpuSharedPoolLatchesAnd') } },
      { get aspect() { return tr('comparePage.typicalCause') }, get left() { return tr('comparePage.sameSqlWithBindVariablesWhere') }, get right() { return tr('comparePage.literalsInSqlWhereEmpno7839') } },
      { get aspect() { return tr('comparePage.atScale') }, get left() { return tr('comparePage.scalesToThousandsOfExecutionsPer') }, get right() { return tr('comparePage.sharedPoolContentionOra04031High') } },
      { get aspect() { return tr('comparePage.howToSeeIt') }, get left() { return tr('comparePage.parseCountTotalRisesInV') }, get right() { return tr('comparePage.parseCountHardRisesHardParses') } },
      { get aspect() { return tr('comparePage.howToGetMoreOfIt') }, left: 'Bind variables, SESSION_CACHED_CURSORS', get right() { return tr('comparePage.avoidUseBindsOrCursorSharing') } },
    ],
    get takeaway() { return tr('comparePage.bindVariablesTurnThousandsOfHard') },
  },
  {
    id: 'server',
    get title() { return tr('comparePage.dedicatedServerVsSharedServer') },
    left: {
      get title() { return tr('comparePage.dedicatedServer') },
      color: '#ff9a3c',
      get summary() { return tr('comparePage.everyClientConnectionGetsItsOwn') },
      watch: { scenarioId: 'connect', options: { sharedServer: false }, get label() { return tr('comparePage.watchADedicatedConnection') } },
    },
    right: {
      get title() { return tr('comparePage.sharedServer') },
      color: '#ffc07a',
      get summary() { return tr('comparePage.dispatchersAcceptManyConnectionsASmall') },
      watch: { scenarioId: 'connect', options: { sharedServer: true }, get label() { return tr('comparePage.watchASharedServerConnection') } },
    },
    rows: [
      { get aspect() { return tr('comparePage.processes') }, get left() { return tr('comparePage.oneServerProcessPerConnection') }, get right() { return tr('comparePage.aFewDispatchersAPoolOf') } },
      { get aspect() { return tr('comparePage.listenerHandsTheConnectionTo') }, get left() { return tr('comparePage.aNewlySpawnedServerProcess') }, get right() { return tr('comparePage.theLeastLoadedDispatcherD000') } },
      { get aspect() { return tr('comparePage.sessionMemoryUga') }, get left() { return tr('comparePage.inThePrivatePga') }, get right() { return tr('comparePage.inTheSgaLargePool') } },
      { get aspect() { return tr('comparePage.requestPath') }, get left() { return tr('comparePage.clientServerProcessDirectly') }, get right() { return tr('comparePage.clientDispatcherRequestResponseQueuesSha') } },
      { get aspect() { return tr('comparePage.scalability') }, get left() { return tr('comparePage.limitedByProcessesAndRamPer') }, get right() { return tr('comparePage.manyMoreConnectionsPerServer') } },
      { get aspect() { return tr('comparePage.bestFor') }, get left() { return tr('comparePage.batchJobsLongQueriesDbaWork') }, get right() { return tr('comparePage.manyMostlyIdleOltpConnectionsWith') } },
      { get aspect() { return tr('comparePage.keyParameters') }, left: 'PROCESSES, PGA_AGGREGATE_TARGET', right: 'DISPATCHERS, SHARED_SERVERS, LARGE_POOL_SIZE' },
      { aspect: 'Seen in V$SESSION.SERVER', left: 'DEDICATED', get right() { return tr('comparePage.sharedOrNoneWhenIdle') } },
    ],
    get takeaway() { return tr('comparePage.dedicatedServerIsTheDefaultAnd') },
  },
]

/** Side-by-side comparisons of commonly confused concepts. */
export function ComparePage() {
  const openScenario = useExplorerStore((s) => s.openScenario)
  return (
    <PageShell
      title={tr('comparePage.compare')}
      intro={tr('comparePage.sideBySideExplanationsOfConcepts')}
    >
      <div className="space-y-12">
        {COMPARISONS.map((c) => (
          <section key={c.id}>
            <h3 className="mb-4 text-2xl font-semibold text-white">{c.title}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              {[c.left, c.right].map((side) => (
                <div key={side.title} className="rounded-xl border bg-surface-3/80 p-5" style={{ borderColor: `${side.color}55` }}>
                  <h4 className="text-lg font-semibold" style={{ color: side.color }}>
                    {side.title}
                  </h4>
                  <p className="mt-1 text-sm text-slate-300">{side.summary}</p>
                  <button
                    type="button"
                    onClick={() => openScenario(side.watch.scenarioId, { options: side.watch.options, play: true })}
                    className="mt-3 rounded-md border px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/10"
                    style={{ borderColor: `${side.color}88` }}
                  >
                    ▶ {side.watch.label}
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="bg-white/[0.04] text-left text-xs uppercase tracking-wider text-slate-400">
                    <th className="w-1/5 px-4 py-2.5 font-semibold">{tr('comparePage.aspect')}</th>
                    <th className="px-4 py-2.5 font-semibold" style={{ color: c.left.color }}>
                      {c.left.title}
                    </th>
                    <th className="px-4 py-2.5 font-semibold" style={{ color: c.right.color }}>
                      {c.right.title}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.aspect} className="border-t border-white/5 align-top">
                      <td className="px-4 py-2.5 font-medium text-slate-300">{r.aspect}</td>
                      <td className="px-4 py-2.5 text-slate-200">{r.left}</td>
                      <td className="px-4 py-2.5 text-slate-200">{r.right}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 rounded-lg border border-violet-400/30 bg-violet-500/[0.08] p-3 text-sm text-slate-200">
              <b className="text-violet-300">{tr('comparePage.takeaway')} </b>
              {c.takeaway}
            </p>
          </section>
        ))}
      </div>
    </PageShell>
  )
}
