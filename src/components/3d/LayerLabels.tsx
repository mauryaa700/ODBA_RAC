import { Html } from '@react-three/drei'
import { LAYER_Y } from '../../data/layout'
import type { Vec3 } from '../../types'
import { tr } from '../../i18n'

const LAYERS: { position: Vec3; title: string; sub: string; color: string }[] = [
  { position: [10.5, LAYER_Y.client + 0.6, 1], get title() { return tr('layerLabels.clientSessionLayer') }, get sub() { return tr('layerLabels.userProcessListenerServerProcess') }, color: '#b07cff' },
  { position: [9.5, LAYER_Y.instance + 4.6, -5.5], get title() { return tr('layerLabels.instanceLayer') }, get sub() { return tr('layerLabels.sgaMemoryBackgroundProcesses') }, color: '#4f9dff' },
  { position: [10.5, LAYER_Y.storage + 0.6, -5], get title() { return tr('layerLabels.storageLayer') }, get sub() { return tr('layerLabels.oracleDatabasePhysicalFiles') }, color: '#35d07f' },
]

/** Big captions on the left that name the three vertical layers. */
export function LayerLabels() {
  return (
    <>
      {LAYERS.map((l) => (
        <Html key={l.title} position={l.position} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <div className="oae-label w-44 text-left">
            <div className="text-[12px] font-bold uppercase tracking-widest" style={{ color: l.color }}>
              {l.title}
            </div>
            <div className="text-[10px] text-slate-400">{l.sub}</div>
          </div>
        </Html>
      ))}
      <Html position={[-10.2, LAYER_Y.storage + 0.3, -1.6]} zIndexRange={[5, 0]} style={{ pointerEvents: 'none', transform: 'translate(-100%, -50%)' }}>
        <div className="oae-label whitespace-nowrap text-right text-[10px] font-semibold uppercase leading-tight tracking-wider text-emerald-300/80">
          {tr('layerLabels.onlineRedo')}
          <br />
          {tr('layerLabels.logGroups')}
        </div>
      </Html>
    </>
  )
}
