import type { ReactNode } from 'react'
import type { OracleBridge, VersionTag } from '../../types'
import { useExplorerStore } from '../../store/useExplorerStore'
import { OracleBridgePanel } from '../ui/OracleBridgePanel'
import { VersionBadge } from '../ui/VersionBadge'
import { UI } from '../../modules/postgres/data/ui'
import { LabQuiz } from './LabQuiz'
import { GlossaryText } from '../ui/GlossaryText'

/** Page frame shared by every lab: back link, title, intro, the Oracle bridge, then the lab. */
export function LabShell({
  title,
  intro,
  oracle,
  since,
  actions,
  children,
  onBack,
  backLabel,
  quizId,
}: {
  title: string
  intro: string
  oracle?: OracleBridge
  since?: VersionTag
  actions?: ReactNode
  children: ReactNode
  /** Defaults to going back to the list of labs. */
  onBack?: () => void
  backLabel?: string
  /** Shows the lab's "Check yourself" quiz under the lab. */
  quizId?: string
}) {
  const openLab = useExplorerStore((s) => s.openLab)
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <button type="button" onClick={onBack ?? (() => openLab(null))} className="text-xs text-sky-300 hover:text-sky-200">
          {backLabel ?? UI.labs.back}
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-bold text-white sm:text-3xl">{title}</h2>
          {since && <VersionBadge tag={since} />}
          <div className="ml-auto flex gap-2">{actions}</div>
        </div>
        <p className="mt-2 max-w-4xl text-[15px] leading-relaxed text-slate-300">
          <GlossaryText text={intro} />
        </p>
        {oracle && (
          <div className="mt-4 max-w-4xl">
            <OracleBridgePanel bridge={oracle} />
          </div>
        )}
        <div className="mt-6">{children}</div>
        {quizId && (
          <div className="mt-6 max-w-3xl">
            <LabQuiz labId={quizId} />
          </div>
        )}
      </div>
    </div>
  )
}

/** A titled card. */
export function Panel({ title, note, children, className = '' }: { title: ReactNode; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-white/10 bg-surface/80 p-4 ${className}`}>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-slate-400">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

export interface ChallengeView {
  id: string
  prompt: string
  hint: string
  explanation: string
  done: boolean
}

/** Challenges with a done tick, a hint on request, and the explanation once solved. */
export function ChallengeList({ items }: { items: ChallengeView[] }) {
  const done = items.filter((c) => c.done).length
  return (
    <Panel title={UI.labs.challenges(done, items.length)}>
      <ol className="space-y-2">
        {items.map((c) => (
          <li key={c.id} className={`rounded-lg border p-2.5 ${c.done ? 'border-emerald-400/40 bg-emerald-500/[0.07]' : 'border-white/10 bg-black/20'}`}>
            <div className="flex gap-2">
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  c.done ? 'bg-emerald-400 text-slate-950' : 'border border-white/25'
                }`}
                aria-label={c.done ? UI.labs.done : UI.labs.notDone}
              >
                {c.done ? '✓' : ''}
              </span>
              <div className="min-w-0 text-[13px] leading-snug">
                <p className="text-slate-100">{c.prompt}</p>
                {c.done ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/90">{c.explanation}</p>
                ) : (
                  <details className="mt-1 text-xs text-slate-400">
                    <summary className="cursor-pointer text-sky-300 hover:text-sky-200">{UI.labs.hint}</summary>
                    <p className="mt-1">{c.hint}</p>
                  </details>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  )
}

/** A catalog-view result: the query a DBA would type, then the rows. */
export function MonitorTable({ title, sql, columns, rows }: { title: string; sql: string; columns: string[]; rows: (string | number | null)[][] }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-semibold text-slate-200">{title}</div>
      <pre className="scroll-thin mt-1 overflow-x-auto whitespace-pre rounded bg-black/40 px-2 py-1.5 font-mono text-[11px] text-sky-200">{sql}</pre>
      <div className="scroll-thin mt-1 overflow-x-auto rounded-md border border-white/10">
        <table className="w-full font-mono text-[11px]">
          <thead>
            <tr className="bg-white/[0.04] text-slate-300">
              {columns.map((c) => (
                <th key={c} scope="col" className="whitespace-nowrap px-2 py-1 text-left font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-2 py-1 text-slate-500">
                  {UI.result.rowsSelected(0)}
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-white/5 text-slate-100">
                {r.map((cell, j) => (
                  <td key={j} className="whitespace-nowrap px-2 py-1">
                    {cell === null ? <span className="text-slate-600">NULL</span> : cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** One headline number. */
export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'warn' | 'bad' }) {
  return (
    <div className={`rounded-lg border p-3 ${tone === 'bad' ? 'border-rose-400/50 bg-rose-500/10' : tone === 'warn' ? 'border-amber-400/50 bg-amber-500/10' : 'border-white/10 bg-black/20'}`}>
      <div className="text-[11px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-0.5 font-mono text-xl font-semibold text-white">{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  )
}

/** SVG path for a bar with 4px rounded top corners, anchored to the baseline. */
export function roundedTop(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

export type ButtonTone = 'sky' | 'amber' | 'rose'
const TONES: Record<ButtonTone, string> = {
  sky: 'border-sky-400/40 text-sky-100 hover:bg-sky-400/15',
  amber: 'border-amber-400/40 text-amber-100 hover:bg-amber-400/15',
  rose: 'border-rose-400/40 text-rose-100 hover:bg-rose-400/15',
}

/** A lab action button; the SQL shows as its tooltip. */
export function LabButton({ label, title, onClick, disabled, tone = 'sky', badge }: { label: string; title?: string; onClick: () => void; disabled?: boolean; tone?: ButtonTone; badge?: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${TONES[tone]}`}
    >
      {label}
      {badge}
    </button>
  )
}

/** The SQL behind the last action and what it did. */
export function LastAction({ sql, explain }: { sql?: string; explain: string }) {
  return (
    <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3" aria-live="polite">
      {sql && <pre className="whitespace-pre-wrap font-mono text-[12px] text-sky-200">{sql}</pre>}
      <p className="mt-1 text-[13px] text-slate-300">{explain}</p>
    </div>
  )
}

/** A scrolling server log, newest first. */
export function ServerLog({ lines, empty }: { lines: { key: string; when: string; text: string; tone?: 'muted' | 'warn' | 'bad' | 'good' }[]; empty: string }) {
  if (lines.length === 0) return <p className="text-sm text-slate-400">{empty}</p>
  const tone = { muted: 'text-slate-500', warn: 'text-amber-200', bad: 'text-rose-200', good: 'text-emerald-200' }
  return (
    <ul className="scroll-thin max-h-72 space-y-1.5 overflow-y-auto font-mono text-[11px] leading-snug">
      {lines.map((l) => (
        <li key={l.key} className={`whitespace-pre-wrap ${l.tone ? tone[l.tone] : 'text-slate-200'}`}>
          <span className="text-slate-500">[{l.when}] </span>
          {l.text}
        </li>
      ))}
    </ul>
  )
}
