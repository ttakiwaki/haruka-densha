import { MeshLambertNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu'
import {
  dot,
  mix,
  normalWorldGeometry,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  normalViewGeometry,
  smoothstep,
  vec3,
  vertexColor,
} from 'three/tsl'
import { elapsed, horizon, night, wet } from '../shaders/sky'

// Shared procedural TSL materials for OSM surroundings (allocated once globally
// so mounting multiple chunks adds zero shader recompilations).
export function createEnvMaterials() {
  // 1. Ground surfaces: parks, woods, lawns, cemeteries, embankments, rail-yard ballast.
  const ground = new MeshStandardNodeMaterial()
  const wp = positionLocal
  const grain = dot(wp.xz.mul(0.21).sin(), wp.zx.mul(0.17).cos()).mul(0.065)
  const macro = dot(wp.xz.mul(0.045).cos(), wp.zx.mul(0.052).sin()).mul(0.055)
  const tint = vertexColor().rgb.mul(grain.add(macro).add(1.0))
  ground.colorNode = tint.mul(wet.mul(-0.28).add(1))
  ground.roughnessNode = mix(0.92, 0.56, wet)
  ground.metalness = 0.0

  // 2. Reflective rivers, canals, and park ponds with gentle animated ripples.
  const water = new MeshStandardNodeMaterial()
  const t = elapsed.mul(0.75)
  const waveA = wp.x.mul(0.32).add(wp.z.mul(0.19)).add(t).sin()
  const waveB = wp.x.mul(-0.24).add(wp.z.mul(0.41)).sub(t.mul(0.8)).cos()
  const ripple = waveA.mul(waveB).mul(0.5).add(0.5)
  const fresnel = dot(normalViewGeometry, positionViewDirection).abs().oneMinus().pow(3.2)
  const deepCol = vec3(0.055, 0.145, 0.185)
  const skyTint = mix(horizon, vec3(0.38, 0.49, 0.58), 0.35)
  const dayWater = mix(deepCol, skyTint, fresnel.mul(0.72).add(ripple.mul(0.09)))
  const nightWater = mix(vec3(0.025, 0.05, 0.075), vec3(0.32, 0.24, 0.16), fresnel.mul(0.58).add(ripple.mul(0.07)))
  water.colorNode = mix(dayWater, nightWater, night)
  water.roughnessNode = mix(0.12, 0.045, wet)
  water.metalnessNode = mix(0.22, 0.38, fresnel)
  water.emissiveNode = nightWater.mul(night).mul(0.32).add(vec3(0.04, 0.05, 0.06).mul(wet).mul(ripple.mul(0.4)))

  // 3. Layered Japanese urban trees (bark trunk + varied cedar/camphor/zelkova crowns).
  const trees = new MeshLambertNodeMaterial()
  const n = normalWorldGeometry
  const leaves = dot(positionLocal.mul(4.1).sin(), positionLocal.zxy.mul(1.1).cos()).mul(0.14).add(0.84)
  const isCrown = smoothstep(-0.44, -0.35, positionGeometry.y)
  const barkCol = vec3(0.36, 0.24, 0.16)
  const crownShade = vec3(0.86, 1.0, 0.80).mul(leaves).mul(n.y.mul(0.18).add(0.84))
  trees.colorNode = mix(barkCol, crownShade, isCrown)
  trees.emissiveNode = vec3(0.02, 0.025, 0.015).mul(night.mul(0.5))

  return { ground, water, trees }
}
export type EnvMaterials = ReturnType<typeof createEnvMaterials>
