import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Lanes } from './lanes'
import { mount } from './batch'
import { citySign } from './city'
import { createEnvMaterials, type EnvMaterials } from './envMaterials'
import type { MeshBuffers } from './envGeometry'
import type { Prepared } from './scenery.worker'
import type { Materials } from './materials'
import {
  sampleUchimawariSpline,
  tangentUchimawariSpline,
  uchimawariCwAt,
  type UchimawariRouteData,
} from '../route/uchimawari'
import { chunkAt, Origin, sample, span, windowAt, wrap, type Platforms, type Stop } from './route'
import { board, marker } from './stations'

function build(
  data: Prepared,
  dir: number,
  travel: number,
  m: Materials,
  stops: Stop[],
  platforms: Platforms,
  inner?: UchimawariRouteData,
) {
  const { chunk, boxes } = data
  const root = new Group()
  const lanes = new Lanes(chunk, stops, platforms, dir)
  const position = sample(chunk, 0, new Vector3())
  for (const key of Object.keys(boxes) as (keyof typeof boxes)[]) {
    const mesh = mount(boxes[key], root, m[key])
    // The ground and ballast receive shadows. Their undersides are buried.
    if (mesh && (key === 'road' || key === 'gravel' || key === 'lamps')) mesh.castShadow = false
  }
  mount(data.domes, root, m.metal, false, true)
  const fabric = mount(data.membrane, root, m.membrane, true)
  if (fabric) fabric.geometry.setIndex([2, 3, 0])
  const neon = mount(data.neon, root, m.neon, true)
  if (neon) neon.castShadow = false
  mount(data.walls, root, m.facade, true)
  const caps = mount(data.caps, root, m.structure, true)
  if (caps) {
    caps.geometry.setIndex([2, 3, 0])
    caps.castShadow = caps.receiveShadow = true
  }
  if (data.city) mount(data.city, root, citySign(chunk.id), true)
  for (const { batch, station, inner: backFace } of data.signs) {
    if (station < 0) {
      const mesh = mount(batch, root, sharedMarkerMaterial(), true)
      if (mesh) {
        mesh.castShadow = false
        mesh.userData.sharedMaterial = true
      }
    } else {
      const stop = stops[station]
      const spec = platforms[stop.code]
      const stepDir = backFace ? -1 : travel
      const next = stops[(station + stepDir + stops.length) % stops.length]
      const innerStop = inner?.stations.find((s) => s.code === stop.code)
      const platform =
        (stepDir < 0 ? spec.inner : spec.outer) ?? innerStop?.platform ?? stop.platform ?? ''
      mount(batch, root, board(stop, next, spec.kana, platform), true)
    }
  }
  const detail = new Group()
  mount(data.ties, detail, m.metal)
  mount(data.plates, detail, m.metal)
  // Tie and clip shadows are narrower than a shadow texel. Rail shading is
  // already baked into the procedural ballast surface.
  for (const mesh of detail.children) mesh.castShadow = false
  root.add(detail)
  const envMats = sharedEnvMaterials()
  if (data.env.ground) {
    const g = buildVertexMesh(data.env.ground, envMats.ground, true)
    root.add(g)
  }
  if (data.env.water) {
    const w = buildVertexMesh(data.env.water, envMats.water, true)
    root.add(w)
  }
  let trees: InstancedMesh | undefined
  if (data.env.trees.colors.length) {
    trees = new InstancedMesh(sharedTreeGeometry(), envMats.trees, data.env.trees.colors.length / 3)
    trees.instanceMatrix = new InstancedBufferAttribute(data.env.trees.transforms, 16)
    trees.instanceColor = new InstancedBufferAttribute(data.env.trees.colors, 3)
    trees.computeBoundingSphere()
    trees.castShadow = false
    trees.receiveShadow = false
    trees.userData.sharedGeometry = true
    trees.userData.sharedMaterial = true
    root.add(trees)
  }
  return { root, position, detail, trees, chunk, lanes }
}

let cachedMarkerMaterial: MeshBasicMaterial | undefined
function sharedMarkerMaterial() {
  if (!cachedMarkerMaterial) cachedMarkerMaterial = marker()
  return cachedMarkerMaterial
}

let cachedEnvMats: EnvMaterials | undefined
function sharedEnvMaterials() {
  if (!cachedEnvMats) cachedEnvMats = createEnvMaterials()
  return cachedEnvMats
}

let cachedTreeGeo: BufferGeometry | undefined
function sharedTreeGeometry() {
  if (!cachedTreeGeo) {
    const crown = new IcosahedronGeometry(1, 0)
    cachedTreeGeo = mergeGeometries([
      crown.clone().scale(0.86, 0.62, 0.84).translate(0, 0.22, 0),
      new CylinderGeometry(0.055, 0.12, 1.25, 5, 1, true).toNonIndexed().translate(0, -0.62, 0),
      crown.clone().scale(0.62, 0.44, 0.58).translate(0.42, -0.04, 0.16),
      crown.clone().scale(0.56, 0.5, 0.5).translate(-0.32, 0.08, -0.44),
    ])!
  }
  return cachedTreeGeo
}

function buildVertexMesh(buf: MeshBuffers, material: EnvMaterials['ground'], receiveShadow: boolean) {
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(buf.pos, 3))
  geo.setAttribute('color', new BufferAttribute(buf.col, 3))
  geo.setIndex(new BufferAttribute(buf.idx, 1))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const mesh = new Mesh(geo, material)
  mesh.castShadow = false
  mesh.receiveShadow = receiveShadow
  mesh.userData.sharedMaterial = true
  return mesh
}

