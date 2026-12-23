import {
  ACESFilmicToneMapping,
  RenderPipeline,
  type DirectionalLight,
  type PerspectiveCamera,
  type Scene,
  type WebGPURenderer,
  type Node,
} from 'three/webgpu'
import {
  dot,
  mix,
  mrt,
  normalView,
  output,
  pass,
  screenUV,
  smoothstep,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { godrays } from 'three/addons/tsl/display/GodraysNode.js'
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { traa } from 'three/addons/tsl/display/TRAANode.js'
import { aspect, elapsed, lookAngle, night, rain, shaftTint, wet, wiperPhase } from './sky'
import type { QualityConfig } from '../ui/quality'

// Two independent layers, sheared by wind and staggered by column.
// Apply after temporal resolve so fast streaks don't leave ghost trails.
function streaks(columns: number, speed: number) {
  const uv = screenUV
  const x = uv.x.add(uv.y.mul(0.077)).mul(columns)
  const seed = x.floor().mul(48.61).sin().mul(1237.4).fract()
  const y = uv.y
    .mul(columns / 11)
    .sub(elapsed.mul(seed.add(1)).mul(speed))
    .add(seed.mul(17))
  const cell = vec2(x.floor(), y.floor())
  const drop = dot(cell, vec2(13.51, 47.17)).sin().mul(417.72).fract()
  const dx = x.fract().sub(drop.mul(0.8).add(0.1)).abs()
  return smoothstep(0, columns / 1100, dx)
    .oneMinus()
    .mul(smoothstep(0.25, 0.55, y.fract()))
    .mul(smoothstep(0.55, 0.62, y.fract()).oneMinus())
    .mul(drop)
}

// Invert the cab projection at the glass plane and compute the time
// since the blade crossed this angle, on either half of the sweep.
function windshield() {
  const xy = screenUV
    .sub(0.5)
    .mul(vec2(aspect, -1))
    .mul(2 * 1.28 * Math.tan((61 * Math.PI) / 360))
  const arm = vec2(xy.x.abs().sub(0.256), xy.y.add(0.157))
  const radius = arm.length()
  const angle = arm.y.atan(arm.x).sub(0.08).sub(radius.max(0.05).reciprocal().mul(0.031))
  const reach = smoothstep(0.07, 0.09, radius)
    .mul(smoothstep(0.86, 0.88, radius).oneMinus())
    .mul(smoothstep(0, 0.02, angle))
    .mul(smoothstep(1.44, 1.46, angle).oneMinus())
  const crossing = angle
    .div(1.46)
    .clamp()
    .mul(2)
    .oneMinus()
    .acos()
    .div(2 * Math.PI)
  const age = wiperPhase.sub(crossing).fract().min(wiperPhase.add(crossing).fract())
  const cleared = smoothstep(0, 0.38, age).oneMinus().mul(reach).mul(smoothstep(0, 0.35, lookAngle.abs()).oneMinus())
  const grid = xy.mul(27)
  const hash = dot(grid.floor(), vec2(27.53, 19.81))
  const seed = hash.sin().mul(437.14).fract()
  const life = elapsed.mul(seed.mul(0.7).add(0.23)).add(seed.mul(9)).fract()
  const center = vec2(hash.cos().mul(91.3).fract(), seed).mul(0.65).add(0.17)
  const drop = grid
    .fract()
    .sub(center)
    .add(vec2(0, life.mul(life).mul(0.15)))
    .mul(vec2(1.25, 1))
    .div(seed.mul(0.11).add(0.05))
  const rim = smoothstep(0.54, 0.97, drop.length()).mul(smoothstep(0.97, 1.27, drop.length()).oneMinus())
  const sparkle = smoothstep(0.0, 0.65, drop.sub(vec2(0.25, -0.48)).length()).oneMinus()
  return rim.mul(0.21).add(sparkle.mul(1.35)).mul(life.mul(Math.PI).sin()).mul(cleared.oneMinus())
}

export function pipeline(
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  sun: DirectionalLight,
  quality: QualityConfig | boolean,
) {
  const high = typeof quality === 'boolean' ? quality : quality.postFx
  const shadows = typeof quality === 'boolean' ? quality : quality.shadows
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.shadowMap.enabled = shadows
  const beauty = pass(scene, camera)
  const color = beauty.getTextureNode()
  const depth = beauty.getTextureNode('depth')
  let image: Node<'vec4'> = color
  if (high) {
    // Signed view normals with the wettable surface roughness in alpha.
    // The default 1 excludes cab glass, signs, windows and the sky from SSR.
    beauty.setMRT(mrt({ output, normal: vec4(normalView, 1), velocity }))
    const normal = beauty.getTextureNode('normal')
    const motion = beauty.getTextureNode('velocity')
    const horizon = ao(depth, normal, camera)
    horizon.resolutionScale = 0.5
    horizon.samples.value = 8
    horizon.radius.value = 1.45
    horizon.thickness.value = 0.32
    horizon.useTemporalFiltering = true
    const rays = godrays(depth, camera, sun)
    rays.resolutionScale = 0.25
    rays.raymarchSteps.value = 32
    rays.density.value = 0.62
    rays.maxDensity.value = 0.44
    const shafts = bilateralBlur(rays.getTextureNode(), undefined, 1.5, 0.055)
    const reflection = smoothstep(0.18, 0.52, normal.a).oneMinus().mul(wet)
    // SSR's non-metal early-out is a trace mask here. Apply dielectric
    // weighting separately, after the half-res trace and roughness blur.
    const mirror = ssr(color, depth, normal as unknown as Node<'vec3'>, {
      camera,
      metalnessNode: reflection,
      roughnessNode: normal.a,
    })
    mirror.resolutionScale = 0.5
    mirror.quality.value = 0.32
    mirror.maxDistance.value = 50
    mirror.thickness.value = 0.34
    mirror.blurQuality = 1
    const occluded = color.rgb.mul(horizon.getTextureNode().r.mul(0.64).add(0.36))
    const outdoor = smoothstep(1.4, 6, beauty.getViewZNode().negate())
    const lit = occluded.add(shafts.getTextureNode().r.mul(shaftTint).mul(outdoor))
    const glossy = lit.add(mirror.rgb.mul(reflection.mul(0.58)))
    image = traa(vec4(glossy, 1), depth, motion, camera)
  }
  const glow = bloom(image, 0.15, 0.27, 1.05)
  glow.setResolutionScale(0.5)
  const outside = smoothstep(1.36, 1.55, beauty.getViewZNode().negate())
  const drops = streaks(147, 13).add(streaks(86, 9)).mul(0.74).add(windshield()).mul(rain).mul(outside)
  const water = mix(vec3(0.34, 0.43, 0.52), vec3(0.091, 0.128, 0.18), night)
  return new RenderPipeline(renderer, vec4(image.rgb.add(glow.rgb).add(water.mul(drops)), 1))
}
