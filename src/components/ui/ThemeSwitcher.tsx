import { tr } from '../../i18n'
import { useSettingsStore, type ThemeChoice } from '../../store/settingsStore'
import { MonitorIcon, MoonIcon, MotionIcon, SunIcon } from './icons'

const OPTIONS: { value: ThemeChoice; Icon: typeof SunIcon; key: string }[] = [
  { value: 'light', Icon: SunIcon, key: 'settings.themeLight' },
  { value: 'dark', Icon: MoonIcon, key: 'settings.themeDark' },
  { value: 'system', Icon: MonitorIcon, key: 'settings.themeSystem' },
]

/** Light / Dark / System segmented control, plus the reduced-motion toggle. */
export function ThemeSwitcher() {
  const theme = useSettingsStore((s) => s.theme)
  const setTheme = useSettingsStore((s) => s.setTheme)
  const reduced = useSettingsStore((s) => s.reducedMotion)
  const setReduced = useSettingsStore((s) => s.setReducedMotion)
  const osReduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const reducedOn = reduced ?? osReduced

  return (
    <div className="flex items-center gap-1.5">
      <div role="radiogroup" aria-label={tr('settings.theme')} className="flex items-center rounded-md border border-white/10 bg-white/5 p-0.5">
        {OPTIONS.map(({ value, Icon, key }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            title={tr(key)}
            onClick={() => setTheme(value)}
            className={`flex h-7 items-center gap-1 rounded px-1.5 text-xs transition ${theme === value ? 'bg-sky-500/25 text-sky-100' : 'text-slate-300 hover:bg-white/10'}`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">{tr(key)}</span>
            <span className="sr-only 2xl:hidden">{tr(key)}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-pressed={reducedOn}
        title={tr('settings.reducedMotionHint')}
        onClick={() => setReduced(!reducedOn)}
        className={`flex h-8 items-center gap-1 rounded-md border px-2 text-xs transition ${reducedOn ? 'border-sky-400/50 bg-sky-500/20 text-sky-100' : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/15'}`}
      >
        <MotionIcon className="h-3.5 w-3.5" />
        <span className="hidden 2xl:inline">{tr('settings.reducedMotion')}</span>
        <span className="sr-only 2xl:hidden">{tr('settings.reducedMotion')}</span>
      </button>
    </div>
  )
}