export function release(root: Group) {
  root.removeFromParent()
  root.traverse((object) => {
    if (object instanceof InstancedMesh) {
      object.dispose()
      if (!object.userData.sharedGeometry) object.geometry.dispose()
      if (object.material instanceof MeshBasicMaterial && !object.userData.sharedMaterial) {
        object.material.map?.dispose()
        object.material.dispose()
      }
    } else if (object instanceof Mesh && object.userData.sharedMaterial) {
      object.geometry.dispose()
    }
  })
}

export class Stream {
  readonly root = new Group()
  readonly mounted = new Map<number, ReturnType<typeof build>>()
  readonly origin = new Origin()
  private readonly travel: number
  private pending = new Map<number, Promise<void>>()
  private worker = new Worker(new URL('./scenery.worker.ts', import.meta.url), { type: 'module' })
  private jobs = new Map<number, { resolve: (data: Prepared) => void; reject: (error: Error) => void }>()
  private wanted: number[] = []
  private eye = new Vector3()
  private forward = new Vector3()
  private previous = new Vector3()
  private last = NaN
  rebases = 0

  constructor(
    private start: number,
    private dir: number,
    private m: Materials,
    private stops: Stop[],
    private platforms: Platforms,
    excluded: Set<string>,
    roofLimits: Record<string, number>,
    private range = 1000,
    private inner?: UchimawariRouteData,
  ) {
    this.travel = inner ? -1 : dir
    this.distance = this.cwAt(0)
    this.worker.onmessage = ({ data }) => {
      const job = this.jobs.get(data.id)!
      this.jobs.delete(data.id)
      if (data.error) job.reject(new Error(data.error))
      else job.resolve(data)
    }
    this.worker.onerror = (e) => {
      for (const job of this.jobs.values()) job.reject(new Error(e.message))
      this.jobs.clear()
    }
    this.worker.postMessage({ stops, platforms, dir, excluded, roofLimits })
  }

  private cwAt(distance: number) {
    return this.inner
      ? uchimawariCwAt(this.inner, this.start + distance)
      : wrap(this.start + this.dir * distance)
  }

  get cw() {
    return this.distance
  }

  // Called outside requestAnimationFrame. No scenery is needed close to
  // the camera until long after the leading chunk enters the window.
  async sync(distance: number) {
    const s = this.cwAt(distance)
    const wanted = windowAt(s, this.travel)
    if (wanted.length === this.mounted.size && wanted.every((id) => this.mounted.has(id))) {
      this.wanted = wanted
      return
    }
    this.wanted = wanted
    for (const [id, node] of this.mounted) {
      if (!wanted.includes(id)) {
        release(node.root)
        this.mounted.delete(id)
      }
    }
    await Promise.all(
      wanted.map((id) => {
        if (this.mounted.has(id)) return
        if (!this.pending.has(id)) {
          this.pending.set(
            id,
            this.load(id).finally(() => this.pending.delete(id)),
          )
        }
        return this.pending.get(id)
      }),
    )
  }

  private async load(id: number) {
    const data = await new Promise<Prepared>((resolve, reject) => {
      this.jobs.set(id, { resolve, reject })
      this.worker.postMessage(id)
    })
    if (!this.wanted.includes(id)) return
    const node = build(data, this.dir, this.travel, this.m, this.stops, this.platforms, this.inner)
    node.root.position.subVectors(node.position, this.origin.anchor)
    this.mounted.set(id, node)
    this.root.add(node.root)
    this.last = NaN
  }

  resync(distance: number, camera: PerspectiveCamera) {
    this.last = NaN
    void this.sync(distance)
    const s = this.cwAt(distance)
    if (this.mounted.has(chunkAt(s))) this.follow(distance, camera)
  }

  follow(distance: number, camera: PerspectiveCamera) {
    if (distance === this.last) return
    const s = this.cwAt(distance)
    const id = chunkAt(s)
    const current = this.mounted.get(id)
    if (!current) throw Error('Train left loaded track')
    if (this.inner) {
      const u = this.start + distance
      sampleUchimawariSpline(this.inner, u, this.eye)
      tangentUchimawariSpline(this.inner, u, this.forward)
    } else {
      const k = (s / span - id) * 100
      sample(current.chunk, k, this.eye)
      sample(current.chunk, k + 0.1, this.forward)
        .sub(sample(current.chunk, k - 0.1, this.previous))
        .multiplyScalar(this.dir)
    }
    if (this.origin.update(distance, this.eye)) {
      if (distance > 0) this.rebases++
      this.mounted.forEach(this.move)
    }
    this.distance = s
    this.mounted.forEach(this.lod)
    camera.position.subVectors(this.eye, this.origin.anchor)
    camera.position.y += 2.63
    this.forward.add(camera.position)
    camera.lookAt(this.forward)
    camera.rotateX(-0.105)
    this.last = distance
  }

  private distance = 0
  private move = (node: ReturnType<typeof build>) => {
    node.root.position.subVectors(node.position, this.origin.anchor)
  }
  private lod = (node: ReturnType<typeof build>, id: number) => {
    const delta = this.travel * (wrap((id + 0.5) * span - this.distance + 17250) - 17250)
    // Keep mounted chunks visible through the fog dissolution zone while staying
    // comfortably under the 150 draw-call budget on High preset.
    node.root.visible = delta < span / 2 + this.range && delta > -span / 2 - 140
    node.detail.visible = Math.abs(delta) < span / 2 + 180
    if (node.trees) node.trees.visible = delta < span / 2 + 1050 && delta > -span / 2 - 140
  }
}
