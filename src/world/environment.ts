import { Color, Matrix4, Vector3 } from 'three/webgpu'
import { Batch, type Builder } from './batch'
import { MeshAcc, pointInRingXZ, ringArea, ringBounds } from './envGeometry'
import { Lanes, opposing, pitch as step } from './lanes'
import { span, wrap, type Platforms, type Stop } from './route'

const GREEN_COLORS: Record<string, [number, number]> = {
  wood: [0x354d2d, -9.16],
  park: [0x476636, -9.14],
  garden: [0x4d703b, -9.12],
  cemetery: [0x515d47, -9.15],
  grass: [0x546c3c, -9.18],
}

// Famous Yamanote recessed cutting / bluff corridors (chunk IDs).
const CUT_CHUNKS = new Set([1, 2, 3, 4, 5, 6, 7, 31, 32, 33, 34, 35, 39, 40, 41, 42, 43, 44])
const HERO_SKIP = new Set(['JY01', 'JY17', 'JY26'])

export function buildEnvironment(
  b: Builder,
  lanes: Lanes,
  stops: Stop[],
  _platforms: Platforms,
  buffers: Transferable[],
) {
  const { chunk, origin } = b
  const env = chunk.env
  const ground = new MeshAcc()
  const water = new MeshAcc()
  const trees = new Batch()
  const mtx = new Matrix4()
  const scaleV = new Vector3()
  const tint = new Color()
  const ox = origin.x
  const oz = origin.z

  let seed = (chunk.id + 1) * 7919 + 421
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296

  const track = chunk.track
  function nearestKnot(wx: number, wz: number) {
    let best = track[0], bestD2 = Infinity, idx = 0
    for (let i = 0; i < track.length; i += 2) {
      const k = track[i]
      const d2 = (wx - k.x) ** 2 + (wz - k.z) ** 2
      if (d2 < bestD2) {
        bestD2 = d2
        best = k
        idx = i
      }
    }
    const prev = track[Math.max(0, idx - 1)]
    const next = track[Math.min(track.length - 1, idx + 1)]
    const tx = next.x - prev.x, tz = next.z - prev.z
    const th = Math.hypot(tx, tz) || 1
    const lat = ((wx - best.x) * -tz + (wz - best.z) * tx) / th
    return { knot: best, dist: Math.sqrt(bestD2), lat, tx: tx / th, tz: tz / th }
  }

  function railClear(wx: number, wz: number, margin = 0) {
    const { lat } = nearestKnot(wx, wz)
    const rightBound = (lanes.count === 4 ? 24.5 : lanes.count === 3 ? 19.5 : 14.5) + margin
    const leftBound = -13.0 - margin
    return lat < leftBound || lat > rightBound
  }

  const nearStation = (s: number, pad = 16) =>
    stops.some((st) => wrap(st.s - s + 17250) - 17250 > -pad && wrap(st.s - s + 17250) - 17250 < 230 + pad)

  let treeCount = 0
  const MAX_TREES = 280
  function addTree(lx: number, ly: number, lz: number, r: number, h: number, hue?: number) {
    if (treeCount >= MAX_TREES) return
    mtx.makeRotationY(rand() * 6.283).scale(scaleV.set(r, h, r)).setPosition(lx, ly + h * 0.72, lz)
    tint.setHSL(hue ?? 0.24 + rand() * 0.11, 0.36 + rand() * 0.14, 0.15 + rand() * 0.11)
    trees.add(mtx, tint.getHex())
    treeCount++
  }

  const up = new Vector3(0, 1, 0)
  const va = new Vector3(), vb = new Vector3()
  function placedBox(
    batch: Batch,
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number,
    w: number, h: number, hex: number,
  ) {
    va.set(x1, y1, z1)
    vb.set(x2, y2, z2)
    const len = va.distanceTo(vb)
    if (len < 0.05) return
    mtx.identity().lookAt(va, vb, up).scale(scaleV.set(w, h, len + 0.42)).setPosition(va.lerp(vb, 0.5))
    batch.add(mtx, hex)
  }

  // Trackside acoustic noise barriers (curved 2-knot segments), cabinets & cut embankments.
  const isCut =
    CUT_CHUNKS.has(chunk.id) || chunk.structures.some((s) => s.tags.cutting || s.tags.embankment)
  for (let i = 0; i < 100; i += 2) {
    const s = chunk.id * span + (i + 1) * step
    if (!nearStation(s, 22)) {
      b.beam(i, -2.93, 0.78, 0.78, 0.16, 0.88, 0x9ea2a0, -2.93, b.structure)
      b.beam(i + 1, -2.93, 0.78, 0.78, 0.16, 0.88, 0x9ea2a0, -2.93, b.structure)
      b.beam(i, -2.93, 1.24, 1.24, 0.22, 0.06, 0x5c666b)
      b.beam(i + 1, -2.93, 1.24, 1.24, 0.22, 0.06, 0x5c666b)
      if (i % 20 === 0) {
        b.at(i + 1)
        const inner = lanes.x(opposing, i + 1)
        // Signal/power relay cabinets mounted strictly outside track envelopes.
        b.box(b.metal, -3.55, 0.65, 1.5, 0.76, 1.45, 1.2, 0xc3c8c4)
        b.box(b.metal, -3.55, 1.4, 1.5, 0.84, 0.08, 1.3, 0x626b70)
        if (lanes.count === 2) {
          b.box(b.metal, inner + 3.55, 0.65, -1.5, 0.76, 1.45, 1.2, 0xbec3be)
        }
      }
    }
  }
  if (isCut) {
    for (let i = 0; i < 100; i += 10) {
      const s = chunk.id * span + (i + 5) * step
      const inStation = nearStation(s, 22)
      const inHero = stops.some(
        (st) => HERO_SKIP.has(st.code) && Math.abs(wrap(st.s - s + 17250) - 17250 - 105) < 165,
      )
      if (inHero) continue
      const kMid = track[Math.min(track.length - 1, i + 5)]
      // Open the retaining wall cleanly where the line spans a river or canal (e.g. Meguro River).
      const nearRiver = (env?.rivers ?? []).some((rv) =>
        rv.p.some(([rx, rz]) => Math.hypot(rx - kMid.x, rz - kMid.z) < rv.w + 26),
      )
      if (nearRiver) continue
      const inner = lanes.x(opposing, i + 5)
      b.at(i + 5)
      const rightWall = lanes.count === 4 ? 27.6 : lanes.count === 3 ? 22.4 : inner + 8.6
      const leftWall = -15.6
      const sides: [number, number][] = inStation ? [[rightWall, 1]] : [[leftWall, -1], [rightWall, 1]]
      const next = track[Math.min(track.length - 1, i + 7)]
      const prev = track[Math.max(0, i + 3)]
      const tx = next.x - prev.x, tz = next.z - prev.z, th = Math.hypot(tx, tz) || 1
      const ux = -tz / th, uz = tx / th
      const k0 = track[Math.min(track.length - 1, i)]
      const k1 = track[Math.min(track.length - 1, i + 10)]
      // Compute local perpendiculars at k0 and k1 so curved embankment strips stitch cleanly across seams.
      const p0 = track[Math.max(0, i - 1)], n0 = track[Math.min(track.length - 1, i + 1)]
      const t0x = n0.x - p0.x, t0z = n0.z - p0.z, h0 = Math.hypot(t0x, t0z) || 1
      const u0x = -t0z / h0, u0z = t0x / h0
      const p1 = track[Math.max(0, i + 9)], n1 = track[Math.min(track.length - 1, i + 11)]
      const t1x = n1.x - p1.x, t1z = n1.z - p1.z, h1 = Math.hypot(t1x, t1z) || 1
      const u1x = -t1z / h1, u1z = t1x / h1
      const isCutStart = i === 0 && !CUT_CHUNKS.has((chunk.id + 69) % 70)
      const isCutEnd = i === 90 && !CUT_CHUNKS.has((chunk.id + 1) % 70)
      for (const [wx, sgn] of sides) {
        // Sloped concrete retaining wall seated low with overlap so seams stay sealed.
        const wallH = isCutStart || isCutEnd ? 6.2 : 8.6
        const wallY = isCutStart || isCutEnd ? -6.2 : -5.0
        b.box(b.structure, wx, wallY, 0, 1.4, wallH, step * 10.45, 0x8a8981, sgn * 0.22)
        b.box(b.metal, wx - sgn * 0.85, -0.5, 0, 0.1, 0.82, step * 10.45, 0x525c60)
        // Green textured embankment slope stitched smoothly across curves and chunk boundaries.
        const eIn = wx + sgn * 0.6
        const eOut = wx + sgn * 12.5
        const yIn0 = k0.y - origin.y - 0.85
        const yOut0 = k0.y - origin.y + (isCutStart ? -0.45 : 0.55)
        const yIn1 = k1.y - origin.y - 0.85
        const yOut1 = k1.y - origin.y + (isCutEnd ? -0.45 : 0.55)
        const a0x = k0.x - ox, a0z = k0.z - oz, a1x = k1.x - ox, a1z = k1.z - oz
        const hex = 0x456333
        if (sgn > 0) {
          ground.tri(a0x + u0x * eIn, yIn0, a0z + u0z * eIn, a1x + u1x * eOut, yOut1, a1z + u1z * eOut, a1x + u1x * eIn, yIn1, a1z + u1z * eIn, hex)
          ground.tri(a0x + u0x * eIn, yIn0, a0z + u0z * eIn, a0x + u0x * eOut, yOut0, a0z + u0z * eOut, a1x + u1x * eOut, yOut1, a1z + u1z * eOut, hex)
        } else {
          ground.tri(a0x + u0x * eIn, yIn0, a0z + u0z * eIn, a1x + u1x * eIn, yIn1, a1z + u1z * eIn, a1x + u1x * eOut, yOut1, a1z + u1z * eOut, hex)
          ground.tri(a0x + u0x * eIn, yIn0, a0z + u0z * eIn, a1x + u1x * eOut, yOut1, a1z + u1z * eOut, a0x + u0x * eOut, yOut0, a0z + u0z * eOut, hex)
        }
        // Embankment shrubs/trees firmly planted into the green slope.
        const px = kMid.x + ux * (wx + sgn * 5.8)
        const pz = kMid.z + uz * (wx + sgn * 5.8)
        if (railClear(px, pz, 1)) {
          addTree(px - ox, kMid.y - origin.y - 0.25, pz - oz, 3.6 + rand() * 2.2, 4.2 + rand() * 3.8)
        }
      }
    }
  }

  if (env) {
    // 1. Greenery polygons (parks, woods, gardens, cemeteries, grass) + urban trees.
    // Sample ground height per vertex so tiled large parks never show vertical seam steps on grades.
    for (const g of env.green ?? []) {
      const [hex, yOff] = GREEN_COLORS[g.k] ?? GREEN_COLORS.park
      const [x0, z0, x1, z1] = ringBounds(g.r)
      ground.poly(g.r, ox, oz, (wx, wz) => nearestKnot(wx, wz).knot.y + yOff - origin.y, hex)
      const area = ringArea(g.r)
      const spacing =
        g.k === 'wood' ? 95 : g.k === 'garden' ? 175 : g.k === 'park' ? 230 : g.k === 'cemetery' ? 380 : 480
      const target = Math.min(g.k === 'wood' ? 85 : 32, Math.floor(area / spacing))
      let placed = 0, tries = 0
      while (placed < target && tries++ < target * 4 + 12 && treeCount < MAX_TREES) {
        const px = x0 + rand() * (x1 - x0)
        const pz = z0 + rand() * (z1 - z0)
        if (!pointInRingXZ(px, pz, g.r) || !railClear(px, pz, 0.5)) continue
        const r = g.k === 'wood' ? 4.8 + rand() * 4.2 : g.k === 'grass' ? 2.8 + rand() * 2.4 : 3.8 + rand() * 3.0
        const h = g.k === 'wood' ? 8.5 + rand() * 8.0 : g.k === 'cemetery' ? 7.5 + rand() * 5.0 : 5.5 + rand() * 6.0
        const hue = g.k === 'wood' ? 0.25 + rand() * 0.09 : g.k === 'garden' ? 0.23 + rand() * 0.13 : undefined
        const ty = nearestKnot(px, pz).knot.y + yOff - origin.y
        addTree(px - ox, ty, pz - oz, r, h, hue)
        placed++
      }
    }

    // 2. Tree rows (avenue street trees).
    for (const row of env.treeRows ?? []) {
      for (let i = 1; i < row.length && treeCount < MAX_TREES; i++) {
        const [ax, az] = row[i - 1], [bx, bz] = row[i]
        const steps = Math.max(1, Math.floor(Math.hypot(bx - ax, bz - az) / 14))
        for (let j = 0; j < steps && treeCount < MAX_TREES; j++) {
          const t = (j + 0.3) / steps
          const px = ax + (bx - ax) * t, pz = az + (bz - az) * t
          if (!railClear(px, pz, 0.5)) continue
          addTree(px - ox, nearestKnot(px, pz).knot.y - 9.15 - origin.y, pz - oz, 3.0 + rand() * 1.4, 5.2 + rand() * 2.8)
        }
      }
    }

    // 3. Waterways (polygons + river/canal ribbons) with canal walls & rail bridges.
    for (const wp of env.water ?? []) {
      water.poly(wp.r, ox, oz, (wx, wz) => nearestKnot(wx, wz).knot.y - 9.08 - origin.y, 0x1d404b)
    }
    for (const rv of env.rivers ?? []) {
      const hw = rv.w * 0.5
      for (let i = 1; i < rv.p.length; i++) {
        const [ax, az] = rv.p[i - 1], [bx, bz] = rv.p[i]
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz)
        if (len < 0.2) continue
        const nx = (-dz / len) * hw, nz = (dx / len) * hw
        const near = nearestKnot((ax + bx) / 2, (az + bz) / 2)
        const gy = near.knot.y - 9.08 - origin.y
        water.quad(ax + nx - ox, az + nz - oz, bx + nx - ox, bz + nz - oz, bx - nx - ox, bz - nz - oz, ax - nx - ox, az - nz - oz, gy, 0x1b3a44)
        for (const sgn of [-1, 1]) {
          placedBox(b.structure, ax + nx * sgn - ox, gy + 0.55, az + nz * sgn - oz, bx + nx * sgn - ox, gy + 0.55, bz + nz * sgn - oz, 0.9, 1.5, 0x626562)
        }
        if (near.dist < hw + 18) {
          const deckY = near.knot.y - origin.y - 1.85
          const px = -near.tz, pz = near.tx
          for (const off of [-3.4, lanes.x(opposing, 50) + 3.4]) {
            placedBox(b.metal, near.knot.x + px * off - ox - near.tx * (hw + 6), deckY, near.knot.z + pz * off - oz - near.tz * (hw + 6), near.knot.x + px * off - ox + near.tx * (hw + 6), deckY, near.knot.z + pz * off - oz + near.tz * (hw + 6), 0.7, 2.3, 0x455359)
          }
        }
      }
    }

    // 4. Elevated road overpasses & Shuto Expressway viaducts (cleanly above catenary!).
    for (const rd of env.roads ?? []) {
      const isMoto = rd.k === 'motorway' || rd.k === 'motorway_link'
      if (!rd.b && !isMoto) continue
      const deckClear = lanes.count === 4 ? 10.6 : 9.6
      const thick = isMoto ? 1.25 : 0.85
      const parapetH = isMoto ? 1.55 : 1.05
      for (let i = 1; i < rd.p.length; i++) {
        const [ax, az] = rd.p[i - 1], [bx, bz] = rd.p[i]
        const len = Math.hypot(bx - ax, bz - az)
        if (len < 0.8) continue
        const midX = (ax + bx) / 2, midZ = (az + bz) / 2
        const near = nearestKnot(midX, midZ)
        const knotS = near.knot.s ?? chunk.id * span
        const inHero = stops.some(
          (st) => (st.code === 'JY03' || st.code === 'JY17' || st.code === 'JY26' || st.code === 'JY01') &&
            Math.abs(wrap(st.s - knotS + 17250) - 17250 - 105) < 155,
        )
        if (inHero && near.dist < 42) continue
        const deckY = near.knot.y - origin.y + deckClear + Math.max(0, rd.l - 1) * 1.5 + thick * 0.5
        const lx1 = ax - ox, lz1 = az - oz, lx2 = bx - ox, lz2 = bz - oz
        placedBox(b.road, lx1, deckY, lz1, lx2, deckY, lz2, rd.w, thick, 0x3b3e42)
        placedBox(b.metal, lx1, deckY - thick * 0.5 - 0.35, lz1, lx2, deckY - thick * 0.5 - 0.35, lz2, rd.w * 0.86, 0.7, 0x484d52)
        const nx = (-(bz - az) / len) * (rd.w * 0.5 - 0.3)
        const nz = ((bx - ax) / len) * (rd.w * 0.5 - 0.3)
        for (const sgn of [-1, 1]) {
          placedBox(b.structure, lx1 + nx * sgn, deckY + thick * 0.5 + parapetH * 0.5, lz1 + nz * sgn, lx2 + nx * sgn, deckY + thick * 0.5 + parapetH * 0.5, lz2 + nz * sgn, 0.55, parapetH, 0x8f9290)
        }
        if (len > 8) {
          const sx = (lx1 + lx2) / 2 + nx, sz = (lz1 + lz2) / 2 + nz
          const poleY = deckY + thick * 0.5 + 3.0
          mtx.makeScale(0.18, 6.0, 0.18).setPosition(sx, poleY, sz)
          b.metal.add(mtx, 0x4e5558)
          mtx.makeScale(1.15, 0.28, 0.52).setPosition(sx + nx * 0.06, deckY + thick * 0.5 + 6.0, sz + nz * 0.06)
          b.lamps.add(mtx, 0xffd07e)
          // Subtle under-deck clearance reflector strip visible from passing trains at night.
          if (isMoto) {
            placedBox(b.lamps, lx1 + nx, deckY - thick * 0.5 - 0.15, lz1 + nz, lx2 + nx, deckY - thick * 0.5 - 0.15, lz2 + nz, 0.18, 0.14, 0xffbe66)
          }
        }
        if (i % 2 === 0 && railClear(midX, midZ, rd.w * 0.25 + 2.5)) {
          const pierH = deckY - thick * 0.5 - (near.knot.y - origin.y - 9.25)
          if (pierH > 1) {
            mtx.makeScale(Math.min(2.6, rd.w * 0.26), pierH, 2.2).setPosition((lx1 + lx2) / 2, deckY - thick * 0.5 - pierH * 0.5, (lz1 + lz2) / 2)
            b.structure.add(mtx, 0x9b9b96)
          }
        }
      }
    }

    // 5. Rail yards (ballast pads + parallel dummy yard tracks).
    for (const yd of env.yards ?? []) {
      const [x0, z0, x1, z1] = ringBounds(yd.r)
      const near = nearestKnot((x0 + x1) / 2, (z0 + z1) / 2)
      ground.poly(yd.r, ox, oz, (wx, wz) => nearestKnot(wx, wz).knot.y - 9.11 - origin.y, 0x6f6b64)
      if (ringArea(yd.r) >= 800) {
        const px = -near.tz, pz = near.tx
        for (let off = -110; off <= 110; off += 4.2) {
          const cx = (x0 + x1) / 2 + px * off, cz = (z0 + z1) / 2 + pz * off
          if (!pointInRingXZ(cx, cz, yd.r) || !railClear(cx, cz, 2)) continue
          const ax = cx - near.tx * 34, az = cz - near.tz * 34
          const bx = cx + near.tx * 34, bz = cz + near.tz * 34
          if (!pointInRingXZ(ax, az, yd.r) || !pointInRingXZ(bx, bz, yd.r)) continue
          const gy = nearestKnot(cx, cz).knot.y - 9.11 - origin.y
          placedBox(b.gravel, ax - ox, gy + 0.09, az - oz, bx - ox, gy + 0.09, bz - oz, 3.1, 0.18, 0x868178)
          for (const g of [-0.55, 0.55]) {
            placedBox(b.metal, ax + px * g - ox, gy + 0.24, az + pz * g - oz, bx + px * g - ox, gy + 0.24, bz + pz * g - oz, 0.1, 0.16, 0xcac9c2)
          }
        }
      }
    }

    // 6. Railroad level crossings (e.g., Daini Nakazato between Komagome & Tabata).
    for (const [cx, cz] of env.crossings ?? []) {
      const near = nearestKnot(cx, cz)
      const py = near.knot.y - origin.y
      const sideX = near.lat >= 0 ? Math.max(near.lat, lanes.x(opposing, 50) + 4.4) : Math.min(near.lat, -4.4)
      const px = near.knot.x + -near.tz * sideX - ox
      const pz = near.knot.z + near.tx * sideX - oz
      mtx.makeScale(0.24, 3.6, 0.24).setPosition(px, py + 1.8, pz)
      b.metal.add(mtx, 0xf2c22e)
      mtx.makeScale(0.28, 0.45, 0.28).setPosition(px, py + 2.6, pz)
      b.metal.add(mtx, 0x202428)
      mtx.makeScale(0.22, 0.22, 0.22).setPosition(px - 0.28, py + 2.5, pz)
      b.lamps.add(mtx, 0xff2c24)
      mtx.makeScale(0.22, 0.22, 0.22).setPosition(px + 0.28, py + 2.5, pz)
      b.lamps.add(mtx, 0xff2c24)
      mtx.makeRotationZ(0.78).scale(scaleV.set(1.1, 0.16, 0.08)).setPosition(px, py + 3.4, pz)
      b.metal.add(mtx, 0xf5f5ee)
      mtx.makeRotationZ(-0.78).scale(scaleV.set(1.1, 0.16, 0.08)).setPosition(px, py + 3.4, pz)
      b.metal.add(mtx, 0xf5f5ee)
    }

    // 7. OSM retaining walls & embankments outside track clearance.
    for (const w of env.walls ?? []) {
      const h = w.k === 'cliff' ? 6.5 : 4.2
      const col = w.k === 'embankment' ? 0x556c3a : 0x87857f
      for (let i = 1; i < w.p.length; i++) {
        const [ax, az] = w.p[i - 1], [bx, bz] = w.p[i]
        if (!railClear((ax + bx) / 2, (az + bz) / 2, 1.5)) continue
        const gy = nearestKnot((ax + bx) / 2, (az + bz) / 2).knot.y - 9.25 - origin.y
        placedBox(b.structure, ax - ox, gy + h * 0.5, az - oz, bx - ox, gy + h * 0.5, bz - oz, 1.1, h, col)
      }
    }
  }

  return {
    ground: ground.pack(buffers),
    water: water.pack(buffers),
    trees: trees.pack(buffers),
  }
}
