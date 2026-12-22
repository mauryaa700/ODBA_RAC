import { useState } from 'react'
import type { OracleBridge } from '../../types'
import { ChevronIcon } from './icons'
import { UI } from '../../modules/postgres/data/ui'

/** Collapsible "Coming from Oracle?" panel that maps an Oracle concept to its PostgreSQL equivalent. */
export function OracleBridgePanel({ bridge, defaultOpen = false }: { bridge: OracleBridge; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-lg border border-rose-400/30 bg-rose-500/[0.06]">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">{UI.bridge.title}</span>
        <ChevronIcon className={`h-3.5 w-3.5 text-rose-300 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3 text-[13px] leading-relaxed text-slate-200">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-medium text-rose-100">{UI.bridge.oracle(bridge.oracle)}</span>
            <span className="text-slate-500" aria-hidden="true">
              →
            </span>
            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-100">{UI.bridge.postgres(bridge.postgres)}</span>
          </div>
          <p>{bridge.explanation}</p>
          {bridge.gotchas && bridge.gotchas.length > 0 && (
            <ul className="space-y-1 text-xs text-slate-300">
              {bridge.gotchas.map((g) => (
                <li key={g} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-300" />
                  {g}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
