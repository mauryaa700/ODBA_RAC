import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { AdaptiveDpr, Html, Line, OrbitControls } from '@react-three/drei'
import { SceneFog, SceneLights, SceneTheme } from './SceneTheme'
import { componentById } from '../../data/components'
import { MAA_BIN_POS, MAA_CLIENTS_POS, MAA_CUSTOM_IDS, MAA_FRA_POS, MAA_HYD2_POS, MAA_VAULT_POS, maaComponents, maaId, maaNodeId, maaNodePos, type MaaSiteId } from '../../data/maaComponents'
import { MAA_CAM } from '../../data/maaScenarios'
import { maaNodeLabel } from '../../data/maaVisual'
import { makeCurve } from '../../animation/paths'
import { dbByName, linkOk, primaryDb, primaryOpen } from '../../simulation/dataGuardSimulator'
import { nodeById } from '../../simulation/racSimulator'
import { maaUsers, ordersAt, primarySite, type MaaState, type MaaWhere } from '../../simulation/maaOrchestrator'
import { getActiveMaa, getCurrentStep, useExplorerStore, type SceneMode } from '../../store/useExplorerStore'
import { prefersReducedMotion } from '../../lib/renderMode'
import { useNodeVisual } from '../../hooks/useNodeVisual'
import type { Vec3 } from '../../types'
import { CameraRig } from './CameraRig'
import { ComponentNode } from './ComponentNode'
import { DataPacket } from './DataPacket'
import { Crown, MapFloor, Observer, SitePad } from './dg/DataGuardScene'
import { BackupVault } from './BackupVault'
import { FlashbackLogs } from './FlashbackLogs'
import { RecycleBin } from './RecycleBin'
import { tr } from '../../i18n'

const SITES: MaaSiteId[] = ['mum', 'hyd']
const HOME = MAA_CAM.overview
const DRAWN = maaComponents.filter((c) => !MAA_CUSTOM_IDS.has(c.id))
const pos = (id: string, add: Vec3 = [0, 0, 0]): Vec3 => {
  const p = componentById[id].position
  return [p[0] + add[0], p[1] + add[1], p[2] + add[2]]
}

/**
 * MAA: the Data Guard map with a 2-node RAC cluster on each site (scaled-down RAC parts), the WAN
 * redo transport, the Backup & Recovery vault (RMAN, flashback logs), the recycle bin, the
 * delayed standby hyd2 and the users. It COMPOSES the existing pieces: the Data Guard map floor,
 * site pads (fire / flood), crown and observer, the shared component primitives, packets and
 * camera rig. Everything follows the MAA orchestrator (which runs the RAC and DG simulators).
 */
export default function MaaScene({ mode }: { mode: SceneMode }) {
  const active = useExplorerStore((s) => s.renderMode === '3d')
  const maa = useExplorerStore((s) => getActiveMaa(s))
  const troubleshoot = mode === 'troubleshoot'
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      aria-label={tr('maaScene.n3dViewOfAMaximumAvailability')}
      role="img"
      camera={{ position: HOME.position, fov: 45, near: 0.1, far: 300 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault()
          const canvas = gl.domElement
          window.setTimeout(() => {
            if (canvas.isConnected) useExplorerStore.getState().setRenderMode('2d', 'the 3D graphics context was lost', false)
          }, 0)
        })
      }}
    >
      <Html>
        <span />
      </Html>
      <SceneLights />
      <SceneFog />
      <SceneTheme />
      <MapFloor />
      {maa && (
        <>
          {SITES.map((site) => (
            <SitePad key={site} site={site} dg={maa.dg} />
          ))}
          <Crown dg={maa.dg} />
          {maa.dg.observer.enabled && <Observer dg={maa.dg} />}
          {SITES.map((site) => (
            <SiteCluster key={site} maa={maa} site={site} />
          ))}
          <Wan maa={maa} />
          <Users maa={maa} />
          <Vault maa={maa} />
          <DelayedStandby maa={maa} />
          <OrdersTiles maa={maa} />
          <Headline maa={maa} />
        </>
      )}
      {DRAWN.map((c) => (
        <ComponentNode key={c.id} component={c} />
      ))}
      {!troubleshoot && <DataPacket />}
      <OrbitControls makeDefault target={HOME.lookAt} enableDamping dampingFactor={0.08} minDistance={4} maxDistance={90} maxPolarAngle={Math.PI * 0.47} />
      <AdaptiveDpr pixelated />
      <CameraRig home={HOME} />
    </Canvas>
  )
}

