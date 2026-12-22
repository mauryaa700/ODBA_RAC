import type { VersionTag } from '../../types'
import { UI } from '../../modules/postgres/data/ui'

/** "PG 18+" style chip. Features new in the target release (19) are highlighted. */
export function VersionBadge({ tag, prefix = 'PG', current = 19 }: { tag: VersionTag; prefix?: string; current?: number }) {
  const isNew = tag.since >= current
  const text = tag.until ? `${prefix} ${tag.since}–${tag.until}` : isNew ? `${prefix} ${tag.since}` : `${prefix} ${tag.since}+`
  return (
    <span
      title={tag.note ?? (isNew ? UI.version.newIn(tag.since) : UI.version.since(tag.since))}
      className={`inline-flex items-center rounded border px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide ${
        isNew ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-200' : 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200'
      }`}
    >
      {text}
    </span>
  )
}
