import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RAC_HELP } from '../../simulation/racConsole'
import { nodeById, type IndexType, type NodeId, type RacAction, type Workload } from '../../simulation/racSimulator'
import { useExplorerStore } from '../../store/useExplorerStore'
import { ConsoleOutput, promptFor } from './RacStepExtras'
import { Toggle } from './Toggle'
import { tr } from '../../i18n'

/** Ticks the RAC Sandbox simulator in real time (× speed) while the Sandbox is open and not paused. */
export function useRacSandboxClock() {
  const sandbox = useExplorerStore((s) => s.sceneMode === 'rac' && s.scenarioId === 'rac-sandbox')
  const paused = useExplorerStore((s) => s.racPaused)
  useEffect(() => {
    if (!sandbox || paused) return
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const dt = Math.min(1, (now - last) / 1000) * useExplorerStore.getState().speed
      last = now
      useExplorerStore.getState().racAct({ type: 'tick', seconds: dt })
    }, 250)
    return () => window.clearInterval(id)
  }, [sandbox, paused])
}

const btn =
  'rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40'
const danger = 'rounded-md border border-red-400/40 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-200 transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40'
const sel = 'rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-slate-100'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{title}</div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

function Radio<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`rounded-md border px-2 py-1 text-[11px] ${value === v ? 'border-sky-400 bg-sky-500/25 text-sky-100' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

/** RAC Sandbox: every control drives the simulator; the console (srvctl, crsctl, olsnodes, GV$) does the same. */
export function RacSandboxPanel() {
  useRacSandboxClock()
  const rac = useExplorerStore((s) => s.racSandbox)
  const paused = useExplorerStore((s) => s.racPaused)
  const grd = useExplorerStore((s) => s.racGrd)
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)
  const [svc, setSvc] = useState('OLTP')
  const [via, setVia] = useState<'scan' | 'host'>('scan')
  const [newSvc, setNewSvc] = useState('BATCH')
  const [pref, setPref] = useState<NodeId[]>([1, 2])
  const [reloc, setReloc] = useState({ name: 'OLTP', to: 2 as NodeId })
  const [req, setReq] = useState({ node: 2 as NodeId, block: 'b42', mode: 'current' as 'current' | 'cr' })
  const { racAct, setRacPaused, racReset, setRacGrd } = useExplorerStore.getState()

  const act = (a: RacAction) => {
    const r = racAct(a)
    if (r.error) setToast({ text: r.error, error: true })
    else if (r.message) setToast({ text: r.message, error: false })
    else setToast(null)
  }
  const ids = rac.nodes.map((n) => n.id)
  const service = rac.services.find((v) => v.name === reloc.name)

  return (
    <div className="space-y-3 rounded-lg border border-amber-400/30 bg-amber-400/[0.05] p-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">{tr('racSandboxPanel.racSandbox')}</div>
          <div className="text-[11px] text-slate-400">{tr('racSandboxPanel.liveSimulationTSMisscountS', { v1: rac.t.toFixed(0), misscount: rac.misscount })}</div>
        </div>
        <div className="flex gap-1.5">
          <button type="button" className={btn} onClick={() => setRacPaused(!paused)}>
            {paused ? tr('racSandboxPanel.resume') : tr('racSandboxPanel.pause')}
          </button>
          <button type="button" className={btn} onClick={() => (racReset(), setToast(null))}>
            {tr('racSandboxPanel.reset')}
          </button>
        </div>
      </div>

      {toast && (
        <div role="status" className={`rounded-md border px-2.5 py-1.5 text-[11px] ${toast.error ? 'border-red-400/40 bg-red-950/60 text-red-200' : 'border-emerald-400/30 bg-emerald-950/50 text-emerald-200'}`}>
          {toast.text}
        </div>
      )}

      <Group title={tr('racSandboxPanel.nodes')}>
        <button type="button" className={btn} disabled={rac.nodes.length >= 3} onClick={() => act({ type: 'addNode' })}>
          {tr('racSandboxPanel.addNode3')}
        </button>
        <button type="button" className={btn} disabled={rac.nodes.length < 3} onClick={() => act({ type: 'removeNode' })}>
          {tr('racSandboxPanel.removeNode3')}
        </button>
      </Group>
      <div className="space-y-1">
        {rac.nodes.map((n) => (
          <div key={n.id} className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="w-24 font-mono text-slate-300">
              {n.name} <span className={n.state === 'UP' ? 'text-emerald-300' : 'text-red-300'}>{n.powered ? n.state : 'OFF'}</span>
            </span>
            {n.powered && n.state !== 'REBOOTING' && n.state !== 'STARTING' ? (
              <button type="button" className={danger} onClick={() => act({ type: 'killNode', node: n.id })}>
                {tr('racSandboxPanel.kill')}
              </button>
            ) : (
              <button type="button" className={btn} disabled={n.powered && n.state !== 'DOWN'} onClick={() => act({ type: 'restartNode', node: n.id })}>
                {tr('racSandboxPanel.restart')}
              </button>
            )}
            <button type="button" className={n.icUp ? danger : btn} onClick={() => act({ type: n.icUp ? 'cutInterconnect' : 'restoreInterconnect', node: n.id })}>
              {n.icUp ? tr('racSandboxPanel.interconnectNic') : tr('racSandboxPanel.fixInterconnectNic')}
            </button>
            <button type="button" className={n.publicUp ? danger : btn} onClick={() => act({ type: n.publicUp ? 'cutPublic' : 'restorePublic', node: n.id })}>
              {n.publicUp ? tr('racSandboxPanel.publicNic') : tr('racSandboxPanel.fixPublicNic')}
            </button>
          </div>
        ))}
      </div>
      <Group title={tr('racSandboxPanel.networks')}>
        <button type="button" className={danger} onClick={() => act({ type: 'cutInterconnect' })}>
          {tr('racSandboxPanel.cutTheWholeInterconnect')}
        </button>
        <button type="button" className={btn} onClick={() => act({ type: 'restoreInterconnect' })}>
          {tr('racSandboxPanel.restoreInterconnect')}
        </button>
      </Group>

      <Group title={tr('racSandboxPanel.clients')}>
        <select aria-label={tr('racSandboxPanel.service')} className={sel} value={svc} onChange={(e) => setSvc(e.target.value)}>
          {rac.services.map((v) => (
            <option key={v.name}>{v.name}</option>
          ))}
        </select>
        <Radio label={tr('racSandboxPanel.howClientsConnect')} value={via} onChange={setVia} options={[['scan', tr('racSandboxPanel.viaScanFanTaf')], ['host', tr('racSandboxPanel.viaNode1HostName')]]} />
        <button type="button" className={btn} onClick={() => act({ type: 'addClients', count: 4, service: svc, via, host: 1, failover: via === 'scan' })}>
          {tr('racSandboxPanel.add4Clients')}
        </button>
      </Group>

      <Group title={tr('racSandboxPanel.services')}>
        <input aria-label={tr('racSandboxPanel.newServiceName')} value={newSvc} maxLength={12} onChange={(e) => setNewSvc(e.target.value.replace(/[^\w]/g, ''))} className={`${sel} w-20 font-mono`} />
        {ids.map((i) => (
          <label key={i} className="flex items-center gap-1 text-[11px] text-slate-300">
            <input type="checkbox" checked={pref.includes(i)} onChange={(e) => setPref(e.target.checked ? [...pref, i] : pref.filter((x) => x !== i))} />
            {tr('racSandboxPanel.orcl')}{i}
          </label>
        ))}
        <button type="button" className={btn} disabled={!newSvc || !pref.length} onClick={() => act({ type: 'createService', name: newSvc, preferred: pref.filter((x) => ids.includes(x)), available: ids.filter((x) => !pref.includes(x)) })}>
          {tr('racSandboxPanel.create')}
        </button>
      </Group>
      <Group title={tr('racSandboxPanel.relocateAService')}>
        <select aria-label={tr('racSandboxPanel.serviceToRelocate')} className={sel} value={reloc.name} onChange={(e) => setReloc({ ...reloc, name: e.target.value })}>
          {rac.services.map((v) => (
            <option key={v.name}>{v.name}</option>
          ))}
        </select>
        <span className="text-[11px] text-slate-400">{tr('racSandboxPanel.fromOrclTo', { v1: service?.running[0] ?? '?' })}</span>
        <select aria-label={tr('racSandboxPanel.targetInstance')} className={sel} value={reloc.to} onChange={(e) => setReloc({ ...reloc, to: Number(e.target.value) as NodeId })}>
          {ids.map((i) => (
            <option key={i} value={i}>{tr('racSandboxPanel.orcl2', { i })}</option>
          ))}
        </select>
        <button type="button" className={btn} disabled={!service?.running.length} onClick={() => service && act({ type: 'relocateService', name: service.name, from: service.running[0], to: reloc.to })}>
          {tr('racSandboxPanel.relocate')}
        </button>
      </Group>

      <Group title={tr('racSandboxPanel.workload')}>
        <Radio<Workload> label={tr('racSandboxPanel.workload')} value={rac.workload} onChange={(w) => act({ type: 'setWorkload', workload: w })} options={[['idle', tr('racSandboxPanel.idle')], ['own', tr('racSandboxPanel.eachInstanceOnItsOwnData')], ['hot', tr('racSandboxPanel.sharedHotBlocksInserts')]]} />
      </Group>
      <label className="block text-[11px] text-slate-300">
        {tr('racSandboxPanel.insertsPerSecondWholeCluster')} <b className="text-white">{rac.txPerSec}</b>
        <input type="range" min={0} max={1000} step={50} value={rac.txPerSec} onChange={(e) => act({ type: 'setTxRate', perSec: Number(e.target.value) })} className="w-full" />
      </label>
      <Group title={tr('racSandboxPanel.hotBlockFixes')}>
        <select aria-label={tr('racSandboxPanel.sequenceCache')} className={sel} value={rac.sequence.cache} onChange={(e) => act({ type: 'setSequence', cache: Number(e.target.value) })}>
          {[20, 100, 1000].map((c) => (
            <option key={c} value={c}>
              CACHE {c}
            </option>
          ))}
        </select>
        <Toggle checked={rac.sequence.order} onChange={(v) => act({ type: 'setSequence', order: v })} label={tr('racSandboxPanel.sequenceOrder')} />
        <Radio<IndexType> label={tr('racSandboxPanel.indexType')} value={rac.indexType} onChange={(i) => act({ type: 'setIndexType', index: i })} options={[['normal', tr('racSandboxPanel.normalBTree')], ['reverse', tr('racSandboxPanel.reverseKey')], ['hash', tr('racSandboxPanel.hashPartitioned')]]} />
        <Toggle checked={rac.affinity} onChange={(v) => act({ type: 'setAffinity', on: v })} label={tr('racSandboxPanel.serviceBasedPartitioning')} />
      </Group>

      <Group title={tr('racSandboxPanel.cacheFusionByHand')}>
        <select aria-label={tr('racSandboxPanel.requestingInstance')} className={sel} value={req.node} onChange={(e) => setReq({ ...req, node: Number(e.target.value) as NodeId })}>
          {ids.map((i) => (
            <option key={i} value={i}>{tr('racSandboxPanel.orclNeeds', { i })}</option>
          ))}
        </select>
        <select aria-label={tr('racSandboxPanel.block')} className={sel} value={req.block} onChange={(e) => setReq({ ...req, block: e.target.value })}>
          {rac.blocks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <Radio label={tr('racSandboxPanel.mode')} value={req.mode} onChange={(m) => setReq({ ...req, mode: m })} options={[['current', 'current'], ['cr', 'CR']]} />
        <button type="button" className={btn} onClick={() => act({ type: 'requestBlock', ...req })}>
          {tr('racSandboxPanel.request')}
        </button>
        <Toggle checked={grd} onChange={setRacGrd} label={tr('racSandboxPanel.grdOverlay')} />
      </Group>
      {rac.lastTransfer && (
        <div className="text-[10.5px] text-slate-400">
          {tr('racSandboxPanel.last')} {rac.lastTransfer.block} {tr('racSandboxPanel.orcl3')}{rac.lastTransfer.requester}: <b className="text-sky-200">{rac.lastTransfer.event}</b> ({rac.lastTransfer.path.map((x) => `orcl${x}`).join(' → ')})
          {nodeById(rac, rac.lastTransfer.requester)?.state !== 'UP' ? ` ${tr('racSandboxPanel.instanceNowDown')}` : ''}
        </div>
      )}

      <RacConsole />
      <EventLog />
    </div>
  )
}

/** The live command line: srvctl, crsctl, olsnodes and GV$ queries. */
export function RacConsole() {
  const transcript = useExplorerStore((s) => s.racConsole)
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [hi, setHi] = useState(-1)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight })
  }, [transcript])
  const run = (cmd: string) => {
    if (!cmd.trim()) return
    useExplorerStore.getState().racCommand(cmd)
    setHistory((h) => [...h, cmd])
    setHi(-1)
    setInput('')
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{tr('racSandboxPanel.console')}</div>
        <div className="flex flex-wrap justify-end gap-1">
          {['srvctl status database -d orcl', 'crsctl stat res -t', 'olsnodes -n -s', 'SELECT inst_id, instance_name, status, thread# FROM gv$instance', 'help'].map((c) => (
            <button key={c} type="button" className="rounded border border-white/10 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300 hover:bg-white/10" onClick={() => run(c)}>
              {c.length > 28 ? `${c.slice(0, 26)}…` : c}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="scroll-thin h-60 space-y-1 overflow-auto rounded-md border border-white/10 bg-black/70 p-1.5" aria-live="polite">
        {transcript.length === 0 && <div className="whitespace-pre p-1 font-mono text-[10.5px] text-slate-500">{tr('racSandboxPanel.oracleNode1SimulatedTypeHelpFor')}</div>}
        {transcript.map((t, i) => (
          <ConsoleOutput key={i} prompt={promptFor(t.input)} command={t.input} result={t.result} />
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(input)
        }}
        className="flex items-center gap-1.5"
      >
        <span className="font-mono text-[11px] text-sky-300">$</span>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && history.length) {
              e.preventDefault()
              const j = hi < 0 ? history.length - 1 : Math.max(0, hi - 1)
              setHi(j)
              setInput(history[j])
            }
            if (e.key === 'ArrowDown' && hi >= 0) {
              e.preventDefault()
              const j = hi + 1
              if (j >= history.length) {
                setHi(-1)
                setInput('')
              } else {
                setHi(j)
                setInput(history[j])
              }
            }
            e.stopPropagation()
          }}
          placeholder={tr('racSandboxPanel.eGSrvctlRelocateServiceD')}
          aria-label={tr('racSandboxPanel.clusterCommand')}
          spellCheck={false}
          className="min-w-0 flex-1 rounded border border-white/10 bg-black/50 px-2 py-1 font-mono text-[11px] text-slate-100 outline-none focus:border-sky-400"
        />
        <button type="submit" className={btn}>
          {tr('racSandboxPanel.run')}
        </button>
      </form>
      <details className="text-[10.5px] text-slate-400">
        <summary className="cursor-pointer">{tr('racSandboxPanel.supportedCommands')}</summary>
        <pre className="mt-1 whitespace-pre-wrap font-mono text-[10px] text-slate-300">{RAC_HELP.join('\n')}</pre>
      </details>
    </div>
  )
}

function EventLog() {
  const events = useExplorerStore((s) => s.racSandbox.events)
  const color = { info: 'text-slate-300', warn: 'text-amber-200', error: 'text-red-300', ok: 'text-emerald-300' } as const
  return (
    <div className="space-y-1">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{tr('racSandboxPanel.eventLogClusterwareAlertLogStyle')}</div>
      <ol className="scroll-thin max-h-40 overflow-auto rounded-md border border-white/10 bg-black/40 p-2 font-mono text-[10px]">
        {events.length === 0 && <li className="text-slate-500">{tr('racSandboxPanel.noEventsYet')}</li>}
        {events
          .slice()
          .reverse()
          .slice(0, 40)
          .map((e, i) => (
            <li key={`${e.t}-${i}`} className={color[e.level]}>
              <span className="text-slate-500">t={e.t}s </span>
              {e.text}
            </li>
          ))}
      </ol>
    </div>
  )
}
