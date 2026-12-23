import {
  Matrix4,
  MeshBasicMaterial,
  SRGBColorSpace,
  CanvasTexture,
  Vector2,
  Vector3,
  ShapeUtils,
} from 'three/webgpu'
import { Batch, type Builder } from './batch'

const shades = [
  0xf2e9dd, 0xb6cadc, 0xfffaf7, 0xbabdc0, 0xd8bda8, 0xe3e5df,
  0xc9b49f, 0x9fb0bd, 0xe8dfd0, 0xa89f96, 0xd2cbc2, 0xbec9c4,
]

// Cut corners in plan, keeping the same vertices on the walls and roof.
export function bevel(points: Vector2[]) {
  const ring: Vector2[] = []
  if (!ShapeUtils.isClockWise(points)) points.reverse()
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const previous = points[(i + points.length - 1) % points.length]
    const next = points[(i + 1) % points.length]
    const a = previous.distanceTo(p),
      b = next.distanceTo(p)
    if (a < 0.01) continue
    if (b < 0.01) continue
    const cut = Math.min(0.29, a * 0.18, b * 0.18)
    ring.push(p.clone().lerp(previous, cut / a), p.clone().lerp(next, cut / b))
  }
  return ring
}

export function city(b: Builder, excluded: Set<string>, roofLimits: Record<string, number>) {
  const { chunk, origin } = b
  const matrix = new Matrix4(),
    scale = new Vector3()
  const signs = new Batch()
  let count = 0
  for (const building of chunk.buildings) {
    if (excluded.has(building.id)) continue
    const seed = Number(building.id.slice(1))
    const h = Math.min(
      roofLimits[building.id] ?? 190,
      parseFloat(building.tags.height) ||
        parseFloat(building.tags['building:levels']) * 3.5 ||
        14 + (seed % 10) * 3.5,
    )
    if (h < 2) continue
    for (const outer of building.outer) {
      let x0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        z1 = -Infinity
      for (const [x, z] of outer) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        z0 = Math.min(z0, z)
        z1 = Math.max(z1, z)
      }
      const x = (x0 + x1) / 2,
        z = (z0 + z1) / 2
      if (x1 - x0 < 4 || z1 - z0 < 4) continue
      let nearest = Infinity,
        rail = chunk.track[0]
      for (const p of chunk.track) {
        const dist = (x - p.x) ** 2 + (z - p.z) ** 2
        if (dist < nearest) {
          nearest = dist
          rail = p
        }
      }
      // First outer ring is already checked against the entire loop by the compiler.
      if (outer !== building.outer[0] && nearest < (Math.hypot(x1 - x0, z1 - z0) / 2 + 14) ** 2) continue
      const base = rail.y - origin.y - 9
      const top = base + h
      const points = outer
        .slice(0, -1)
        .map(([px, pz]) => new Vector2(x - origin.x + (px - x) * 0.985, z - origin.z + (pz - z) * 0.985))
      if (points.length < 3) continue
      const near = nearest < 175 ** 2
      if (!ShapeUtils.isClockWise(points)) points.reverse()
      const ring = near ? bevel(points) : points
      if (ring.length < 3) continue
      let best = 0,
        ax = 0,
        az = 0,
        angle = 0,
        width = 0
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          c = ring[(i + 1) % ring.length]
        const w = a.distanceTo(c)
        if (w < 0.001) continue
        const yaw = Math.atan2(a.y - c.y, c.x - a.x)
        const mx = (a.x + c.x) / 2,
          mz = (a.y + c.y) / 2
        matrix
          .makeRotationY(yaw)
          .scale(scale.set(w, h + 15, 1))
          .setPosition(mx, base + h / 2 - 7.5, mz)
        b.walls.add(matrix, shades[seed % shades.length], seed)
        const score =
          Math.min(20, w) *
          ((rail.x - origin.x - mx) * Math.sin(yaw) + (rail.z - origin.z - mz) * Math.cos(yaw))
        if (score > best) {
          best = score
          ax = mx
          az = mz
          angle = yaw
          width = w
        }
      }
      // Map a unit triangle to each cap triangle in the same instanced batch.
      let radius = 0,
        cx = 0,
        cz = 0
      for (const [i, j, k] of ShapeUtils.triangulateShape(ring, [])) {
        const a = ring[i],
          c = ring[k],
          d = ring[j]
        const ux = c.x - a.x,
          uz = c.y - a.y,
          vx = d.x - a.x,
          vz = d.y - a.y
        const area2 = uz * vx - ux * vz
        if (area2 < 0.0001) continue
        matrix.set(ux, vx, 0, (c.x + d.x) / 2, 0, 0, 1, top, uz, vz, 0, (c.y + d.y) / 2, 0, 0, 0, 1)
        b.caps.add(matrix, 0xc4c5bf)
        const l = c.distanceTo(d),
          m = a.distanceTo(d),
          n = a.distanceTo(c)
        if (area2 / (l + m + n) > radius) {
          radius = area2 / (l + m + n)
          cx = (l * a.x + m * c.x + n * d.x) / (l + m + n)
          cz = (l * a.y + m * c.y + n * d.y) / (l + m + n)
        }
      }
      if (!near) continue
      if (radius > 1.3) {
        matrix.makeScale(1.95, 1.55, 1.5).setPosition(cx, top + 0.775, cz)
        b.metal.add(matrix, 0xd0d4cc)
        for (let i = 0; i < 5; i++) {
          matrix.makeScale(1.72, 0.08, 1.54).setPosition(cx, top + 0.45 + i * 0.19, cz)
          b.metal.add(matrix, 0x41474b)
        }
        if (seed % 2) {
          matrix.makeScale(0.07, 4, 0.07).setPosition(cx + 0.91, top + 3.55, cz)
          b.metal.add(matrix, 0x51565a)
        }
        if (radius > 3.2 && h > 16) {
          // Rooftop elevator penthouse / stair overrun box for varied silhouettes.
          matrix.makeScale(2.8, 2.7, 2.5).setPosition(cx - 1.2, top + 1.35, cz + 0.9)
          b.structure.add(matrix, seed % 3 === 0 ? 0xb4b3ae : 0xd2cfc8)
        }
      }
      if (width < 5) continue
      const feature = (
        batch: Batch,
        y: number,
        depth: number,
        w: number,
        height: number,
        thickness: number,
        color: number,
      ) => {
        matrix
          .makeRotationY(angle)
          .scale(scale.set(w, height, thickness))
          .setPosition(ax + Math.sin(angle) * depth, y, az + Math.cos(angle) * depth)
        batch.add(matrix, color)
      }
      if (seed % 3 === 0) {
        const floor = (h + 15) / Math.round((h + 15) / 3.45)
        for (let level = top - floor; level > base + 2; level -= floor) {
          feature(b.structure, level, 0.48, width, 0.19, 1.02, 0xeae5dd)
          feature(b.metal, level + 0.53, 0.92, width, 0.9, 0.1, 0x74898d)
          feature(b.metal, level + 1, 0.92, width, 0.07, 0.15, 0x303b46)
        }
      } else if (nearest < 135 ** 2 && h > 15 && seed % 4 === 1) {
        feature(b.metal, top - 6, 0.25, 2.44, 10, 0.54, 0x454753)
        feature(signs, top - 6, 0.54, 2.29, 9.87, 1, 0xffffff)
        count++
      }
    }
  }
  return count ? signs : undefined
}

export function citySign(id: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const i = id % 4
  ctx.fillStyle = ['#ba3334', '#23619a', '#117d65', '#b33d25'][i]
  ctx.fillRect(0, 0, 256, 1024)
  ctx.textAlign = 'center'
  ctx.fillStyle = 'white'
  ctx.font = 'bold 197px "Hiragino Sans",sans-serif'
  const text = ['電気商会', '東京書店', '駅前薬局', '中央印刷'][i]
  for (let j = 0; j < 4; j++) ctx.fillText(text[j], 128, 229 + j * 242)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return new MeshBasicMaterial({ map })
}
