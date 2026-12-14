import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import { useNodeVisual } from '../../hooks/useNodeVisual'
import { prefersReducedMotion } from '../../lib/renderMode'
import type { Vec3 } from '../../types'
import { tr } from '../../i18n'

/**
 * "Backup & Recovery" vault near the primary site: an open vault frame holding RMAN backup sets
 * (disk) and a tape cartridge. It glows while RMAN restores from it. The flashback logs cylinder
 * and the recycle bin are drawn by their own components.
 */
export function BackupVault({ position, size, valid, restoring, lastBackup }: { position: Vec3; size: Vec3; valid: boolean; restoring: boolean; lastBackup: string }) {
  const vault = useNodeVisual('maa-vault')
  const rman = useNodeVisual('maa-rman')
  const glow = useRef<THREE.PointLight>(null)
  const reduced = prefersReducedMotion()
  useFrame((state) => {
    if (glow.current) glow.current.intensity = restoring ? 6 + (reduced ? 0 : Math.sin(state.clock.elapsedTime * 5) * 3) : 0
  })
  const [w, h, d] = size
  const dim = vault.status === 'dim' && rman.status === 'dim' ? 0.35 : 1
  const edge = vault.hovered || vault.selected || vault.status === 'active' ? '#fde68a' : '#fbbf24'
  const corners: Vec3[] = [
    [-w / 2, 0, -d / 2],
    [w / 2, 0, -d / 2],
    [w / 2, 0, d / 2],
    [-w / 2, 0, d / 2],
  ]
  return (
    <group position={position}>
      {/* floor plate and an open wireframe vault */}
      <mesh position={[0, 0.06, 0]} raycast={() => null}>
        <boxGeometry args={[w, 0.12, d]} />
        <meshStandardMaterial color="#78350f" transparent opacity={0.35 * dim} emissive="#f59e0b" emissiveIntensity={0.08} />
      </mesh>
      <Line points={[...corners, corners[0]].map((c) => [c[0], 0.14, c[2]] as Vec3)} color={edge} lineWidth={1.5} transparent opacity={dim} />
      <Line points={[...corners, corners[0]].map((c) => [c[0], h, c[2]] as Vec3)} color={edge} lineWidth={1} transparent opacity={0.6 * dim} />
      {corners.map((c, i) => (
        <Line key={i} points={[[c[0], 0.14, c[2]], [c[0], h, c[2]]]} color={edge} lineWidth={1} transparent opacity={0.6 * dim} />
      ))}
      {/* clickable back wall for the vault itself */}
      <mesh position={[0, h / 2, -d / 2]} {...vault.handlers}>
        <boxGeometry args={[w, h, 0.08]} />
        <meshStandardMaterial color="#f59e0b" transparent opacity={0.08 * dim} depthWrite={false} />
      </mesh>
      {/* RMAN backup sets (disk) + a tape */}
      <group position={[1.4, 0, 0]} {...rman.handlers}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0.3 + i * 0.42, 0]}>
            <boxGeometry args={[1.8, 0.34, 1.2]} />
            <meshStandardMaterial color={valid ? '#fbbf24' : '#7f1d1d'} emissive={valid ? '#f59e0b' : '#7f1d1d'} emissiveIntensity={restoring ? 0.9 : 0.3} transparent opacity={dim} />
          </mesh>
        ))}
        <mesh position={[1.8, 0.3, 0]}>
          <boxGeometry args={[0.7, 0.45, 0.9]} />
          <meshStandardMaterial color="#334155" emissive="#64748b" emissiveIntensity={0.2} transparent opacity={dim} />
        </mesh>
      </group>
      <pointLight ref={glow} position={[1.4, 1.6, 0.8]} color="#fbbf24" distance={8} intensity={0} />
      <Html position={[0, h + 0.5, 0]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div className="flex flex-col items-center gap-0.5 whitespace-nowrap" style={{ opacity: dim }}>
          <div className="rounded-md border border-amber-400/70 bg-surface/90 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-100">{tr('backupVault.backupRecovery')}</div>
        </div>
      </Html>
      <Html position={[1.4, 1.75, 0.2]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div className="flex flex-col items-center gap-0.5 whitespace-nowrap" style={{ opacity: dim }}>
          <div className={`rounded px-1.5 text-[10px] font-semibold ${valid ? 'bg-amber-950/85 text-amber-100' : 'bg-red-950/90 text-red-200'}`}>
            {tr('backupVault.rmanBackups')} {valid ? '' : '· INVALID'}
          </div>
          <div className="rounded bg-surface/85 px-1.5 text-[9px] text-slate-300">{lastBackup}</div>
          {restoring && <div className="rounded bg-amber-400/90 px-1.5 text-[10px] font-bold text-slate-900">{tr('backupVault.recoverTableAuxiliaryInstance')}</div>}
        </div>
      </Html>
    </group>
  )
}
