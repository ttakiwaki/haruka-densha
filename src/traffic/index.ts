import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Vector3 } from 'three/webgpu'
import type { Stream } from '../world/stream'
import { chunkAt, sample, span, wrap, type Stop } from '../world/route'
import { outer, opposing, keihin, bullet, height } from '../world/lanes'
import { schedule } from './schedule'
import { car, paint } from './car'

export class Traffic {
  readonly root = new Group()
  readonly lines
  private readonly travel: number
  private tangent = new Vector3()
  private front = new Vector3()
  private back = new Vector3()
  private up = new Vector3(0, 1, 0)
  private transform = new Matrix4()
  private scale = new Vector3(1, 1, 1)
  private time = 0

  constructor(
    private world: Stream,
    stops: Stop[],
    inner = false,
  ) {
    this.travel = inner ? -1 : 1
    const material = paint()
    const lanes = inner ? [outer, keihin, bullet] : [opposing, keihin, bullet]
    this.lines = lanes.map((lane) => {
      const run = schedule(stops, lane)
      const visual = lane === outer ? opposing : lane
      const meshes = [0, 1, -1].map((end) => {
        const mesh = new InstancedMesh(car(visual, end), material, end ? 4 : run.cars * 4)
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.frustumCulled = false // individual cars are culled by chainage before submission
        mesh.count = 0
        this.root.add(mesh)
        return mesh
      })
      return { run, meshes, nearest: Infinity }
    })
  }

  private point(s: number, lane: number, out: Vector3) {
    s = wrap(s)
    const id = chunkAt(s)
    const node = this.world.mounted.get(id)
    if (!node?.lanes.has(lane)) return false
    const k = (s / span - id) * 100
    sample(node.chunk, k + 0.05, this.tangent).sub(sample(node.chunk, k - 0.05, out))
    const x = node.lanes.x(lane, k) / Math.hypot(this.tangent.x, this.tangent.z)
    sample(node.chunk, k, out).sub(this.world.origin.anchor)
    out.x -= this.tangent.z * x
    out.z += this.tangent.x * x
    out.y += height[lane]
    return true
  }

  update(s: number, dt: number) {
    this.time += dt
    for (const line of this.lines) {
      const { run, meshes } = line
      const { lane, dir, size, cars } = run
      for (const mesh of meshes) mesh.count = 0
      line.nearest = Infinity
      for (let i = 0; i < run.fleet; i++) {
        const head = run.head(i, this.time)
        const delta = this.travel * (wrap(head - s + 17250) - 17250)
        if (delta < -550 || delta > 1400) continue
        for (let j = 0; j < cars; j++) {
          const d = delta - this.travel * dir * (j + 0.5) * size
          if (d < -65 || d > 975) continue
          const a = head - dir * j * size
          if (!this.point(a, lane, this.front) || !this.point(a - dir * size, lane, this.back)) continue
          const tail = j === cars - 1
          const mesh = meshes[j === 0 ? 1 : tail ? 2 : 0]
          // Adjacent cars use the same coupler coordinate on curves and grades.
          this.scale.z = this.front.distanceTo(this.back) / size
          this.transform.identity()
          if (tail) this.transform.lookAt(this.front, this.back, this.up)
          else this.transform.lookAt(this.back, this.front, this.up)
          this.transform.scale(this.scale).setPosition(this.front.lerp(this.back, 0.5))
          mesh.setMatrixAt(mesh.count++, this.transform)
          if (d > 0) line.nearest = Math.min(line.nearest, d)
        }
      }
      for (const mesh of meshes) {
        // Zero-count draws stay resident without submitting triangles. This
        // warms the fixed prototype pool even before the first encounter.
        if (mesh.count) mesh.instanceMatrix.needsUpdate = true
      }
    }
  }
}
