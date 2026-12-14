import { tr } from '../../i18n'
import { getNarrator, markUserActivation, useNarratorStore } from '../../narration'
import type { NarrationResult } from '../../narration/narrator'
import { PauseIcon, SpeakerIcon } from './icons'

/** Per-item speaker icon: reads one text aloud (or stops it). Works even when voice-over is off. */
export function SpeakButton({ id, speak, label }: { id: string; speak: () => Promise<NarrationResult>; label?: string }) {
  const active = useNarratorStore((s) => s.itemId === id && s.status !== 'idle')
  return (
    <button
      type="button"
      onClick={() => {
        markUserActivation()
        if (active) getNarrator().cancel()
        else void speak()
      }}
      aria-pressed={active}
      title={active ? tr('narration.stopReading') : (label ?? tr('narration.listen'))}
      aria-label={active ? tr('narration.stopReading') : (label ?? tr('narration.listen'))}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition ${active ? 'border-sky-400/60 bg-sky-500/25 text-sky-100' : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white'}`}
    >
      {active ? <PauseIcon className="h-3.5 w-3.5" /> : <SpeakerIcon className="h-3.5 w-3.5" />}
    </button>
  )
}
