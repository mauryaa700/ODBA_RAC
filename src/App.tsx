import { useEffect } from 'react'
import { HashRouter } from 'react-router'
import { AppRoutes } from './app/routes'
import { TopBar } from './components/ui/TopBar'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useLockSounds } from './hooks/useLockSounds'
import { useScenarioPlayer } from './hooks/useScenarioPlayer'
import { useTranslation } from 'react-i18next'
import { ThemeProvider } from './theme/ThemeProvider'
import { tr } from './i18n'

export default function App() {
  // Re-render the whole tree when the language changes (strings are read at render time).
  useTranslation()
  useScenarioPlayer()
  useKeyboardShortcuts()
  useLockSounds()

  useEffect(() => {
    // Remove the static loading screen from index.html once React has painted.
    document.getElementById('boot-loader')?.remove()
  }, [])

  return (
    <ThemeProvider>
    <HashRouter>
      <div className="flex h-full flex-col overflow-hidden oae-app-bg font-sans">
        <button
          type="button"
          onClick={() => document.getElementById('main-panel')?.focus()}
          className="sr-only-focusable absolute left-2 top-2 z-[60] rounded bg-sky-500 px-3 py-2 text-sm font-semibold text-slate-950"
        >
          {tr('app.skipToStepDetails')}
        </button>
        <TopBar />
        <AppRoutes />
      </div>
    </HashRouter>
    </ThemeProvider>
  )
}
