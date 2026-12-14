import { tr } from '../../i18n'
const ITEMS = [
  { get label() { return tr('legend.memory') }, color: '#4f9dff' },
  { get label() { return tr('legend.processes') }, color: '#ff9a3c' },
  { get label() { return tr('legend.files') }, color: '#35d07f' },
  { get label() { return tr('legend.client') }, color: '#b07cff' },
]

/** Colour legend + controls hint over the 3D canvas. */
export function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-40 flex flex-col gap-2 rounded-lg border border-white/10 bg-surface/75 px-3 py-2 text-[11px] text-slate-300 backdrop-blur">
      <div className="flex gap-3">
        {ITEMS.map((i) => (
          <span key={i.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color, boxShadow: `0 0 8px ${i.color}` }} />
            {i.label}
          </span>
        ))}
      </div>
      <div className="text-[10px] text-slate-500">{tr('legend.dragToRotateScrollToZoom')}</div>
    </div>
  )
}
