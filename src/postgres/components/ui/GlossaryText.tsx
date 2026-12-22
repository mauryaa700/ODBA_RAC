import { Fragment, useId, useMemo, type ReactNode } from 'react'
import { useModule } from '../../modules/useModule'
import type { GlossaryTerm } from '../../modules/types'
import { UI } from '../../modules/postgres/data/ui'

/** Words too common to underline everywhere; they stay in the Glossary page. */
const SKIP = new Set(['page', 'block', 'fork', 'relation', 'cluster', 'backend', 'client backend', 'item pointer', 'itemid', 'tuple', 'row version'])
const MAX_PER_TEXT = 6

function labelsOf(t: GlossaryTerm): string[] {
  const base = t.term.replace(/\s*\(.*\)\s*$/, '')
  const inner = t.term.match(/\(([^)]+)\)/)?.[1]
  return [base, ...(inner && inner.includes(' ') ? [inner] : []), ...(t.aka ?? [])].filter((l) => l.length > 2 && !SKIP.has(l.toLowerCase()))
}

function buildMatcher(glossary: GlossaryTerm[]) {
  const byLabel = new Map<string, GlossaryTerm>()
  for (const t of glossary) for (const l of labelsOf(t)) if (!byLabel.has(l.toLowerCase())) byLabel.set(l.toLowerCase(), t)
  const labels = [...byLabel.keys()].sort((a, b) => b.length - a.length)
  const esc = labels.map((l) => l.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
  const re = new RegExp(`(?<![A-Za-z0-9_])(${esc.join('|')})(?![A-Za-z0-9_])`, 'gi')
  return { re, byLabel }
}

function Term({ term, children }: { term: GlossaryTerm; children: ReactNode }) {
  const id = useId()
  return (
    <span className="group relative inline">
      <span tabIndex={0} aria-describedby={id} className="cursor-help underline decoration-sky-400/60 decoration-dotted underline-offset-2 outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-sky-400">
        {children}
      </span>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none invisible absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-white/15 bg-slate-950/95 p-2.5 text-left text-xs font-normal leading-snug text-slate-200 opacity-0 shadow-xl transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        <span className="block font-semibold text-white">{term.term}</span>
        <span className="mt-0.5 block">{term.definition}</span>
        {term.oracle && <span className="mt-1 block text-rose-200">{UI.bridge.oracle(term.oracle)}</span>}
      </span>
    </span>
  )
}

/** Plain text with glossary terms underlined; hover or focus shows the definition and the Oracle term. */
export function GlossaryText({ text }: { text: string }) {
  const { glossary } = useModule()
  const matcher = useMemo(() => buildMatcher(glossary), [glossary])
  const parts = useMemo(() => {
    const out: (string | { label: string; term: GlossaryTerm })[] = []
    const used = new Set<GlossaryTerm>()
    let last = 0
    for (const m of text.matchAll(matcher.re)) {
      const term = matcher.byLabel.get(m[1].toLowerCase())
      if (!term || used.has(term) || used.size >= MAX_PER_TEXT) continue
      used.add(term)
      out.push(text.slice(last, m.index), { label: m[1], term })
      last = m.index! + m[1].length
    }
    out.push(text.slice(last))
    return out
  }, [text, matcher])
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <Term key={i} term={p.term}>{p.label}</Term>))}
    </>
  )
}
