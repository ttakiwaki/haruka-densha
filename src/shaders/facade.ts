import { MeshStandardNodeMaterial, type Texture } from 'three/webgpu'
import {
  attribute,
  dot,
  mix,
  normalWorldGeometry,
  positionLocal,
  positionViewDirection,
  normalViewGeometry,
  smoothstep,
  texture,
  vec2,
  vec3,
  uv,
} from 'three/tsl'
import { night } from './sky'

export function facade(stone: Texture) {
  const mat = new MeshStandardNodeMaterial()
  const p = positionLocal
  const n = normalWorldGeometry
  // Project along the wall tangent in chunk metres. The cell identity
  // stays fixed when the player's world origin shifts.
  const wall = vec2(p.x.mul(n.z).sub(p.z.mul(n.x)), p.y)
  const layout = attribute('bays', 'vec3')
  const seed = layout.z
  const grid = uv().mul(layout.xy)
  const cell = grid.floor()
  const id = dot(cell, vec2(37.17, 73.1)).add(seed.mul(5.13))
  const random = id.sin().mul(145.51).fract()
  const floor = cell.y.add(seed).mul(9.7).sin().mul(79.2).fract()
  const local = grid.fract()
  const d = local.sub(0.5).abs()
  const width = seed.sin().mul(0.059).add(0.406)
  const height = seed.mul(6.3).cos().mul(0.055).add(0.305)
  const edge = d.x.sub(width).max(d.y.sub(height))
  const aa = grid.fwidth().max(0.016).min(0.46)
  const coverage = aa.x.max(aa.y).mul(0.48)
  const face = smoothstep(0, 0.19, grid.x.min(layout.x.sub(grid.x))).mul(n.y.abs().oneMinus())
  const pane = smoothstep(coverage.negate(), coverage, edge).oneMinus().mul(face)
  const frame = smoothstep(coverage.negate().add(0.042), coverage.add(0.042), edge).oneMinus().mul(face)
  const shadow = smoothstep(0.6, 0.81, local.y).mul(0.46).oneMinus()
  const blind = smoothstep(random.mul(0.68).add(0.34), random.mul(0.68).add(0.37), local.y)
  const mullion = mix(
    smoothstep(0, aa.x.add(0.018), d.x).mul(smoothstep(0, aa.y.add(0.016), local.y.sub(0.63).abs())),
    0.91,
    smoothstep(0.03, 0.15, coverage),
  )
  const grime = texture(stone, wall.div(vec2(12, 18))).rgb
  const lintel = smoothstep(0, 0.045, local.y).mul(0.26).add(0.74)
  const tile = grime
    .mul(0.8)
    .add(0.29)
    .mul(lintel)
    .mul(smoothstep(0, 0.4, uv().y).mul(0.38).add(0.62))
  const fresnel = dot(normalViewGeometry, positionViewDirection).abs().oneMinus().pow(3)
  const glass = mix(vec3(0.069, 0.122, 0.169), vec3(0.36, 0.48, 0.55), fresnel)
    .add(blind.mul(0.11))
    .mul(shadow)
    .mul(mullion.mul(0.75).add(0.25))
  mat.colorNode = mix(tile.mul(frame.mul(0.78).oneMinus()), glass, pane)
  mat.roughnessNode = mix(0.84, 0.24, pane)
  const on = smoothstep(0.49, 0.72, random.mul(0.74).add(floor.mul(0.42)))
  const warmMix = floor.mul(1.35).add(seed.mul(0.17).sin().mul(0.28)).clamp()
  const coolCol = vec3(0.46, 0.71, 0.96)
  const warmCol = vec3(1.0, 0.64, 0.28)
  const amberCol = vec3(0.95, 0.48, 0.22)
  const light = mix(mix(coolCol, warmCol, warmMix), amberCol, random.mul(0.32))
  mat.emissiveNode = light
    .mul(on)
    .mul(night)
    .mul(pane)
    .mul(mullion)
    .mul(shadow)
    .mul(blind.mul(0.65).oneMinus())
    .mul(id.mul(0.82).sin().mul(0.42).add(0.64))
  return mat
}
