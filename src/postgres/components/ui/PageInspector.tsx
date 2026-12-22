import { useEffect, useState, type ReactNode } from 'react'
import { useModule } from '../../modules/useModule'
import type { HeapPage, HeapTuple } from '../../modules/types'
import { getCurrentStep, getWorldState, useExplorerStore } from '../../store/useExplorerStore'
import { CloseIcon } from './icons'
import { UI } from '../../modules/postgres/data/ui'

type Part = { kind: 'header' } | { kind: 'lp'; lp: number } | { kind: 'tuple'; lp: number } | { kind: 'free' }

/**
 * The 8 KB page panel. Opens when the learner clicks a relation file (or a
 * walkthrough step zooms in): page header, line pointers, free space and tuples,
 * then the full tuple header with xmin, xmax, ctid and infomask hint bits.
 * Works the same over the 3D scene and the 2D diagram.
 */
export function PageInspector() {
  const m = useModule()
  const inspect = useExplorerStore((s) => s.inspect)
  const zoom = useExplorerStore((s) => getWorldState(s).zoom)
  const pages = useExplorerStore((s) => getWorldState(s).pages)
  const stepId = useExplorerStore((s) => getCurrentStep(s)?.id ?? null)
  const [dismissedStep, setDismissedStep] = useState<string | null>(null)

  const fromStep = zoom && dismissedStep !== stepId ? zoom : null
  const target = inspect ?? fromStep
  const pageId = target ? (target.pageId ?? pages[target.fileId] ?? target.fileId) : undefined
  const page = pageId ? m.pages8k?.[pageId] : undefined

  const close = () => {
    useExplorerStore.getState().setInspect(null)
    if (zoom) setDismissedStep(stepId)
  }

  useEffect(() => {
    if (!page) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!target || !page) return null
  return <PagePanel key={`${pageId}-${target.lp ?? ''}`} page={page} initialLp={target.lp} onClose={close} />
}

function PagePanel({ page, initialLp, onClose }: { page: HeapPage; initialLp?: number; onClose: () => void }) {
  const m = useModule()
  const [part, setPart] = useState<Part>(initialLp ? { kind: 'tuple', lp: initialLp } : { kind: 'header' })
  const [fork, setFork] = useState<string | null>(null)
  const h = page.header
  const free = h.pd_upper - h.pd_lower
  const tuplesByOffset = page.linePointers.filter((lp) => lp.lp_flags === 'LP_NORMAL').sort((a, b) => a.lp_off - b.lp_off)

  return (
    <section
      role="dialog"
      aria-label={UI.page.aria(page.block, page.relation)}
      className="scroll-thin absolute right-3 top-16 z-50 max-h-[calc(100%-10.5rem)] w-[min(560px,calc(100%-1.5rem))] overflow-y-auto rounded-xl border border-emerald-400/40 bg-surface-3/95 p-4 shadow-[0_0_40px_rgba(53,208,127,0.18)] backdrop-blur"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">{UI.page.title}</div>
          <h3 className="text-base font-semibold text-white">
            {UI.page.block(page.relation, page.block)}
          </h3>
          <div className="font-mono text-[11px] text-slate-400">
            {UI.page.offset(page.path, page.block * 8192)}
          </div>
          {page.stateNote && <div className="mt-1 text-xs text-amber-200">{page.stateNote}</div>}
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={UI.page.close}>
          <CloseIcon />
        </button>
      </div>

      {/* Page map: not to scale, so every part stays clickable. */}
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[10px] text-slate-500">
          <span>{UI.page.byte(0)}</span>
          <span>{UI.page.schematic}</span>
          <span>{UI.page.byte(8191)}</span>
        </div>
        <div className="flex h-14 gap-0.5 overflow-hidden rounded-md border border-white/15 bg-black/40 p-0.5 text-[10px]" role="group" aria-label={UI.page.layout}>
          <MapCell active={part.kind === 'header'} onClick={() => setPart({ kind: 'header' })} className="w-[13%] bg-sky-500/30" label={UI.page.headerLabel}>
            {UI.page.header}
            <br />
            24 B
          </MapCell>
          <div className="flex w-[22%] gap-0.5">
            {page.linePointers.map((lp) => (
              <MapCell
                key={lp.lp}
                active={(part.kind === 'lp' || part.kind === 'tuple') && part.lp === lp.lp}
                onClick={() => setPart({ kind: 'lp', lp: lp.lp })}
                className={`flex-1 ${LP_TONE[lp.lp_flags]}`}
                label={UI.page.lpLabel(lp.lp, lp.lp_flags)}
              >
                {/* i18n-ignore */}
                lp{lp.lp}
                {lp.lp_flags === 'LP_REDIRECT' && <span className="block text-[9px]">→{lp.lp_off}</span>}
                {(lp.lp_flags === 'LP_DEAD' || lp.lp_flags === 'LP_UNUSED') && <span className="block text-[9px]">{lp.lp_flags === 'LP_DEAD' ? 'dead' : 'free'}</span>}
              </MapCell>
            ))}
          </div>
          <MapCell active={part.kind === 'free'} onClick={() => setPart({ kind: 'free' })} className="flex-1 bg-white/[0.04] text-slate-400" label={UI.page.freeLabel}>
            {UI.page.free}
            <br />
            {free.toLocaleString('en-US')} B
          </MapCell>
          {tuplesByOffset.map((lp) => {
            const t = page.tuples.find((x) => x.lp === lp.lp)!
            return (
              <MapCell
                key={lp.lp}
                active={(part.kind === 'tuple' || part.kind === 'lp') && part.lp === lp.lp}
                onClick={() => setPart({ kind: 'tuple', lp: lp.lp })}
                className={`w-[8.5%] ${tupleTone(t)}`}
                label={`Tuple ${lp.lp}`}
              >
                t{lp.lp}
              </MapCell>
            )
          })}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-500">
          {/* i18n-ignore */}
          <span>pd_lower = {h.pd_lower}</span>
          {/* i18n-ignore */}
          <span>pd_upper = {h.pd_upper}</span>
          {/* i18n-ignore */}
          <span>pd_special = {h.pd_special}</span>
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3">
        {part.kind === 'header' && <HeaderDetails page={page} />}
        {part.kind === 'free' && (
          <p className="text-[13px] leading-relaxed text-slate-200">
            {UI.page.freeText(free)}
          </p>
        )}
        {part.kind === 'lp' && <LinePointerDetails page={page} lp={part.lp} onTuple={() => setPart({ kind: 'tuple', lp: part.lp })} />}
        {part.kind === 'tuple' &&
          (page.tuples.some((t) => t.lp === part.lp) ? (
            <TupleDetails page={page} tuple={page.tuples.find((t) => t.lp === part.lp)!} onGo={(lp) => setPart({ kind: 'tuple', lp })} />
          ) : (
            // A redirect, dead or unused slot has no tuple: show the line pointer instead.
            <LinePointerDetails page={page} lp={part.lp} onTuple={() => {}} />
          ))}
      </div>

      {m.forkHelp && (
        <div className="mt-3">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{UI.page.forks}</div>
          <div className="flex flex-wrap gap-1.5">
            {m.forkHelp.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={fork === f.id}
                onClick={() => setFork(fork === f.id ? null : f.id)}
                className={`rounded border px-2 py-0.5 font-mono text-[11px] ${fork === f.id ? 'border-emerald-300 bg-emerald-500/20 text-emerald-100' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
              >
                {f.name}
              </button>
            ))}
          </div>
          {fork && <p className="mt-1.5 text-xs text-slate-300">{m.forkHelp.find((f) => f.id === fork)?.text}</p>}
        </div>
      )}

      <pre className="mt-3 overflow-x-auto rounded bg-black/50 px-2.5 py-2 font-mono text-[11px] text-sky-200">
        {`SELECT lp, lp_off, t_xmin, t_xmax, t_ctid, t_infomask, t_infomask2\n  FROM heap_page_items(get_raw_page('${page.relation}', ${page.block}));`}
      </pre>
    </section>
  )
}

const LP_TONE: Record<HeapPage['linePointers'][number]['lp_flags'], string> = {
  LP_NORMAL: 'bg-violet-500/30',
  LP_REDIRECT: 'bg-sky-500/30',
  LP_DEAD: 'bg-rose-500/30',
  LP_UNUSED: 'bg-white/[0.06] text-slate-500',
}

/** Green: live. Red: deleted by a committed transaction. Amber: inserted or deleted by a transaction still in progress. */
function tupleTone(t: HeapTuple): string {
  if (t.infomask.includes('HEAP_XMAX_COMMITTED')) return 'bg-rose-500/35'
  const xmaxPending = t.t_xmax !== 0 && !t.infomask.includes('HEAP_XMAX_INVALID')
  const xminPending = !t.infomask.includes('HEAP_XMIN_COMMITTED') && !t.infomask.includes('HEAP_XMIN_INVALID')
  if (xmaxPending || xminPending) return 'bg-amber-500/35'
  return 'bg-emerald-500/35'
}

function MapCell({ active, onClick, className, label, children }: { active: boolean; onClick: () => void; className: string; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`flex items-center justify-center rounded-sm px-0.5 text-center font-mono leading-tight text-slate-100 transition hover:brightness-150 focus-visible:outline-2 focus-visible:outline-yellow-300 ${className} ${
        active ? 'ring-2 ring-yellow-300' : ''
      }`}
    >
      <span>{children}</span>
    </button>
  )
}

function FieldTable({ rows }: { rows: { name: string; value: ReactNode; help?: string; size?: string }[] }) {
  return (
    <table className="w-full text-left text-xs">
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-t border-white/5 align-top first:border-t-0">
            <td className="whitespace-nowrap py-1.5 pr-2 font-mono font-semibold text-amber-200">
              {r.name}
              {r.size && <div className="font-sans text-[10px] font-normal text-slate-500">{r.size}</div>}
            </td>
            <td className="whitespace-nowrap py-1.5 pr-3 font-mono text-sky-100">{r.value}</td>
            <td className="py-1.5 text-slate-300">{r.help}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function HeaderDetails({ page }: { page: HeapPage }) {
  const m = useModule()
  const help = Object.fromEntries((m.pageFieldHelp ?? []).map((f) => [f.name, f]))
  return (
    <>
      <h4 className="mb-1.5 text-sm font-semibold text-white">{UI.page.headerTitle}</h4>
      <FieldTable
        rows={Object.entries(page.header).map(([k, v]) => ({ name: k, value: String(v), help: help[k]?.text, size: help[k]?.size }))}
      />
    </>
  )
}

const LP_FLAG_TEXT: Record<HeapPage['linePointers'][number]['lp_flags'], string> = {
  LP_NORMAL: 'Points to a tuple on this page.',
  LP_REDIRECT: 'Start of a pruned HOT chain. lp_off holds the number of the line pointer to follow, not a byte offset. Index entries still point here, so the slot must stay.',
  LP_DEAD: 'The tuple was removed by pruning, but index entries may still point to this slot. VACUUM marks it unused after cleaning the indexes.',
  LP_UNUSED: 'Free slot. A future tuple on this page can reuse it.',
}

function LinePointerDetails({ page, lp, onTuple }: { page: HeapPage; lp: number; onTuple: () => void }) {
  const p = page.linePointers.find((x) => x.lp === lp)!
  const hasTuple = p.lp_flags === 'LP_NORMAL'
  return (
    <>
      <h4 className="mb-1.5 text-sm font-semibold text-white">{UI.page.lpTitle(lp)}</h4>
      <FieldTable
        rows={[
          { name: 'lp_off', value: p.lp_off, help: 'Where the tuple starts in the page (15 bits).' },
          { name: 'lp_flags', value: p.lp_flags, help: 'LP_UNUSED, LP_NORMAL (points to a tuple), LP_REDIRECT (HOT chain start after pruning) or LP_DEAD.' },
          { name: 'lp_len', value: p.lp_len, help: 'Length of the tuple in bytes (15 bits).' },
        ]}
      />
      <p className="mt-2 text-xs text-slate-300">{LP_FLAG_TEXT[p.lp_flags]}</p>
      <p className="mt-1 text-xs text-slate-400">
        {UI.page.lpNote}
      </p>
      {hasTuple && (
        <button type="button" onClick={onTuple} className="mt-2 rounded border border-emerald-400/40 px-2 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-400/15">
          {UI.page.openTuple(lp)}
        </button>
      )}
    </>
  )
}

function TupleDetails({ page, tuple, onGo }: { page: HeapPage; tuple: HeapTuple; onGo: (lp: number) => void }) {
  const m = useModule()
  const help = Object.fromEntries((m.tupleFieldHelp ?? []).map((f) => [f.name, f]))
  const flags = [...tuple.infomask, ...tuple.infomask2]
  const ctid = /\((\d+),(\d+)\)/.exec(tuple.t_ctid)
  const ctidLp = Number(ctid?.[2])
  // Only link when the newer version is on this same page.
  const pointsElsewhere = ctid && Number(ctid[1]) === page.block && ctidLp !== tuple.lp
  return (
    <>
      <h4 className="mb-1 text-sm font-semibold text-white">
        {UI.page.tupleTitle(tuple.lp, page.block)}
      </h4>
      {tuple.note && <p className="mb-2 rounded bg-emerald-500/10 px-2 py-1.5 text-[13px] leading-relaxed text-emerald-50">{tuple.note}</p>}
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{UI.page.tupleHeader}</div>
      <FieldTable
        rows={[
          { name: 't_xmin', value: tuple.t_xmin, help: help.t_xmin?.text, size: help.t_xmin?.size },
          { name: 't_xmax', value: tuple.t_xmax, help: help.t_xmax?.text, size: help.t_xmax?.size },
          { name: 't_cid', value: tuple.t_cid ?? 0, help: help.t_cid?.text, size: help.t_cid?.size },
          {
            name: 't_ctid',
            value: pointsElsewhere ? (
              <button type="button" onClick={() => onGo(ctidLp)} className="underline decoration-dotted underline-offset-2 hover:text-white">
                {tuple.t_ctid} →
              </button>
            ) : (
              tuple.t_ctid
            ),
            help: help.t_ctid?.text,
            size: help.t_ctid?.size,
          },
          { name: 't_infomask2', value: tuple.infomask2.length ? tuple.infomask2.join(' ') : '(no flags)', help: help.t_infomask2?.text, size: help.t_infomask2?.size },
          { name: 't_hoff', value: 24, help: help.t_hoff?.text, size: help.t_hoff?.size },
        ]}
      />
      <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{UI.page.infomask}</div>
      <ul className="space-y-1">
        {flags.map((f) => (
          <li key={f} className="text-xs text-slate-300">
            <span className="mr-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
              {f} <span className="text-amber-200/60">{m.infomaskBits?.[f]}</span>
            </span>
            {m.infomaskHelp?.[f]}
          </li>
        ))}
      </ul>
      <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{UI.page.columns}</div>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr className="text-left text-slate-500">
              {page.columns.map((c) => (
                <th key={c} className="pr-4 font-mono font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="font-mono text-slate-100">
              {page.columns.map((c) => (
                <td key={c} className="pr-4">
                  {tuple.values[c]}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </>
  )
}
