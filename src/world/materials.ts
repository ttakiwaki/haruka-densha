import { brick, membrane, neon } from './heroMaterials'
import {
  MeshStandardNodeMaterial,
  MeshBasicNodeMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three/webgpu'
import {
  abs,
  mix,
  mrt,
  normalMap,
  normalView,
  normalWorldGeometry,
  positionLocal,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
  uv,
} from 'three/tsl'
import { facade } from '../shaders/facade'
import { night, wet } from '../shaders/sky'

async function maps(name: string) {
  const loader = new TextureLoader()
  const set = await Promise.all(
    ['', '_arm', '_nor_gl'].map(async (suffix) => {
      const map = await loader.loadAsync('/textures/' + name + suffix + '.jpg')
      map.wrapS = map.wrapT = RepeatWrapping
      if (!suffix) map.colorSpace = SRGBColorSpace
      map.anisotropy = suffix ? 2 : 4
      return map
    }),
  )
  return { diffuse: set[0], arm: set[1], normal: set[2] }
}

type Maps = Awaited<ReturnType<typeof maps>>
function surface(
  set: Maps,
  scale: number,
  kind: 'metal' | 'stone' | 'ballast' | 'roof' | 'road' | 'platform',
) {
  const n = normalWorldGeometry
  const p = positionLocal
  const side = vec2(p.x.mul(n.z).sub(p.z.mul(n.x)), p.y)
  const coord = mix(side, p.xz, smoothstep(0.4, 0.7, abs(n.y))).div(scale)
  const albedo = texture(set.diffuse, coord).rgb
  const arm = texture(set.arm, coord)
  const m = new MeshStandardNodeMaterial()
  const metal = kind === 'metal'
  const wettable = kind === 'road' || kind === 'stone' || kind === 'platform' || metal
  const water = wet.mul(smoothstep(0.74, 0.98, n.y))
  const rough = arm.g.mul(0.56).add(0.34)
  m.colorNode = (metal ? albedo.mul(0.53).add(0.78) : albedo).mul(wet.mul(-0.34).add(1))
  m.aoNode = arm.r
  m.metalnessNode = arm.b.mul(0.33)
  const film = arm.g.mul(0.14).add(kind === 'road' ? 0.29 : kind === 'stone' ? 0.22 : 0.055)
  const roughness = wettable ? mix(rough, film, water) : rough
  m.roughnessNode = roughness
  m.normalNode = normalMap(
    texture(set.normal, coord),
    vec2(
      water
        .mul(-0.72)
        .add(1)
        .mul(kind === 'ballast' ? 0.86 : 0.32),
    ),
  )
  if (wettable && !metal) m.mrtNode = mrt({ normal: vec4(normalView, mix(1, roughness, water)) })
  if (kind === 'platform') {
    // Diffuse spill from the fixtures above the platform, including a
    // broad specular strip for the MSAA preset without screen reflections.
    const pool = smoothstep(0.0, 0.43, uv().x).mul(smoothstep(0.77, 1, uv().x).oneMinus())
    m.emissiveNode = albedo
      .mul(night)
      .mul(pool.mul(0.35).add(0.22))
      .add(vec3(0.11, 0.15, 0.18).mul(water).mul(pool))
  }
  if (kind === 'ballast') {
    const cross = abs(uv().x.sub(0.5)).mul(4.26).abs()
    const gap = uv().y.mul(8).fract().sub(0.5).abs()
    const rail = smoothstep(0.04, 0.34, abs(cross.sub(0.57)))
    const tie = smoothstep(0.06, 0.47, gap)
    const wear = smoothstep(0.98, 1.43, cross)
    m.colorNode = m.colorNode
      .mul(rail.mul(0.38).add(0.62))
      .mul(tie.mul(0.43).add(0.57).max(wear))
      .mul(wear.mul(0.32).add(0.53))
  }
  return m
}

export async function materials() {
  const [stone, rocks, steel, roof, road] = await Promise.all(
    ['dirty_concrete', 'gravel_floor_02', 'rusty_metal_sheet', 'corrugated_iron_02', 'aerial_asphalt_01'].map(
      maps,
    ),
  )
  const lamps = new MeshBasicNodeMaterial()
  lamps.colorNode = vec3(1, 0.93, 0.81).mul(night.mul(1.03).add(1.11))
  return {
    structure: surface(stone, 4, 'stone'),
    platform: surface(stone, 3, 'platform'),
    gravel: surface(rocks, 3.1, 'ballast'),
    facade: facade(stone.diffuse),
    metal: surface(steel, 2, 'metal'),
    roof: surface(roof, 3.8, 'roof'),
    road: surface(road, 8, 'road'),
    lamps,
    membrane: membrane(),
    brick: brick(stone.diffuse),
    neon: neon(),
  }
}
export type Materials = Awaited<ReturnType<typeof materials>>
