import { Canvas } from '@react-three/fiber'
import { AdaptiveDpr, Grid, Html, OrbitControls } from '@react-three/drei'
import { useModule } from '../../modules/useModule'
import { useExplorerStore } from '../../store/useExplorerStore'
import { prefersReducedMotion } from '../../lib/renderMode'
import { CameraRig } from './CameraRig'
import { ComponentNode } from './ComponentNode'
import { ConnectionLine } from './ConnectionLine'
import { DataPacket } from './DataPacket'
import { LayerLabels } from './LayerLabels'
import { SceneFog, SceneLights, SceneTheme } from '../../../components/3d/SceneTheme'
import { useScenePalette } from '../../../theme/themeStore'

/** The full 3D scene. Loaded lazily from App so the UI shell paints first. */
export default function Scene() {
  const { components, connections, defaultCamera, floorY, text } = useModule()
  // Stop rendering while another page is shown.
  const active = useExplorerStore((s) => s.renderMode === '3d' && (s.view === 'explorer' || s.view === 'home'))
  const hero = useExplorerStore((s) => s.view === 'home')
  const reduced = prefersReducedMotion()
  const palette = useScenePalette()
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      aria-label={text.sceneAria}
      role="img"
      performance={{ min: 0.5 }}
      onCreated={({ gl }) => {
        // If the GPU drops the context (driver reset, too many tabs), fall back to the 2D diagram.
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault()
          useExplorerStore.getState().setRenderMode('2d', 'the 3D graphics context was lost', false)
        })
      }}
      camera={{ position: defaultCamera.position, fov: 45, near: 0.1, far: 300 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      {/* Workaround: the first drei <Html> mounted in this Canvas never reaches the DOM,
          so mount an empty one first and every real label shows up. */}
      <Html>
        <span />
      </Html>
      {/* Lights, fog and the light/dark material tuning are the app's shared scene theme. */}
      <SceneLights />
      <SceneFog />
      <SceneTheme />
      <pointLight position={[-12, 6, 10]} intensity={40 * palette.lights.pointScale} color="#7c9cff" distance={40} />
      <pointLight position={[12, -2, 10]} intensity={30 * palette.lights.pointScale} color="#5bffb0" distance={35} />

      <Grid
        position={[0, floorY, 0]}
        args={[80, 80]}
        cellSize={1}
        cellThickness={0.5}
        cellColor={palette.grid.cell}
        sectionSize={5}
        sectionThickness={1}
        sectionColor={palette.grid.section}
        fadeDistance={70}
        fadeStrength={1.5}
        infiniteGrid
      />

      {connections.map((c) => (
        <ConnectionLine key={c.id} connection={c} />
      ))}
      {components.map((c) => (
        <ComponentNode key={c.id} component={c} />
      ))}
      <DataPacket />
      <LayerLabels />

      <OrbitControls
        makeDefault
        target={defaultCamera.lookAt}
        enableDamping
        dampingFactor={0.08}
        minDistance={3}
        maxDistance={70}
        maxPolarAngle={Math.PI * 0.85}
        autoRotate={hero && !reduced}
        autoRotateSpeed={0.45}
      />
      <AdaptiveDpr pixelated />
      <CameraRig />
    </Canvas>
  )
}
