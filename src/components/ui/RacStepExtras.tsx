import { useMemo } from 'react'
import type { ConsoleResult } from '../../engine/caseTypes'
import { runRacCommand } from '../../simulation/racConsole'
import { createRacState, decideSurvivors, replayRac, upNodes, WAIT_MS, type RacFix, type RacState } from '../../simulation/racSimulator'
import type { RacStepSpec } from '../../types'
import { getRacWorld, useExplorerStore } from '../../store/useExplorerStore'
import { tr } from '../../i18n'

/** Extras on a RAC Learn step: command output and the summary cards. */
export function RacStepExtras({ spec }: { spec: RacStepSpec }) {
  const rac = useExplorerStore((s) => getRacWorld(s))
  return (
    <div className="space-y-3">
      {spec.clientsButton && <AddClients service={spec.clientsButton} />}
      {spec.card === 'tour' && <TourCard rac={rac} />}
      {spec.card === 'scan' && <ScanCard rac={rac} />}
      {spec.card === 'transfers' && <TransfersCard rac={rac} />}
      {spec.card === 'recovery' && <RecoveryCard rac={rac} />}
      {spec.card === 'splitbrain' && <SplitBrainCard />}
      {spec.card === 'hotfix' && <HotFixCard rac={rac} applied={!!spec.applyFix} />}
      {spec.cmd && <CommandOutput rac={rac} command={spec.cmd} />}
    </div>
  )
}

export function ConsoleOutput({ prompt, command, result }: { prompt: string; command: string; result: ConsoleResult }) {
  return (
    <pre className="scroll-thin max-h-64 overflow-auto rounded-md border border-white/10 bg-black/60 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-slate-200">
      <span className="text-sky-300">
        {prompt}
        {command}
      </span>
      {'\n'}
      {result.text && <span className={result.error ? 'text-red-300' : ''}>{result.text.join('\n')}</span>}
      {result.columns && result.rows && (
        <>
          {formatTable(result.columns, result.rows)}
          {'\n'}
        </>
      )}
      {result.message && <span className={result.error ? 'text-red-300' : 'text-slate-400'}>{result.message}</span>}
    </pre>
  )
}

export function formatTable(columns: string[], rows: string[][]): string {
  const w = columns.map((c, i) => Math.max(c.length, ...rows.map((r) => (r[i] ?? '').length)))
  const line = (cells: string[]) => cells.map((c, i) => (c ?? '').padEnd(w[i])).join(' ')
  return [line(columns), w.map((n) => '-'.repeat(n)).join(' '), ...rows.map(line)].join('\n')
}

export const promptFor = (command: string) => (/^select\b/i.test(command.trim()) ? 'SQL> ' : '$ ')

function CommandOutput({ rac, command }: { rac: RacState; command: string }) {
  const result = useMemo(() => runRacCommand(rac, command).result, [rac, command])
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('racStepExtras.outputAtThisStepSimulated')}</div>
      <ConsoleOutput prompt={promptFor(command)} command={command} result={result} />
    </div>
  )
}

const th = 'border-b border-white/10 px-2 py-1 text-left font-semibold text-slate-300'
const td = 'border-b border-white/5 px-2 py-1 align-top text-slate-200'

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-white/10">
      <table className="w-full text-[11px]">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={td}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TourCard({ rac }: { rac: RacState }) {
  return (
    <Table
      head={[tr('racStepExtras.instance'), tr('racStepExtras.node'), tr('racStepExtras.redoThread'), tr('racStepExtras.undo'), tr('racStepExtras.services')]}
      rows={rac.nodes.map((n) => [n.instance, n.name, `thread ${n.id}`, `UNDOTBS${n.id}`, rac.services.filter((v) => v.running.includes(n.id)).map((v) => v.name).join(', ') || '—'])}
    />
  )
}

function AddClients({ service }: { service: string }) {
  const extra = useExplorerStore((s) => s.racExtraClients)
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => useExplorerStore.getState().addRacClients(4)} className="rounded-md border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-100 hover:bg-sky-500/30">{tr('racStepExtras.add4Clients', { service })}</button>
      {extra > 0 && <span className="text-[11px] text-slate-400">{tr('racStepExtras.extraClientsAdded', { extra })}</span>}
    </div>
  )
}

