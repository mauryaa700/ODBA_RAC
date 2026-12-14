import * as THREE from 'three'

/**
 * Scales every emissive glow in every built-in lit material (the shader chunk is shared by all
 * of them). Light mode uses a low value so glowing parts don't wash out on a light background.
 * Canvases are re-created when the theme changes, so the new value compiles in.
 */
const ORIGINAL_EMISSIVE = THREE.ShaderChunk.emissivemap_fragment
export function setEmissiveScale(scale: number) {
  THREE.ShaderChunk.emissivemap_fragment = scale === 1 ? ORIGINAL_EMISSIVE : `${ORIGINAL_EMISSIVE}\n\ttotalEmissiveRadiance *= ${scale.toFixed(3)};\n`
}
