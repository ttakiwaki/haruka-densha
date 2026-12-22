import {
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  Vector3,
} from 'three/webgpu'
import {
  attribute,
  dot,
  mix,
  normalWorldGeometry,
  positionLocal,
  positionGeometry,
  positionView,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl'
import { elapsed, horizon, night, rain } from '../../shaders/sky'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { building } from './towers'

export interface Site {
  id: string
  x: number
  y: number
  z: number
  height: number
  edge?: number[][]
}

function skylineMaterial() {
  const m = new MeshBasicNodeMaterial()
  m.fog = false
  const p = positionGeometry
  const n = normalWorldGeometry
  const paint = attribute('paint', 'vec3')
  const fx = attribute('effects', 'vec2')
  const light = fx.x
  // Stable window coordinates even when the cab origin changes.
  const grid = vec2(p.x.mul(n.z).sub(p.z.mul(n.x)).div(2.45), p.y.div(3.78))
  const hash = dot(grid.floor(), vec2(37.9, 71.3)).sin().mul(153.1).fract()
  const blur = grid.fwidth().max(0.02).min(0.47).mul(0.48)
  const local = grid.fract().sub(0.5).abs().sub(vec2(0.413, 0.347))
  const mask = smoothstep(blur.negate(), blur, local).oneMinus()
  const pane = mask.x.mul(mask.y).mul(fx.y).mul(n.y.abs().oneMinus())
  const shade = dot(n, vec3(-0.25, 0.35, 0.17)).add(0.65)
  const reflected = mix(vec3(0.09, 0.18, 0.28), horizon, 0.23)
  const day = mix(paint, reflected, pane.mul(0.85)).mul(shade)
  const windows = mix(vec3(0.32, 0.6, 1), vec3(1, 0.64, 0.26), hash)
    .mul(smoothstep(0.55, 0.96, hash))
    .mul(pane)
  const pulse = smoothstep(0.36, 0.78, elapsed.mul(4.1).sin()).mul(8).add(0.17)
  const lamps = paint.mul(light.max(0).add(light.min(0).negate().mul(pulse)))
  const lit = mix(day, day.mul(0.11).add(lamps).add(windows), night)
  const distance = positionView.length()
  const haze = distance.mul(rain.mul(0.000036).add(0.000095)).clamp(0, 0.65)
  m.colorNode = mix(lit, horizon, haze.max(smoothstep(5450, 6000, distance)))
  return m
}

function forest(edge: number[][]) {
  let seed = 812
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  const rows = 9
  const count = (edge.length - 1) * 3 * rows
  const material = new MeshLambertNodeMaterial()
  const local = positionLocal
  const leaves = dot(local.mul(4.1).sin(), local.zxy.mul(1.1).cos()).mul(0.13).add(0.83)
  const bark = smoothstep(-0.46, -0.38, positionGeometry.y)
  material.colorNode = mix(vec3(0.67, 0.26, 0.13), vec3(0.81, 1, 0.78).mul(leaves), bark)
  const crown = new IcosahedronGeometry(1, 0)
  const tree = mergeGeometries([
    crown.clone().scale(0.86, 0.61, 0.84).translate(0, 0.18, 0),
    new CylinderGeometry(0.045, 0.11, 1.3, 5, 1, true).toNonIndexed().translate(0, -0.66, 0),
    crown.clone().scale(0.65, 0.43, 0.59).translate(0.43, -0.07, 0.18),
    crown.clone().scale(0.59, 0.52, 0.5).translate(-0.3, 0.06, -0.47),
  ])
  const trees = new InstancedMesh(tree, material, count)
  const matrix = new Matrix4(),
    tint = new Color(),
    size = new Vector3()
  // Store the forest from the rail edge inward. Only the outer rows can
  // be seen from the cab at low angles. Keep the same stable instance IDs.
  const stride = (edge.length - 1) * 3
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1],
      b = edge[i]
    for (let j = 0; j < 3; j++)
      for (let row = 0; row < rows; row++) {
        const k = row * stride + (i - 1) * 3 + j
        const t = (j + random()) / 3
        const x = a[0] + t * (b[0] - a[0]) - (row + random()) * 11
        const z = a[2] + t * (b[2] - a[2])
        const r = 7 + random() * 6
        const h =
          (9 + random() * 5 + 2 * Math.sin(x / 50)) * (0.56 + 0.44 * Math.min(1, (edge.length - i) / 18))
        matrix
          .makeRotationY(random() * 6)
          .scale(size.set(r, h, r))
          .setPosition(x, a[1] + h * 0.83, z)
        trees.setMatrixAt(k, matrix)
        trees.setColorAt(k, tint.setHSL(0.25 + random() * 0.12, 0.43, 0.135 + random() * 0.11))
      }
  }
  trees.computeBoundingSphere()
  return trees
}

export class Landmarks {
  readonly root = new Group()
  private entries: { site: Site; mesh: Mesh }[] = []

  constructor(sites: Site[]) {
    const material = skylineMaterial()
    for (const site of sites) {
      const mesh = site.edge ? forest(site.edge) : new Mesh(building(site.id, site.height), material)
      mesh.name = site.id
      if (site.id === 'tocho') mesh.rotation.y = -0.73
      if (site.id.startsWith('link')) mesh.rotation.y = -0.33
      this.entries.push({ site, mesh })
      this.root.add(mesh)
    }
  }

  private lastEye = new Vector3(Infinity, 0, 0)
  private lastAnchor = new Vector3(Infinity, 0, 0)
  update(anchor: Vector3, eye: Vector3) {
    if (eye.equals(this.lastEye) && anchor.equals(this.lastAnchor)) return
    this.lastEye.copy(eye)
    this.lastAnchor.copy(anchor)
    for (let i = 0; i < this.entries.length; i++) {
      const { site, mesh } = this.entries[i]
      mesh.position.set(site.x - anchor.x, site.y - anchor.y, site.z - anchor.z)
      const dx = mesh.position.x - eye.x,
        dz = mesh.position.z - eye.z
      const d2 = dx * dx + dz * dz
      mesh.visible = d2 <= 6000 * 6000
      if (mesh instanceof InstancedMesh && site.edge) {
        const stride = (site.edge.length - 1) * 3
        // At a distance the canopy hides trunks and subsidiary crowns.
        // Draw just the main crowns from the beginning of the vertex buffer.
        mesh.geometry.setDrawRange(0, d2 > 1100 ** 2 ? 60 : Infinity)
        mesh.count = d2 > 1100 ** 2 ? 4 * stride : mesh.instanceMatrix.count
      }
    }
  }
}