function ScanCard({ rac }: { rac: RacState }) {
  const last = rac.sessions.at(-1)
  return (
    <div className="space-y-2">
      {last?.route && (
        <div className="rounded-md border border-fuchsia-400/30 bg-fuchsia-500/[0.07] p-2.5 text-[11px] text-fuchsia-100">
          <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-fuchsia-300">{tr('racStepExtras.routeOfTheLastConnection')}</div>
          {last.route}
        </div>
      )}
      <Table
        head={[tr('racStepExtras.instance'), tr('racStepExtras.servicesRunning'), tr('racStepExtras.sessionsLoad')]}
        rows={rac.nodes.map((n) => [n.instance, rac.services.filter((v) => v.running.includes(n.id)).map((v) => v.name).join(', ') || '—', rac.sessions.filter((x) => x.node === n.id).length])}
      />
    </div>
  )
}

function TransfersCard({ rac }: { rac: RacState }) {
  const t = rac.lastTransfer
  return (
    <div className="space-y-2">
      {t && (
        <div className="rounded-md border border-sky-400/30 bg-sky-500/[0.07] p-2.5 text-[11px] text-sky-100">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">{tr('racStepExtras.lastRequest')}</div>
          <b>{t.block}</b> {tr('racStepExtras.forOrcl')}{t.requester}: {t.type}
          <div className="text-slate-300">
            {tr('racStepExtras.path')} {t.path.map((x) => `orcl${x}`).join(' → ')}
            {t.type.includes('disk') ? ` ${tr('racStepExtras.dataFiles')}` : ''} {tr('racStepExtras.waitEvent')} <b>{t.event}</b> (~{WAIT_MS[t.event]} {tr('racStepExtras.msSimplified')}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-sky-400/40 bg-sky-500/[0.08] p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">{tr('racStepExtras.overTheInterconnect')}</div>
          <div className="text-lg font-bold text-white">{Math.round(rac.stats.icBlocks)}</div>
          <div className="text-[10.5px] text-slate-300">{tr('racStepExtras.blocksShippedByLmsNoDisk')}</div>
        </div>
        <div className="rounded-md border border-emerald-400/40 bg-emerald-500/[0.08] p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">{tr('racStepExtras.fromDisk')}</div>
          <div className="text-lg font-bold text-white">{Math.round(rac.stats.diskReads)}</div>
          <div className="text-[10.5px] text-slate-300">{tr('racStepExtras.blocksNoInstanceHadCached')}</div>
        </div>
      </div>
      <Table
        head={[tr('racStepExtras.block'), tr('racStepExtras.masterGrd'), tr('racStepExtras.currentVersion'), tr('racStepExtras.crCopies')]}
        rows={rac.blocks.map((b) => [b.label, `orcl${b.master}`, b.current ? `orcl${b.current}` : tr('racStepExtras.diskOnly'), b.cr.map((x) => `orcl${x}`).join(', ') || '—'])}
      />
    </div>
  )
}

const PHASES = ['remaster', 'roll forward', 'roll back', 'done'] as const
function RecoveryCard({ rac }: { rac: RacState }) {
  const r = rac.recovery
  if (!r) return null
  const at = PHASES.indexOf(r.phase)
  const labels = [tr('racStepExtras.grdReconfigurationBrownoutRemastering'), tr('racStepExtras.rollForwardReadRedoThread', { thread: r.thread }), tr('racStepExtras.rollBackWith', { undo: r.undo }), tr('racStepExtras.recoveryComplete')]
  return (
    <div className="rounded-md border border-amber-400/30 bg-amber-500/[0.06] p-2.5 text-[11px]">
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">{tr('racStepExtras.instanceRecoveryOfOrclBySmon', { failed: r.failed, by: r.by })}</div>
      <ol className="space-y-0.5">
        {labels.map((l, i) => (
          <li key={l} className={i < at || r.phase === 'done' ? 'text-emerald-300' : i === at ? 'font-semibold text-amber-200' : 'text-slate-500'}>
            {i < at || r.phase === 'done' ? '✓' : i === at ? '▶' : '○'} {l}
          </li>
        ))}
      </ol>
      <div className="mt-1 text-slate-400">{tr('racStepExtras.survivingInstancesStillOpenTimingsSimpli', { v1: upNodes(rac).map((n) => n.instance).join(', ') })}</div>
    </div>
  )
}

function SplitBrainCard() {
  const cases: [string, number[][]][] = [
    [tr('racStepExtras.n2NodesInterconnectCut'), [[1], [2]]],
    [tr('racStepExtras.n3NodesNode1Isolated'), [[1], [2, 3]]],
    [tr('racStepExtras.n3NodesNode3Isolated'), [[1, 2], [3]]],
    [tr('racStepExtras.n4NodesSplit22'), [[1, 2], [3, 4]]],
  ]
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{tr('racStepExtras.whoSurvivesASplitVotingDisks')}</div>
      <Table
        head={[tr('racStepExtras.situation'), tr('racStepExtras.subClusters'), tr('racStepExtras.survivors')]}
        rows={cases.map(([label, groups]) => [label, groups.map((g) => `{${g.join(',')}}`).join(' vs '), `{${decideSurvivors(groups as (1 | 2 | 3)[][]).join(',')}}`])}
      />
      <div className="mt-1 text-[10.5px] text-slate-400">{tr('racStepExtras.ruleTheLargestSubClusterSurvives')}</div>
    </div>
  )
}

const FIX_LABEL: Record<RacFix, string> = {
  sequence: 'Sequence CACHE 1000 NOORDER',
  get reverse() { return tr('racStepExtras.reverseKeyIndex') },
  get hash() { return tr('racStepExtras.hashPartitionedIndex') },
  get service() { return tr('racStepExtras.serviceBasedPartitioning') },
}

function HotFixCard({ rac, applied }: { rac: RacState; applied: boolean }) {
  const fix = useExplorerStore((s) => s.racFix)
  const before = useMemo(() => replayRac(createRacState({ nodes: 2, txPerSec: 400 }), [{ type: 'setWorkload', workload: 'hot' }, { type: 'tick', seconds: 10 }]).rates, [])
  const fixed = rac.sequence.order === false || rac.indexType !== 'normal' || rac.affinity
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={tr('racStepExtras.hotBlockFix')}>
        {(Object.keys(FIX_LABEL) as RacFix[]).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={fix === f}
            onClick={() => useExplorerStore.getState().setRacFix(f)}
            className={`rounded-md border px-2 py-1 text-[11px] ${fix === f ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
          >
            {FIX_LABEL[f]}
          </button>
        ))}
      </div>
      {!applied && !fixed && <div className="text-[10.5px] text-slate-400">{tr('racStepExtras.theChosenFixIsAppliedAt')}</div>}
      <Table
        head={['', tr('racStepExtras.withoutFix'), fixed ? tr('racStepExtras.with', { v0: FIX_LABEL[fix] }) : tr('racStepExtras.now')]}
        rows={[
          [tr('racStepExtras.interconnectBlocksS'), Math.round(before.icBlocks), Math.round(rac.rates.icBlocks)],
          [tr('racStepExtras.gcBufferBusyWaitsS'), Math.round(before.busy), Math.round(rac.rates.busy)],
          [tr('racStepExtras.insertsS'), Math.round(before.inserts), Math.round(rac.rates.inserts)],
        ]}
      />
      <div className="text-[10.5px] text-slate-400">
        {tr('racStepExtras.sequence')} {rac.sequence.order ? 'ORDER' : 'NOORDER'} CACHE {rac.sequence.cache} {tr('racStepExtras.index')} {rac.indexType} · {rac.affinity ? tr('racStepExtras.appOnOneInstance') : tr('racStepExtras.appOnAllInstances')} {tr('racStepExtras.simplifiedModel')}
      </div>
    </div>
  )
}