const ROLE_COLOR = { PRIMARY: '#38bdf8', 'PHYSICAL STANDBY': '#34d399', 'SNAPSHOT STANDBY': '#fbbf24' } as const

/** Site title, node state badges, interconnect cable and storage links of one RAC cluster. */
function SiteCluster({ maa, site }: { maa: MaaState; site: MaaSiteId }) {
  const db = dbByName(maa.dg, site)
  const down = !maa.storageUp[site]
  const roleText = down ? tr('maaScene.siteDown') : db?.needsReinstate ? tr('maaScene.failedPrimaryNeedsReinstate') : db?.role === 'PRIMARY' ? `PRIMARY · ${primaryOpen(maa.dg) ? 'READ WRITE' : 'DOWN'}` : `PHYSICAL STANDBY · ${db?.openMode ?? ''}`
  const color = down ? '#f87171' : db?.needsReinstate ? '#fca5a5' : ROLE_COLOR[db?.role ?? 'PHYSICAL STANDBY']
  const title = site === 'mum' ? tr('maaScene.primaryMumbai') : tr('maaScene.standbyHyderabad')
  const icOk = maa.rac[site].nodes.every((n) => n.powered && n.icUp) && !down
  const asm = pos(maaId(site, 'asm'))
  return (
    <group>
      <Html position={[asm[0], 0.2, 6.9]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div className="flex flex-col items-center gap-0.5 whitespace-nowrap">
          <div className="rounded-md bg-surface/90 px-2.5 py-0.5 text-sm font-bold text-white shadow">{title}</div>
          <div className="rounded px-1.5 text-[10px] font-semibold" style={{ color, background: '#0a1024cc' }}>{tr('maaScene.n2NodeRac', { site, roleText })}</div>
        </div>
      </Html>
      {/* private interconnect cable between the two nodes, through the switch */}
      <Line points={[pos(maaNodeId(site, 1), [1.6, -1.3, 0]), pos(maaId(site, 'ic')), pos(maaNodeId(site, 2), [-1.6, -1.3, 0])]} color={icOk ? '#38bdf8' : '#ef4444'} lineWidth={2} transparent opacity={0.85} />
      {/* each node to the shared ASM storage */}
      {([1, 2] as const).map((n) => (
        <Line key={n} points={[pos(maaNodeId(site, n), [0, -1.7, -1.5]), [pos(maaNodeId(site, n))[0], 0.25, asm[2] + 1.4]]} color="#2f6f55" lineWidth={1} transparent opacity={0.8} />
      ))}
      {([1, 2] as const).map((n) => (
        <NodeBadge key={n} maa={maa} site={site} n={n} />
      ))}
    </group>
  )
}

function NodeBadge({ maa, site, n }: { maa: MaaState; site: MaaSiteId; n: 1 | 2 }) {
  const node = nodeById(maa.rac[site], n)
  const p = maaNodePos(site, n)
  const ok = !!node && node.powered && node.state === 'UP' && maa.storageUp[site]
  const r = maa.rac[site].recovery
  const recovering = r && r.phase !== 'done' && r.by === n
  const text = recovering ? tr('maaScene.smonRecoveringOrcl', { failed: r.failed, phase: r.phase }) : maaNodeLabel(maa, site, n)
  return (
    <Html position={[p[0], 4.05, p[2]]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
      <div
        className={`whitespace-nowrap rounded px-1.5 py-px text-[10px] font-semibold ${recovering ? 'bg-amber-400/90 text-slate-900' : ok ? 'bg-emerald-950/85 text-emerald-200' : 'bg-red-950/90 text-red-200'}`}
      >
        {ok || recovering ? '●' : '✕'} {text}
      </div>
    </Html>
  )
}

/** WAN tube from the primary's redo transport to the standby's RFS, with redo flowing; a branch to hyd2. */
function Wan({ maa }: { maa: MaaState }) {
  const from: MaaSiteId = primaryDb(maa.dg)?.name === 'hyd' ? 'hyd' : 'mum'
  const to: MaaSiteId = from === 'mum' ? 'hyd' : 'mum'
  const curve = useMemo(() => {
    const path = new THREE.CurvePath<THREE.Vector3>()
    path.add(makeCurve(pos(maaId(from, 'tt')), pos('maa-wan')))
    path.add(makeCurve(pos('maa-wan'), pos(maaId(to, 'rfs'))))
    return path
  }, [from, to])
  const geo = useMemo(() => new THREE.TubeGeometry(curve as unknown as THREE.Curve<THREE.Vector3>, 100, 0.13, 10, false), [curve])
  const up = maa.dg.netUp && maa.storageUp.mum && maa.storageUp.hyd
  const flowing = primaryOpen(maa.dg) && linkOk(maa.dg)
  const color = up ? '#38bdf8' : '#ef4444'
  const branch = useMemo(() => makeCurve(pos('maa-wan'), pos('maa-hyd2', [-2.5, 0, 0]), 1.2), [])
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const point = useMemo(() => new THREE.Vector3(), [])
  const N = 6
  const reduced = prefersReducedMotion()
  useFrame((state) => {
    const t = reduced ? 0 : state.clock.elapsedTime
    refs.current.forEach((m, i) => {
      if (!m) return
      m.visible = flowing
      if (!flowing) return
      if (i < N) curve.getPointAt((t / 1.6 + i / N) % 1, point)
      else branch.getPointAt((t / 3 + (i - N) / 3) % 1, point)
      m.position.copy(point)
    })
  })
  const mid = pos('maa-wan')
  return (
    <group>
      <mesh
        geometry={geo}
        onClick={(e) => {
          e.stopPropagation()
          useExplorerStore.getState().select('maa-wan')
        }}
      >
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} transparent opacity={up ? 0.5 : 0.3} />
      </mesh>
      {maa.delayed.enabled && <Line points={branch.getPoints(30)} color="#2dd4bf" lineWidth={1.2} dashed dashSize={0.4} gapSize={0.25} transparent opacity={0.8} />}
      {Array.from({ length: N + 3 }, (_, i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} raycast={() => null}>
          <sphereGeometry args={[i < N ? 0.13 : 0.1, 10, 10]} />
          <meshStandardMaterial color={i < N ? '#fde68a' : '#5eead4'} emissive={i < N ? '#fbbf24' : '#2dd4bf'} emissiveIntensity={2} toneMapped={false} />
        </mesh>
      ))}
      <Html position={[mid[0], mid[1] + 2.6, mid[2]]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <button
          type="button"
          className={`pointer-events-auto whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${up ? 'bg-sky-950/85 text-sky-200' : 'bg-red-950/90 text-red-200'}`}
          onClick={() => useExplorerStore.getState().select('maa-wan')}
        >
          {flowing ? tr('maaScene.dataGuardRedo', { transport: maa.dg.transport, v1: maa.dg.mode.replace('Max', 'Max ') }) : tr('maaScene.noRedoTransport')}
        </button>
      </Html>
    </group>
  )
}

/** Eight users: green working, gray lost, lines to the SCAN of the site they use. */
function Users({ maa }: { maa: MaaState }) {
  const users = maaUsers(maa)
  const ok = users.filter((u) => u.state !== 'lost')
  const site = ok[0]?.site
  const c = MAA_CLIENTS_POS
  const { status, hovered, selected, handlers } = useNodeVisual('maa-clients')
  return (
    <group>
      {site && <Line points={[[c[0], 1.0, c[2] - 1.4], pos(maaId(site, 'scan'), [0, 0.3, 0.4])]} color="#86efac" lineWidth={2} transparent opacity={0.85} />}
      {users.map((u, i) => {
        const x = c[0] + ((i % 4) - 1.5) * 1.15
        const z = c[2] + (i < 4 ? -0.55 : 0.65)
        const col = u.state === 'lost' ? '#64748b' : u.state === 'moved' ? '#4ade80' : '#22c55e'
        return (
          <group key={u.id} position={[x, 0, z]} {...handlers}>
            <mesh position={[0, 0.45, 0]}>
              <capsuleGeometry args={[0.22, 0.4, 4, 10]} />
              <meshStandardMaterial color={col} emissive={col} emissiveIntensity={u.state === 'lost' ? 0.05 : 0.45} transparent opacity={status === 'dim' ? 0.4 : 1} />
            </mesh>
            <mesh position={[0, 1.02, 0]}>
              <sphereGeometry args={[0.2, 14, 14]} />
              <meshStandardMaterial color={col} emissive={col} emissiveIntensity={u.state === 'lost' ? 0.05 : 0.45} transparent opacity={status === 'dim' ? 0.4 : 1} />
            </mesh>
          </group>
        )
      })}
      <Html position={[c[0], 2.1, c[2] + 1.4]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <button
          type="button"
          onClick={() => useExplorerStore.getState().select('maa-clients')}
          className={`pointer-events-auto whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${hovered || selected ? 'border-violet-300 bg-violet-400 text-slate-900' : 'border-violet-400/60 bg-surface/85 text-violet-100'}`}
        >
          {tr('maaScene.users')} {ok.length} {tr('maaScene.of')} {users.length} {tr('maaScene.working')}{site ? ` ${tr('maaScene.viaScan', { site })}` : ''}
        </button>
      </Html>
    </group>
  )
}

function Vault({ maa }: { maa: MaaState }) {
  const step = useExplorerStore((s) => getCurrentStep(s))
  const challenge = useExplorerStore((s) => s.maaChallenge !== null)
  const rec = maa.recovery?.ok ? maa.recovery.path : null
  const playing = (path: string, stepId: string) => rec === path && (step?.id === stepId || challenge)
  const bin = maa.recycleBin.objects.map((o) => `${o.name} (${o.original})`)
  const vaultCenter: Vec3 = [MAA_VAULT_POS[0], 0, MAA_VAULT_POS[2]]
  return (
    <>
      <BackupVault position={vaultCenter} size={[9.6, 2.6, 3.4]} valid={maa.backups.valid} restoring={playing('rman', 'maa-c3-rman')} lastBackup={maa.backups.lastLevel0} />
      <FlashbackLogs position={MAA_FRA_POS} on={maa.flashbackLogging} rewinding={playing('flashbackDb', 'maa-c3-fbdb')} restorePoints={maa.restorePoints.map((r) => r.name)} />
      <RecycleBin position={MAA_BIN_POS} items={bin} enabled={maa.recycleBin.enabled} restoring={playing('flashbackDrop', 'maa-c3-fbdrop')} />
    </>
  )
}

/** hyd2: a single-instance physical standby that applies redo 60 minutes late. */
function DelayedStandby({ maa }: { maa: MaaState }) {
  const v = useNodeVisual('maa-hyd2')
  if (!maa.delayed.enabled) return null
  const p = MAA_HYD2_POS
  const up = maa.storageUp.hyd
  const color = !up ? '#475569' : v.hovered || v.selected || v.status === 'active' ? '#5eead4' : '#2dd4bf'
  const dim = v.status === 'dim' ? 0.35 : 1
  return (
    <group position={p}>
      <mesh position={[0, 1.2, 0]} {...v.handlers}>
        <boxGeometry args={[5, 2.4, 3]} />
        <meshStandardMaterial color={color} transparent opacity={0.16 * dim} emissive={color} emissiveIntensity={0.2} depthWrite={false} />
      </mesh>
      <Line
        points={[[-2.5, 0.02, -1.5], [2.5, 0.02, -1.5], [2.5, 0.02, 1.5], [-2.5, 0.02, 1.5], [-2.5, 0.02, -1.5]]}
        color={color}
        lineWidth={1.5}
        transparent
        opacity={dim}
      />
      {/* received-but-not-applied redo queue */}
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[-1.6 + i * 0.5, 0.35, 0.6]} raycast={() => null}>
          <boxGeometry args={[0.36, 0.36, 0.36]} />
          <meshStandardMaterial color="#5eead4" emissive="#14b8a6" emissiveIntensity={0.6} transparent opacity={0.85 * dim} />
        </mesh>
      ))}
      <mesh position={[1.4, 0.55, -0.5]} raycast={() => null}>
        <cylinderGeometry args={[0.35, 0.35, 0.9, 16]} />
        <meshStandardMaterial color="#35d07f" emissive="#35d07f" emissiveIntensity={0.3} transparent opacity={dim} />
      </mesh>
      <Html position={[0, 2.95, 0]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <button
          type="button"
          onClick={() => useExplorerStore.getState().select('maa-hyd2')}
          className="pointer-events-auto flex flex-col items-center gap-0.5 whitespace-nowrap"
          style={{ opacity: dim }}
        >
          <span className="rounded-md border border-teal-400/70 bg-surface/90 px-2 py-0.5 text-[11px] font-bold text-teal-100">{tr('maaScene.hyd2DelayedStandby')}</span>
          <span className="rounded bg-surface/85 px-1.5 text-[9.5px] text-teal-200">{tr('maaScene.delayminsRedoReceivedNowAppliedMin', { delayMins: maa.delayed.delayMins, delayMins2: maa.delayed.delayMins })}</span>
        </button>
      </Html>
    </group>
  )
}

