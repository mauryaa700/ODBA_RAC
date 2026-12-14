import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { useNodeVisual } from '../../hooks/useNodeVisual'
import { prefersReducedMotion } from '../../lib/renderMode'
import type { Vec3 } from '../../types'
import { tr } from '../../i18n'

/**
 * Recycle bin of the primary's tablespace: a small bin with the dropped table's BIN$ name inside.
 * Grey X when RECYCLEBIN is off; the item lifts out when Flashback Drop restores the table.
 */
export function RecycleBin({ position, items, enabled, restoring }: { position: Vec3; items: string[]; enabled: boolean; restoring: boolean }) {
  const id = 'maa-recyclebin'
  const { hovered, selected, status, handlers } = useNodeVisual(id)
  const item = useRef<THREE.Mesh>(null)
  const reduced = prefersReducedMotion()
  useFrame((state) => {
    if (!item.current) return
    const t = state.clock.elapsedTime
    item.current.position.y = restoring && !reduced ? 0.9 + ((t * 0.8) % 1) * 1.2 : 0.55 + (reduced ? 0 : Math.sin(t * 2) * 0.04)
  })
  const color = !enabled ? '#64748b' : status === 'active' || hovered || selected ? '#e2e8f0' : '#94a3b8'
  const dim = status === 'dim' ? 0.35 : 1
  return (
    <group position={position} {...handlers}>
      {/* bin body: an open-top tapered cylinder */}
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.48, 0.36, 1, 20, 1, true]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} transparent opacity={0.75 * dim} side={THREE.DoubleSide} metalness={0.4} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.36, 20]} />
        <meshStandardMaterial color={color} transparent opacity={0.8 * dim} />
      </mesh>
      {/* recycle-arrow ring on the front */}
      <mesh position={[0, 0.55, 0.43]}>
        <torusGeometry args={[0.16, 0.035, 8, 20, Math.PI * 1.6]} />
        <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={enabled ? 0.8 : 0} transparent opacity={dim} />
      </mesh>
      {items.length > 0 && (
        <mesh ref={item} position={[0, 0.55, 0]}>
          <boxGeometry args={[0.5, 0.22, 0.34]} />
          <meshStandardMaterial color="#86efac" emissive="#22c55e" emissiveIntensity={0.7} />
        </mesh>
      )}
      <Html position={[0, 1.55, 0]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div className="flex flex-col items-center gap-0.5 whitespace-nowrap" style={{ opacity: dim }}>
          <div className="rounded-md border border-slate-400/60 bg-surface/85 px-1.5 text-[10px] font-semibold text-slate-100">
            {tr('recycleBin.recycleBin')} {enabled ? '' : '· OFF'}
          </div>
          {items.map((x) => (
            <div key={x} className="rounded bg-emerald-950/85 px-1.5 font-mono text-[9px] text-emerald-200">
              {x}
            </div>
          ))}
        </div>
      </Html>
    </group>
  )
}
