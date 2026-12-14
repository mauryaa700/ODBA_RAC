import { useEffect } from 'react'
import { useCaseStore } from '../../engine/caseEngine'
import { tr, tp } from '../../i18n'

/** What a DBA would see for the clicked component only. Each inspection = one investigation step. */
export function InspectPopup() {
  const info = useCaseStore((s) => s.inspect)
  const lastAdded = useCaseStore((s) => s.lastAdded)
  const caseDef = useCaseStore((s) => s.caseDef)
  const close = useCaseStore((s) => s.closeInspect)
  useEffect(() => {
    if (!info) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [info, close])
  if (!info || !caseDef) return null
  const newClues = caseDef.clues.filter((c) => lastAdded.includes(c.id))
  return (
    <div
      role="dialog"
      aria-label={tr('inspectPopup.inspect', { title: tp(info.title) })}
      className="absolute left-3 top-3 z-50 w-[min(460px,calc(100%-1.5rem))] rounded-lg border border-sky-400/40 bg-surface/95 shadow-2xl backdrop-blur"
    >
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-3 py-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">{tr('inspectPopup.inspect2')}</div>
          <h3 className="text-sm font-semibold text-white">{tp(info.title)}</h3>
          {info.subtitle && <p className="text-xs text-slate-400">{tp(info.subtitle)}</p>}
        </div>
        <button type="button" onClick={close} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={tr('inspectPopup.closeInspectPopup')}>
          ✕
        </button>
      </div>
      <div className="max-h-[42vh] overflow-y-auto px-3 py-2">
        {info.rows.length > 0 && (
          <table className="w-full font-mono text-[11px]">
            <tbody>
              {info.rows.map(([k, v]) => (
                <tr key={k} className="border-b border-white/5 last:border-0">
                  <td className="py-1 pr-3 align-top text-slate-400">{tp(k)}</td>
                  <td className="py-1 text-slate-100">{tp(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {info.lines && (
          <pre className="mt-1.5 overflow-x-auto whitespace-pre rounded bg-black/40 p-2 font-mono text-[10.5px] leading-relaxed text-slate-200">{info.lines.map((l) => tp(l)).join('\n')}</pre>
        )}
      </div>
      <div className="border-t border-white/10 px-3 py-1.5 text-[11px]">
        {newClues.length > 0 ? (
          <span className="text-sky-200">+ {newClues.length} {tr('inspectPopup.clue')}{newClues.length === 1 ? '' : 's'} {tr('inspectPopup.addedToYourNotebook')}</span>
        ) : (
          <span className="text-slate-500">{tr('inspectPopup.noNewClueHere')}</span>
        )}
      </div>
    </div>
  )
}
