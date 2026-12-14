import { useEffect, useState } from 'react'
import { scenarioById } from '../../data/scenarios'
import { useExplorerStore } from '../../store/useExplorerStore'
import { CameraIcon } from './icons'
import { Toggle } from './Toggle'
import { tr } from '../../i18n'

/** View controls floating over the top-right of the diagram. */
export function CanvasControls() {
  const autoFollow = useExplorerStore((s) => s.autoFollow)
  const renderMode = useExplorerStore((s) => s.renderMode)
  const reason = useExplorerStore((s) => s.renderModeReason)
  const captions = useExplorerStore((s) => s.captions)
  const { setAutoFollow, resetCamera, setRenderMode, setCaptions } = useExplorerStore.getState()
  const is3d = renderMode === '3d'
  const locks = useExplorerStore((s) => scenarioById[s.scenarioId].module === 'locks')
  const plans = useExplorerStore((s) => scenarioById[s.scenarioId].module === 'plans')
  const planSync = useExplorerStore((s) => s.planSync)
  const showWaitGraph = useExplorerStore((s) => s.showWaitGraph)
  const sound = useExplorerStore((s) => s.sound)
  const [noticeOpen, setNoticeOpen] = useState(true)
  useEffect(() => {
    // The auto-2D notice is informative only, so it fades out on its own.
    const t = window.setTimeout(() => setNoticeOpen(false), 9000)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <div className="absolute right-3 top-3 z-40 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5 rounded-lg border border-white/10 bg-surface/80 px-3 py-1.5 backdrop-blur">
        {is3d && plans && <Toggle checked={planSync} onChange={(v) => useExplorerStore.getState().setPlanSync(v)} label={tr('canvasControls.syncCameras')} title={tr('canvasControls.orbitingOneViewportTurnsTheOther')} />}
        {is3d && !plans && <Toggle checked={autoFollow} onChange={setAutoFollow} label={tr('canvasControls.autoCamera')} title={tr('canvasControls.cameraFollowsTheActionDuringA')} />}
        <Toggle checked={captions} onChange={setCaptions} label={tr('canvasControls.captions')} title={tr('canvasControls.showACaptionForEveryAnimation')} />
        {locks && <Toggle checked={showWaitGraph} onChange={(v) => useExplorerStore.getState().setShowWaitGraph(v)} label={tr('canvasControls.waitForGraph')} />}
        {locks && <Toggle checked={sound} onChange={(v) => useExplorerStore.getState().setSound(v)} label={tr('canvasControls.sound')} title={tr('canvasControls.softClickWhenALockIs')} />}
        {is3d && (
          <button
            type="button"
            onClick={resetCamera}
            className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 text-xs text-slate-200 hover:bg-white/15"
            title={tr('canvasControls.backToTheOverviewCamera')}
          >
            <CameraIcon /> {tr('canvasControls.resetCamera')}
          </button>
        )}
        <button
          type="button"
          onClick={() => setRenderMode(is3d ? '2d' : '3d')}
          className="flex h-7 items-center rounded-md border border-sky-400/40 bg-sky-500/10 px-2 text-xs font-medium text-sky-100 hover:bg-sky-500/25"
          aria-label={is3d ? tr('canvasControls.switchToTheSimpler2dDiagram') : tr('canvasControls.switchToThe3dView')}
        >
          {is3d ? tr('canvasControls.n2dView') : tr('canvasControls.n3dView')}
        </button>
      </div>
      {!is3d && reason && noticeOpen && (
        <div role="status" className="flex max-w-xs items-start gap-2 rounded-md border border-amber-400/30 bg-warn-surface/95 px-2.5 py-1.5 text-[11px] text-amber-100">
          <span>{tr('canvasControls.showingThe2dDiagramBecauseYou', { reason })}</span>
          <button type="button" onClick={() => setNoticeOpen(false)} className="text-amber-200 hover:text-white" aria-label={tr('canvasControls.dismissNotice')}>
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
