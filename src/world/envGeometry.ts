import { Color, ShapeUtils, Vector2 } from 'three/webgpu'

export interface MeshBuffers {
  pos: Float32Array
  col: Float32Array
  idx: Uint32Array
}

export class MeshAcc {
  private p: number[] = []
  private c: number[] = []
  private i: number[] = []
  private tmp = new Color()
  tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    hex: number,
  ) {
    const base = this.p.length / 3
    this.tmp.setHex(hex)
    this.p.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    this.c.push(
      this.tmp.r, this.tmp.g, this.tmp.b,
      this.tmp.r, this.tmp.g, this.tmp.b,
      this.tmp.r, this.tmp.g, this.tmp.b,
    )
    this.i.push(base, base + 1, base + 2)
  }
  quad(
    ax: number, az: number, bx: number, bz: number,
    cx: number, cz: number, dx: number, dz: number,
    y: number, hex: number,
  ) {
    this.tri(ax, y, az, bx, y, bz, cx, y, cz, hex)
    this.tri(ax, y, az, cx, y, cz, dx, y, dz, hex)
  }
  poly(
    ring: [number, number][],
    ox: number,
    oz: number,
    y: number | ((wx: number, wz: number) => number),
    hex: number,
  ) {
    if (ring.length < 4) return
    const pts = ring.slice(0, -1).map(([x, z]) => new Vector2(x - ox, z - oz))
    if (pts.length < 3) return
    // Ensure upward-facing winding (+Y normal) in Three.js XZ plane.
    if (ShapeUtils.isClockWise(pts)) pts.reverse()
    const tris = ShapeUtils.triangulateShape(pts, [])
    const yFn = typeof y === 'function' ? y : () => y
    for (const [a, b, c] of tris) {
      const pa = pts[a], pb = pts[b], pc = pts[c]
      this.tri(
        pa.x, yFn(pa.x + ox, pa.y + oz), pa.y,
        pc.x, yFn(pc.x + ox, pc.y + oz), pc.y,
        pb.x, yFn(pb.x + ox, pb.y + oz), pb.y,
        hex,
      )
    }
  }
  pack(buffers: Transferable[]): MeshBuffers | undefined {
    if (!this.i.length) return undefined
    const pos = Float32Array.from(this.p)
    const col = Float32Array.from(this.c)
    const idx = Uint32Array.from(this.i)
    buffers.push(pos.buffer, col.buffer, idx.buffer)
    return { pos, col, idx }
  }
}

export function pointInRingXZ(px: number, pz: number, ring: [number, number][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) inside = !inside
  }
  return inside
}

export function ringBounds(ring: [number, number][]) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
  for (const [x, z] of ring) {
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (z < z0) z0 = z
    if (z > z1) z1 = z
  }
  return [x0, z0, x1, z1]
}

export function ringArea(ring: [number, number][]) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  return Math.abs(a) * 0.5
}
