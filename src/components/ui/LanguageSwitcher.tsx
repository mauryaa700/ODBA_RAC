import { useState } from 'react'
import { changeLanguage, LANGUAGES, tr, type LanguageCode } from '../../i18n'
import { useSettingsStore } from '../../store/settingsStore'
import { GlobeIcon } from './icons'

/** Language picker (native names). The choice is saved; first visit uses the browser language. */
export function LanguageSwitcher() {
  const language = useSettingsStore((s) => s.language)
  const setLanguageCode = useSettingsStore((s) => s.setLanguageCode)
  const [busy, setBusy] = useState(false)

  const onChange = async (code: LanguageCode) => {
    setBusy(true)
    try {
      await changeLanguage(code)
      setLanguageCode(code)
    } finally {
      setBusy(false)
    }
  }

  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400" title={tr('settings.language')}>
      <GlobeIcon className="h-4 w-4" />
      <span className="sr-only">{tr('settings.language')}</span>
      <select
        value={language}
        disabled={busy}
        onChange={(e) => onChange(e.target.value as LanguageCode)}
        className="h-8 rounded-md border border-white/10 bg-surface-2 px-2 text-xs text-slate-100 outline-none focus:border-sky-400"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.native}
          </option>
        ))}
      </select>
    </label>
  )
}
