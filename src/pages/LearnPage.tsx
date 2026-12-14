import { useEffect } from 'react'
import { CanvasControls } from '../components/ui/CanvasControls'
import { Hud } from '../components/ui/Hud'
import { DgHud } from '../components/ui/DgHud'
import { RacHud } from '../components/ui/RacHud'
import { MaaHeadline, MaaHud } from '../components/ui/MaaHud'
import { MaaMatrixOverlay } from '../components/ui/MaaMatrix'
import { MaaChallenge } from '../components/ui/MaaChallenge'
import { BlockCounterHud } from '../components/ui/BlockCounterHud'
import { scenarioById } from '../data/scenarios'
import { Landing } from '../components/ui/Landing'
import { Legend } from '../components/ui/Legend'
import { LockToast } from '../components/ui/LockToast'
import { ScnTimeline } from '../components/ui/ScnTimeline'
import { SceneViewport } from '../components/ui/SceneViewport'
import { SidePanel } from '../components/ui/SidePanel'
import { StepCaption } from '../components/ui/StepCaption'
import { Captions } from '../components/ui/Captions'
import { Timeline } from '../components/ui/Timeline'
import { UndoToast } from '../components/ui/UndoToast'
import { WaitForGraph } from '../components/ui/WaitForGraph'
import { useExplorerStore, type SceneMode } from '../store/useExplorerStore'

/** Scene + step timeline + side panel. Used by Learn (and the hero landing page) and by Lab. */
export function ScenarioWorkspace({ mode, hero = false }: { mode: SceneMode; hero?: boolean }) {
  const stepIndex = useExplorerStore((s) => s.stepIndex)
  const plans = useExplorerStore((s) => scenarioById[s.scenarioId].module === 'plans')
  const dataguard = useExplorerStore((s) => scenarioById[s.scenarioId].module === 'dataguard')
  const rac = useExplorerStore((s) => scenarioById[s.scenarioId].module === 'rac')
  const maa = useExplorerStore((s) => scenarioById[s.scenarioId].module === 'maa')
  return (
    <div className={`flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden ${hero ? 'hero-mode' : ''}`}>
      <main className={`relative flex min-w-0 flex-col md:flex-1 ${hero ? 'flex-1' : 'h-[64vh] shrink-0 md:h-auto'}`}>
        <SceneViewport mode={mode}>
          {hero ? (
            <Landing />
          ) : (
            <>
              {plans ? <BlockCounterHud /> : dataguard ? <DgHud /> : rac ? <RacHud /> : maa ? <MaaHud /> : <Hud />}
              <CanvasControls />
              {stepIndex < 0 && !plans && !dataguard && !rac && !maa && <Legend />}
              <StepCaption />
              <Captions />
              <UndoToast />
              <LockToast />
              <WaitForGraph />
              {maa && <MaaHeadline />}
              {maa && <MaaMatrixOverlay />}
              {maa && <MaaChallenge />}
            </>
          )}
        </SceneViewport>
        {!hero && <ScnTimeline />}
        {!hero && <Timeline />}
      </main>
      {!hero && <SidePanel />}
    </div>
  )
}

/** Learn tab: the guided scenarios. */
export function LearnPage({ hero = false }: { hero?: boolean }) {
  useEffect(() => {
    useExplorerStore.getState().enterMode('learn')
  }, [])
  return <ScenarioWorkspace mode="learn" hero={hero} />
}
