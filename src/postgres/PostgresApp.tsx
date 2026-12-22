import { lazy, Suspense, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CanvasControls } from './components/ui/CanvasControls'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { Hud } from './components/ui/Hud'
import { Landing } from './components/ui/Landing'
import { Legend } from './components/ui/Legend'
import { SidePanel } from './components/ui/SidePanel'
import { StepCaption } from './components/ui/StepCaption'
import { Timeline } from './components/ui/Timeline'
import { PgTopBar } from './components/ui/TopBar'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useScenarioPlayer } from './hooks/useScenarioPlayer'
import { useExplorerStore } from './store/useExplorerStore'
import { getModule, pathFor, routeFromPath } from './modules/active'
import { UI } from './modules/postgres/data/ui'

// The 3D scene (three.js + R3F + drei) is never downloaded on the 2D/mobile path.
const Scene = lazy(() => import('./components/3d/Scene'))
const Diagram2D = lazy(() => import('./components/2d/Diagram2D'))
const LearningPathPage = lazy(() => import('./components/pages/LearningPathPage').then((m) => ({ default: m.LearningPathPage })))
const GlossaryPage = lazy(() => import('./components/pages/GlossaryPage').then((m) => ({ default: m.GlossaryPage })))
const ComparePage = lazy(() => import('./components/pages/ComparePage').then((m) => ({ default: m.ComparePage })))
const TroubleshootPage = lazy(() => import('./components/cases/TroubleshootPage').then((m) => ({ default: m.TroubleshootPage })))
const LabsPage = lazy(() => import('./components/labs/LabsPage').then((m) => ({ default: m.LabsPage })))
const PageInspector = lazy(() => import('./components/ui/PageInspector').then((m) => ({ default: m.PageInspector })))

/**
 * The PostgreSQL section (#/postgres/...). It has its own store, scene and pages, driven by
 * the data pack in ./modules/postgres; the app's top bar, theme and router stay shared.
 */
export default function PostgresApp() {
  useScenarioPlayer()
  useKeyboardShortcuts()
  useRouteSync()
  const view = useExplorerStore((s) => s.view)
  const renderMode = useExplorerStore((s) => s.renderMode)
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const hasPages = !!getModule().pages8k
  const hero = view === 'home'
  const [keep3d, setKeep3d] = useState(renderMode === '3d')
  useEffect(() => {
    if (renderMode === '3d') setKeep3d(true)
  }, [renderMode])
  const explorerVisible = view === 'explorer' || hero

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PgTopBar />
      <Suspense fallback={<PageLoader />}>
        {view === 'learning-path' && <LearningPathPage />}
        {view === 'glossary' && <GlossaryPage />}
        {view === 'labs' && <LabsPage />}
        {view === 'troubleshoot' && <TroubleshootPage />}
        {view === 'compare' && <ComparePage />}
      </Suspense>
      {/* The explorer stays mounted (hidden) on other pages so the 3D scene isn't rebuilt. */}
      <div
        className={
          explorerVisible ? `flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden ${hero ? 'hero-mode' : ''}` : 'hidden'
        }
      >
        <main className={`relative flex min-w-0 flex-col md:flex-1 ${hero ? 'flex-1' : 'h-[64vh] shrink-0 md:h-auto'}`}>
          <div className="relative min-h-0 flex-1 overflow-hidden">
            {/* Once the 3D scene has mounted it stays mounted (paused and hidden) when switching to 2D. */}
            {(renderMode === '3d' || keep3d) && (
              <div className={renderMode === '3d' ? 'absolute inset-0' : 'hidden'}>
                <ErrorBoundary
                  onError={() => useExplorerStore.getState().setRenderMode('2d', UI.app.webglFailed, false)}
                  fallback={<SceneLoader text={UI.app.switchingTo2d} />}
                >
                  <Suspense fallback={<SceneLoader text={UI.app.loading3d} />}>
                    <Scene />
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
            {renderMode === '2d' && (
              <Suspense fallback={<SceneLoader text={UI.app.loadingDiagram} />}>
                <Diagram2D />
              </Suspense>
            )}
            {hero ? (
              <Landing />
            ) : (
              <>
                <Hud />
                <CanvasControls />
                {stepIndex < 0 && <Legend />}
                <StepCaption />
                {hasPages && (
                  <Suspense fallback={null}>
                    <PageInspector />
                  </Suspense>
                )}
              </>
            )}
          </div>
          {!hero && <Timeline />}
        </main>
        {!hero && <SidePanel />}
      </div>
    </div>
  )
}

function SceneLoader({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center text-sm text-slate-400" role="status">
      <div className="flex items-center gap-3">
        <span className="h-3 w-3 animate-ping rounded-full bg-sky-400" />
        {text}
      </div>
    </div>
  )
}

function PageLoader() {
  return (
    <div className="flex flex-1 items-center justify-center text-sm text-slate-400" role="status">
      {UI.app.loading}
    </div>
  )
}

/** Keeps the section's page (and open lab) in step with the router path, both ways. */
function useRouteSync() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const view = useExplorerStore((s) => s.view)
  const labId = useExplorerStore((s) => s.labId)
  const caseId = useExplorerStore((s) => s.caseId)

  // URL → store
  useEffect(() => {
    const r = routeFromPath(pathname)
    const st = useExplorerStore.getState()
    if (r.view === 'labs') {
      if (st.view !== 'labs' || st.labId !== r.sub) st.openLab(r.sub)
    } else if (r.view === 'troubleshoot') {
      if (st.view !== 'troubleshoot' || st.caseId !== r.sub) st.openCase(r.sub)
    } else if (r.view !== st.view) st.setView(r.view)
  }, [pathname])

  // store → URL
  useEffect(() => {
    // Read the store directly: the URL → store effect above may have just changed it.
    const st = useExplorerStore.getState()
    const want = pathFor(st.view, st.view === 'labs' ? st.labId : st.view === 'troubleshoot' ? st.caseId : null)
    if (want !== window.location.hash.replace(/^#/, '')) navigate(want)
  }, [view, labId, caseId])

  // The section's own colour theme (see html.pg-theme in index.css).
  useEffect(() => {
    document.documentElement.classList.add('pg-theme')
    return () => document.documentElement.classList.remove('pg-theme')
  }, [])

  useEffect(() => {
    const before = document.title
    document.title = getModule().title
    return () => {
      document.title = before
    }
  }, [])
}