/** Chapter 3: the ORDERS table as each database sees it. */
function OrdersTiles({ maa }: { maa: MaaState }) {
  if (!maa.ops.some((o) => o.table === 'ORDERS')) return null
  const spots: [MaaWhere, Vec3][] = [
    ['mum', pos(maaId('mum', 'data'), [0, 1.45, 0])],
    ['hyd', pos(maaId('hyd', 'data'), [0, 1.45, 0])],
    ['hyd2', [MAA_HYD2_POS[0] + 1.4, 1.75, MAA_HYD2_POS[2] - 0.5]],
  ]
  return (
    <>
      {spots.map(([w, p]) => {
        const t = ordersAt(maa, w)
        if (!t) return null
        return (
          <Html key={w} position={p} center zIndexRange={[22, 12]} style={{ pointerEvents: 'none' }}>
            <div
              className={`whitespace-nowrap rounded border px-1.5 py-px font-mono text-[10px] font-semibold ${t.present ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-200' : 'border-red-400/80 bg-red-950/90 text-red-200'}`}
            >
              {t.present ? tr('maaScene.ordersRows', { v0: t.rows.toLocaleString('en-US') }) : tr('maaScene.ordersDropped')}
            </div>
          </Html>
        )
      })}
    </>
  )
}

/** Corrupt block marker (the headline itself is a DOM overlay: MaaHeadline). */
function Headline({ maa }: { maa: MaaState }) {
  const corrupt = maa.corrupt ? (
    <Html position={pos(maaId(primarySite(maa) ?? 'mum', 'data'), [0, 2.3, 0])} center zIndexRange={[22, 12]} style={{ pointerEvents: 'none' }}>
      <div className="whitespace-nowrap rounded bg-red-600/90 px-1.5 text-[10px] font-bold text-white">{tr('maaScene.ora01578Block1234Corrupt')}</div>
    </Html>
  ) : null
  return corrupt
}

