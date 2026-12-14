import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useScenePalette } from '../../theme/themeStore'

/** Lights shared by every 3D scene, with intensities from the theme palette. */
export function SceneLights() {
  const p = useScenePalette()
  return (
    <>
      <ambientLight intensity={p.lights.ambient} />
      <hemisphereLight args={[p.lights.hemiSky, p.lights.hemiGround, p.lights.hemi]} />
      <directionalLight position={[10, 20, 12]} intensity={p.lights.directional} />
    </>
  )
}

/** Distance fog in the theme's background colour. */
export function SceneFog() {
  const p = useScenePalette()
  return <fog attach="fog" args={[p.fog.color, p.fog.near, p.fog.far]} />
}

interface Outlined {
  outline: THREE.Mesh
  source: THREE.Mesh
}

/**
 * Applies the light/dark palette to whatever the scene components created:
 *  - tunes material colours for the theme (darker, more saturated in light mode),
 *  - adds subtle inverted-hull outlines to solid parts in light mode.
 * Emissive glow is scaled at shader level (see setEmissiveScale). One instance per Canvas.
 */
export function SceneTheme() {
  const palette = useScenePalette()
  const outlines = useRef<Outlined[]>([])
  const frame = useRef(0)
  const outlineMat = useRef<THREE.MeshBasicMaterial | null>(null)

  useEffect(
    () => () => {
      for (const o of outlines.current) o.outline.removeFromParent()
      outlines.current = []
      outlineMat.current?.dispose()
    },
    [],
  )

  useFrame(({ scene }) => {
    if (palette.name !== 'light') return
    for (const o of outlines.current) {
      const m = o.source.material as THREE.MeshStandardMaterial
      o.outline.visible = o.source.visible && m.visible && m.opacity > 0.45
    }
    if (frame.current++ % 20 !== 0) return
    if (!outlineMat.current) {
      outlineMat.current = new THREE.MeshBasicMaterial({ color: palette.outline.color, side: THREE.BackSide, transparent: true, opacity: palette.outline.opacity, depthWrite: false })
    }
    scene.traverse((obj) => {
      if (obj.userData.oaeOutline) return
      const mesh = obj as THREE.Mesh
      const mats = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material
      if (!mats) return
      for (const mat of Array.isArray(mats) ? mats : [mats]) tuneMaterial(mat, palette.tune)
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || mesh.userData.oaeHasOutline || Array.isArray(mats)) return
      const m = mats as THREE.MeshStandardMaterial
      if (!m.isMeshStandardMaterial || m.opacity < 0.5 || !m.visible) return
      const geo = mesh.geometry
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const r = geo.boundingSphere?.radius ?? 0
      if (r < 0.08 || r > 6) return
      const c = geo.boundingSphere!.center
      if (c.length() > r * 0.2) return // off-centre geometry would scale away from itself
      const outline = new THREE.Mesh(geo, outlineMat.current!)
      outline.userData.oaeOutline = true
      outline.scale.setScalar(1 + palette.outline.thickness / Math.max(r, 0.3))
      outline.raycast = () => {}
      outline.renderOrder = -1
      mesh.add(outline)
      mesh.userData.oaeHasOutline = true
      outlines.current.push({ outline, source: mesh })
    })
  })
  return null
}

function tuneMaterial(mat: THREE.Material, tune: (hex: string) => string) {
  const m = mat as THREE.Material & { color?: THREE.Color; emissive?: THREE.Color }
  if (!m.color || !(m.color instanceof THREE.Color)) return
  if (m.userData.oaeNoTune) return // e.g. floors that already take their colour from the palette
  const hex = '#' + m.color.getHexString()
  if (m.userData.oaeTunedHex === hex) return
  const tuned = tune(hex)
  m.color.set(tuned)
  m.userData.oaeTunedHex = '#' + m.color.getHexString()
  const base = m.userData.baseEmissive as THREE.Color | undefined
  if (base instanceof THREE.Color && !m.userData.oaeTunedEmissive) {
    base.set(tune('#' + base.getHexString()))
    m.userData.oaeTunedEmissive = true
  }
}

export { setEmissiveScale } from '../../theme/emissive'
