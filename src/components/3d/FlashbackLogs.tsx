import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { useNodeVisual } from '../../hooks/useNodeVisual'
import { prefersReducedMotion } from '../../lib/renderMode'
import type { Vec3 } from '../../types'
import { tr } from '../../i18n'

/**
 * Fast Recovery Area: a glass cylinder of flashback logs (stacked rings). The rings fill as
 * the database writes before-images; during FLASHBACK DATABASE they spin backwards and drain.
 */
export function FlashbackLogs({ position, on, rewinding, restorePoints }: { position: Vec3; on: boolean; rewinding: boolean; restorePoints: string[] }) {
  const { hovered, selected, status, handlers } = useNodeVisual('maa-fra')
  const rings = useRef<THREE.Group>(null)
  const reduced = prefersReducedMotion()
  useFrame((state, delta) => {
    if (!rings.current || reduced) return
    rings.current.rotation.y += (rewinding ? -3 : on ? 0.4 : 0) * delta
    const t = state.clock.elapsedTime
    rings.current.children.forEach((c, i) => {
      const m = c as THREE.Mesh
      ;(m.material as THREE.MeshStandardMaterial).emissiveIntensity = rewinding ? 0.6 + 0.6 * Math.max(0, Math.sin(t * 6 - i)) : on ? 0.5 : 0.05
    })
  })
  const dim = status === 'dim' ? 0.35 : 1
  const glass = hovered || selected || status === 'active' ? '#fde68a' : '#f59e0b'
  const N = 7
  return (
    <group position={position} {...handlers}>
      <mesh position={[0, 1.0, 0]}>
        <cylinderGeometry args={[0.8, 0.8, 2, 28, 1, true]} />
        <meshStandardMaterial color={glass} transparent opacity={0.18 * dim} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={rings}>
        {Array.from({ length: N }, (_, i) => (
          <mesh key={i} position={[0, 0.2 + i * 0.25, 0]} rotation={[Math.PI / 2, 0, (i * Math.PI) / 5]}>
            <torusGeometry args={[0.55, 0.07, 8, 24, Math.PI * 1.7]} />
            <meshStandardMaterial color={on ? '#fbbf24' : '#475569'} emissive={on ? '#f59e0b' : '#1e293b'} emissiveIntensity={0.5} transparent opacity={dim} />
          </mesh>
        ))}
      </group>
      <Html position={[0, 2.45, 0]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div className="flex flex-col items-center gap-0.5 whitespace-nowrap" style={{ opacity: dim }}>
          <div className="rounded-md border border-amber-400/60 bg-surface/85 px-1.5 text-[10px] font-semibold text-amber-100">
            {tr('flashbackLogs.flashbackLogsFra')} {on ? 'ON' : 'OFF'}
          </div>
          {restorePoints.map((r) => (
            <div key={r} className="rounded bg-amber-950/85 px-1.5 font-mono text-[9px] text-amber-200">
              ⚑ {r}
            </div>
          ))}
          {rewinding && <div className="rounded bg-amber-400/90 px-1.5 text-[10px] font-bold text-slate-900">⟲ FLASHBACK DATABASE</div>}
        </div>
      </Html>
    </group>
  )
}
