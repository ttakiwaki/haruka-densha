import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  InstancedBufferAttribute,
  Matrix4,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three/webgpu'
import type { Chunk } from './route'
import { sample, span } from './route'

// Geometry is local to the owning chunk. Batch buffers are sized only once.
export class Batch {
  private transforms: number[] = []
  private colors: number[] = []
  private tint = new Color()
  add(matrix: Matrix4, tint: number) {
    matrix.toArray(this.transforms, this.transforms.length)
    this.tint.setHex(tint).toArray(this.colors, this.colors.length)
  }
  protected layout?: number[]
  pack(buffers: Transferable[]) {
    const transforms = Float32Array.from(this.transforms)
    const colors = Float32Array.from(this.colors)
    const layout = this.layout && Float32Array.from(this.layout)
    buffers.push(transforms.buffer, colors.buffer)
    if (layout) buffers.push(layout.buffer)
    return { transforms, colors, layout }
  }
  mount(root: Group, material: Material) {
    return mount(this.pack([]), root, material)
  }
}

export function mount(
  data: ReturnType<Batch['pack']>,
  root: Group,
  material: Material,
  plane = false,
  dome = false,
) {
  if (!data.colors.length) return
  const mesh = new InstancedMesh(
    dome
      ? new SphereGeometry(0.5, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2)
      : plane
        ? new PlaneGeometry()
        : new BoxGeometry(),
    material,
    data.colors.length / 3,
  )
  mesh.instanceMatrix = new InstancedBufferAttribute(data.transforms, 16)
  mesh.instanceColor = new InstancedBufferAttribute(data.colors, 3)
  if (data.layout) mesh.geometry.setAttribute('bays', new InstancedBufferAttribute(data.layout, 3))
  mesh.computeBoundingSphere()
  mesh.castShadow = mesh.receiveShadow = !plane || !!data.layout
  root.add(mesh)
  return mesh
}

export class Walls extends Batch {
  protected layout: number[] = []
  add(matrix: Matrix4, tint: number, seed = 0) {
    super.add(matrix, tint)
    const e = matrix.elements
    const width = Math.hypot(e[0], e[2])
    this.layout.push(
      width < 1.4 ? 0 : Math.max(1, Math.round(width / (1.5 + (seed % 5) * 0.21))),
      Math.max(1, Math.round(e[5] / 3.45)),
      seed % 997,
    )
  }
}

class Panels extends Batch {
  protected layout: number[] = []
  slot = 0
  add(matrix: Matrix4, tint: number) {
    super.add(matrix, tint)
    this.layout.push(this.slot, 0, 0)
  }
}

export class Builder {
  readonly brick = new Batch()
  readonly neon = new Panels()
  readonly membrane = new Batch()
  readonly domes = new Batch()

  readonly signs: { batch: Batch; station: number; inner?: boolean }[] = []
  readonly structure = new Batch()
  readonly platform = new Batch()
  readonly lamps = new Batch()
  readonly road = new Batch()
  readonly roof = new Batch()
  readonly gravel = new Batch()
  readonly metal = new Batch()
  readonly facade = new Walls()
  readonly walls = new Walls()
  readonly caps = new Batch()
  readonly origin: Vector3
  private center = new Vector3()
  private tangent = new Vector3()
  private frame = new Matrix4()
  private part = new Matrix4()
  private tilt = new Matrix4()

  constructor(
    readonly chunk: Chunk,
    readonly dir: number,
  ) {
    this.origin = sample(chunk, 0, new Vector3())
  }

  // Local x is right, -z is forward in the selected service direction.
  at(k: number) {
    sample(this.chunk, k + 0.05, this.tangent)
      .sub(sample(this.chunk, k - 0.05, this.center))
      .multiplyScalar(this.dir)
    const { x, y, z } = this.tangent
    sample(this.chunk, k, this.center).sub(this.origin)
    this.frame
      .makeRotationY(Math.atan2(-x, -z))
      .multiply(this.tilt.makeRotationX(Math.atan2(y, Math.hypot(x, z))))
      .setPosition(this.center)
  }

  private a = new Vector3()
  private b = new Vector3()
  private up = new Vector3(0, 1, 0)
  // Share endpoints on curves and slopes, including across chunk seams.
  beam(
    i: number,
    x: number,
    y0: number,
    y1: number,
    w: number,
    h: number,
    tint: number,
    endX = x,
    batch = this.metal,
  ) {
    this.at(i)
    this.a.set(x, y0, 0).applyMatrix4(this.frame)
    this.at(i + 1)
    this.b.set(endX, y1, 0).applyMatrix4(this.frame)
    const d = this.a.distanceTo(this.b)
    this.part
      .identity()
      .lookAt(this.a, this.b, this.up)
      .scale(this.tangent.set(w, h, d + 0.009))
      .setPosition(this.a.lerp(this.b, 0.5))
    batch.add(this.part, tint)
  }

  stationOffset(stop: number, distance: number) {
    let k = (stop + distance * this.dir) / span - this.chunk.id
    k -= 70 * Math.round(k / 70)
    if (k < 0 || k >= 1) return false
    this.at(k * 100)
    return true
  }

  // Hero station bays use a single local frame for shared folds and ribs.
  rib(a: Vector3, b: Vector3, w: number, color: number, batch = this.metal) {
    this.part
      .identity()
      .lookAt(a, b, this.up)
      .scale(this.tangent.set(w, w, a.distanceTo(b) + 0.02))
      .setPosition(this.a.lerpVectors(a, b, 0.5))
      .premultiply(this.frame)
    batch.add(this.part, color)
  }

  fold(a: Vector3, b: Vector3, c: Vector3, color: number) {
    this.a.subVectors(b, a)
    this.b.subVectors(c, a)
    this.part
      .makeBasis(this.a, this.b, this.tangent.crossVectors(this.a, this.b).normalize())
      .setPosition(this.tangent.lerpVectors(b, c, 0.5))
      .premultiply(this.frame)
    this.membrane.add(this.part, color)
  }

  side = 1

  box(
    batch: Batch,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    roll = 0,
    yaw = 0,
  ) {
    this.part.makeRotationY(yaw * this.side)
    if (roll) this.part.multiply(this.tilt.makeRotationZ(roll * this.side))
    this.part
      .scale(this.tangent.set(w, h, d))
      .setPosition(x * this.side, y, z)
      .premultiply(this.frame)
    batch.add(this.part, tint)
  }
}
