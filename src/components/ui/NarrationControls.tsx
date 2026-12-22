import { useEffect } from 'react'
import { languageInfo, tr } from '../../i18n'
import { currentLanguage, getNarrator, markUserActivation, useNarratorStore, useVoicesStore, voicesFor } from '../../narration'
import { NARRATION_RATES, useSettingsStore } from '../../store/settingsStore'
import { MuteIcon, PauseIcon, PlayIcon, SpeakerIcon } from './icons'

const btn = 'flex h-8 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 text-xs text-slate-200 transition hover:bg-white/15'

/**
 * Voice-over controls in the top bar: on/off (off by default), then play/pause, mute,
 * speed (0.75x–1.5x) and the voice for the current language.
 */
export function NarrationControls() {
  const n = useSettingsStore((s) => s.narration)
  const setNarration = useSettingsStore((s) => s.setNarration)
  const language = useSettingsStore((s) => s.language)
  const status = useNarratorStore((s) => s.status)
  const voices = useVoicesStore((s) => s.voices)
  const langVoices = voicesFor(voices, language)

  useEffect(() => {
    // Create the narrator early so the voice list is loaded for the selector.
    if (n.enabled) getNarrator()
  }, [n.enabled])

  const toggle = () => {
    markUserActivation() // this click is the user gesture browsers require before speech
    if (n.enabled) getNarrator().cancel()
    setNarration({ enabled: !n.enabled })
  }

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={tr('narration.voiceOver')}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={n.enabled}
        title={n.enabled ? tr('narration.turnOff') : tr('narration.turnOn')}
        className={`${btn} ${n.enabled ? 'border-sky-400/50 bg-sky-500/20 text-sky-100' : ''}`}
      >
        <SpeakerIcon />
        <span className="hidden 2xl:inline">{tr('narration.voiceOver')}</span>
        <span className="sr-only 2xl:hidden">{tr('narration.voiceOver')}</span>
      </button>
      {n.enabled && (
        <>
          <button
            type="button"
            className={btn}
            onClick={() => (status === 'paused' ? getNarrator().resume() : getNarrator().pause())}
            disabled={status === 'idle'}
            title={status === 'paused' ? tr('narration.resume') : tr('narration.pause')}
            aria-label={status === 'paused' ? tr('narration.resume') : tr('narration.pause')}
          >
            {status === 'paused' ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button
            type="button"
            className={`${btn} ${n.muted ? 'border-amber-400/40 bg-amber-400/15 text-amber-200' : ''}`}
            aria-pressed={n.muted}
            onClick={() => setNarration({ muted: !n.muted })}
            title={n.muted ? tr('narration.unmute') : tr('narration.muteCaptionsOnly')}
            aria-label={n.muted ? tr('narration.unmute') : tr('narration.muteCaptionsOnly')}
          >
            {n.muted ? <MuteIcon /> : <SpeakerIcon />}
          </button>
          <label className="flex items-center gap-1 text-xs text-slate-400">
            <span className="sr-only">{tr('narration.speed')}</span>
            <select
              value={n.rate}
              onChange={(e) => setNarration({ rate: Number(e.target.value) })}
              title={tr('narration.speed')}
              className="h-8 rounded-md border border-white/10 bg-surface-2 px-1 text-xs text-slate-100 outline-none focus:border-sky-400"
            >
              {NARRATION_RATES.map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-400">
            <span className="sr-only">{tr('narration.voice')}</span>
            <select
              value={n.voices[language] ?? ''}
              onChange={(e) => setNarration({ voices: { ...n.voices, [language]: e.target.value } })}
              title={tr('narration.voice')}
              className="h-8 max-w-36 rounded-md border border-white/10 bg-surface-2 px-1 text-xs text-slate-100 outline-none focus:border-sky-400"
            >
              <option value="">{langVoices.length ? tr('narration.voiceAuto') : tr('narration.noVoiceShort', { language: languageInfo(currentLanguage()).native })}</option>
              {langVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  )
}
