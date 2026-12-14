import { languageInfo, tr } from '../../i18n'
import { getNarrator, useNarratorStore } from '../../narration'
import { CloseIcon } from './icons'

/**
 * Narration captions: the sentence being spoken, at the bottom of the 3D view.
 * Shown whenever narration plays (speech, audio file or captions-only mode).
 * Also shows a notice when no voice exists for the language (captions only).
 */
export function Captions() {
  const { status, caption, mode, notice } = useNarratorStore()
  const playing = status !== 'idle' && !!caption
  return (
    <>
      {notice && (
        <div role="status" className="pointer-events-auto absolute inset-x-0 top-2 z-50 mx-auto flex w-fit max-w-[92%] items-start gap-2 rounded-md border border-amber-400/40 bg-warn-surface px-3 py-1.5 text-xs text-amber-200 shadow">
          <span>{tr(notice.key, { language: languageInfo(notice.lang).native })}</span>
          <button type="button" onClick={() => getNarrator().dismissNotice()} aria-label={tr('narration.dismiss')} className="text-amber-200/80 hover:text-amber-100">
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {playing && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-50 flex justify-center px-2 md:bottom-3 md:px-3" data-testid="narration-captions">
          <div className="max-w-3xl rounded-lg border border-white/15 bg-black/80 px-4 py-2 text-center shadow-lg backdrop-blur">
            <div className="mb-0.5 flex items-center justify-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
              <span aria-hidden="true">{status === 'paused' ? '❚❚' : '●'}</span>
              {mode === 'captions' ? tr('narration.captionsOnly') : status === 'paused' ? tr('narration.paused') : tr('narration.narrating')}
            </div>
            <p className="text-sm font-medium leading-snug text-white md:text-base" aria-live="off">
              {caption}
            </p>
          </div>
        </div>
      )}
    </>
  )
}
