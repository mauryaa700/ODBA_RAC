import { Html } from '@react-three/drei'
import { useModule } from '../../modules/useModule'

/** Big captions that name the vertical layers, plus small notes (e.g. "Online redo log groups →"). */
export function LayerLabels() {
  const { layerLabels } = useModule()
  return (
    <>
      {layerLabels.map((l) =>
        l.kind === 'note' ? (
          <Html key={l.title} position={l.position} zIndexRange={[5, 0]} style={{ pointerEvents: 'none', transform: 'translate(-100%, -50%)' }}>
            <div
              className="oae-label whitespace-pre text-right text-[10px] font-semibold uppercase leading-tight tracking-wider opacity-80"
              style={{ color: l.color }}
            >
              {l.title}
            </div>
          </Html>
        ) : (
          <Html key={l.title} position={l.position} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
            <div className="oae-label w-44 text-left">
              <div className="text-[12px] font-bold uppercase tracking-widest" style={{ color: l.color }}>
                {l.title}
              </div>
              {l.sub && <div className="text-[10px] text-slate-400">{l.sub}</div>}
            </div>
          </Html>
        ),
      )}
    </>
  )
}
