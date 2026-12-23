import { distance, lerp, round } from './geo.mjs'

// Round chunk-space coordinates to 0.2 m for compact JSON without visible stepping.
const q = (v) => Math.round(v * 5) / 5
const qpt = ([x, z]) => [q(x), q(z)]

// Standard point-in-polygon (ray cast) in [x, z] plane.
export function pointInRing(px, pz, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i],
      [xj, zj] = ring[j]
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) inside = !inside
  }
  return inside
}

// Minimum distance from point [px, pz] to polygon ring edges (or 0 if inside).
function distToPoly(px, pz, ring) {
  if (pointInRing(px, pz, ring)) return 0
  let best = Infinity
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1],
      [bx, bz] = ring[i]
    const dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
    const d = Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
    if (d < best) best = d
  }
  return best
}

function ringBBox(ring) {
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity
  for (const [x, z] of ring) {
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (z < z0) z0 = z
    if (z > z1) z1 = z
  }
  return [x0, z0, x1, z1]
}

function ringArea(ring) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  return Math.abs(a) * 0.5
}

// Sutherland-Hodgman clip of a closed ring against axis-aligned box [x0,z0,x1,z1].
function clipPolyToBox(ring, x0, z0, x1, z1) {
  let poly = ring.slice(0, -1)
  const edges = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= z0, (a, b) => [a[0] + ((b[0] - a[0]) * (z0 - a[1])) / (b[1] - a[1]), z0]],
    [(p) => p[1] <= z1, (a, b) => [a[0] + ((b[0] - a[0]) * (z1 - a[1])) / (b[1] - a[1]), z1]],
  ]
  for (const [inside, intersect] of edges) {
    if (!poly.length) return null
    const out = []
    let prev = poly.at(-1)
    let prevIn = inside(prev)
    for (const cur of poly) {
      const curIn = inside(cur)
      if (curIn) {
        if (!prevIn) out.push(intersect(prev, cur))
        out.push(cur)
      } else if (prevIn) {
        out.push(intersect(prev, cur))
      }
      prev = cur
      prevIn = curIn
    }
    poly = out
  }
  if (poly.length < 3) return null
  poly.push(poly[0])
  return poly
}

function dedupeRing(ring) {
  const out = [qpt(ring[0])]
  for (let i = 1; i < ring.length; i++) {
    const p = qpt(ring[i])
    if (p[0] !== out.at(-1)[0] || p[1] !== out.at(-1)[1]) out.push(p)
  }
  if (out.length < 4) return null
  if (out[0][0] !== out.at(-1)[0] || out[0][1] !== out.at(-1)[1]) out.push(out[0])
  return out
}

function roadWidth(road) {
  if (road.kind === 'motorway') return Math.max(12, road.lanes * 3.6 + 2)
  if (road.kind === 'motorway_link') return Math.max(7, road.lanes * 3.4 + 1.5)
  if (road.kind === 'trunk') return Math.max(11, road.lanes * 3.3 + 1.5)
  if (road.kind === 'primary') return Math.max(9, road.lanes * 3.1 + 1)
  return Math.max(6.5, road.lanes * 2.9 + 0.8)
}

export function attachEnv({ env, chunks, xy, xz, nearest, owner, count }) {
  const greenPolys = []
  const waterMaskPolys = []
  const yardMaskPolys = []
  const riverLines = []

  const CORRIDOR = 260
  const ensure = (id) => (chunks[id].env ??= {})

  // Split a polyline into per-chunk clipped fragments within CORRIDOR metres.
  function emitLine(points, key, extra, maxDist = CORRIDOR) {
    let frag = null
    let last = -1
    function push(a, b, id) {
      if (id < 0) {
        last = -1
        frag = null
        return
      }
      const sa = qpt(xz(a)),
        sb = qpt(xz(b))
      if (sa[0] === sb[0] && sa[1] === sb[1]) return
      if (last !== id) {
        const list = (ensure(id)[key] ??= [])
        frag = extra ? { ...extra, p: [sa] } : [sa]
        list.push(frag)
        last = id
      }
      ;(extra ? frag.p : frag).push(sb)
    }
    function split(a, b) {
      const d = distance(a, b)
      const m = lerp(a, b, 0.5)
      const hit = nearest(m)
      if (d > 18 || (d > 0.5 && Math.abs(hit.distance - maxDist) <= d / 2)) {
        split(a, m)
        split(m, b)
      } else {
        push(a, b, hit.distance <= maxDist ? owner(hit) : -1)
      }
    }
    for (let i = 1; i < points.length; i++) split(points[i - 1], points[i])
  }

  // Assign a polygon to chunk(s): small polygons go to nearest chunk;
  // large ones are split along a coarse grid so they never pop out early.
  function emitPoly(ringXZ, bbox, pushChunk) {
    const [x0, z0, x1, z1] = bbox
    const w = x1 - x0,
      h = z1 - z0
    if (Math.max(w, h) <= 320) {
      const hit = nearest([(x0 + x1) / 2, -(z0 + z1) / 2])
      if (hit.distance <= CORRIDOR + 120) {
        const r = dedupeRing(ringXZ)
        if (r && ringArea(r) >= 30) pushChunk(owner(hit), r)
      }
      return
    }
    // Split oversized parks/woods/yards into 260 m world tiles clipped with Sutherland-Hodgman.
    const tile = 260
    const tx0 = Math.floor(x0 / tile) * tile
    const tz0 = Math.floor(z0 / tile) * tile
    for (let tx = tx0; tx < x1; tx += tile) {
      for (let tz = tz0; tz < z1; tz += tile) {
        const hit = nearest([tx + tile / 2, -(tz + tile / 2)])
        if (hit.distance > CORRIDOR + 190) continue
        const clipped = clipPolyToBox(ringXZ, tx, tz, tx + tile, tz + tile)
        if (!clipped) continue
        const r = dedupeRing(clipped)
        if (r && ringArea(r) >= 30) pushChunk(owner(hit), r)
      }
    }
  }

  // 1) Greenery polygons (parks, woods, forests, gardens, cemeteries, grass)
  for (const g of env.green) {
    for (const llRing of g.outer) {
      const ringXZ = llRing.map((ll) => xz(xy(ll)))
      const area = ringArea(ringXZ)
      if (area < 35) continue
      const bbox = ringBBox(ringXZ)
      emitPoly(ringXZ, bbox, (id, r) => {
        ;(ensure(id).green ??= []).push({ k: g.kind, r })
      })
      // Keep significant green spaces in building exclusion mask (skip tiny median strips).
      if (g.kind !== 'grass' || area >= 400) {
        greenPolys.push({ bbox, ring: ringXZ, kind: g.kind })
      }
    }
  }

  // 2) Tree rows
  for (const row of env.treeRows) {
    emitLine(row.points.map(xy), 'treeRows', null, CORRIDOR)
  }

  // 3) Water polygons & river/canal centerlines
  for (const wp of env.waterPolys) {
    for (const llRing of wp.outer) {
      const ringXZ = llRing.map((ll) => xz(xy(ll)))
      if (ringArea(ringXZ) < 40) continue
      const bbox = ringBBox(ringXZ)
      emitPoly(ringXZ, bbox, (id, r) => {
        ;(ensure(id).water ??= []).push({ r })
      })
      waterMaskPolys.push({ bbox, ring: ringXZ })
    }
  }
  for (const wl of env.waterLines) {
    const lineEN = wl.points.map(xy)
    const lineXZ = lineEN.map(xz)
    emitLine(lineEN, 'rivers', { k: wl.kind, w: round(wl.width) }, CORRIDOR)
    riverLines.push({ w: wl.width, pts: lineXZ, bbox: ringBBox(lineXZ) })
  }

  // 4) Major roads & elevated viaducts (motorway, trunk, primary, secondary)
  const motorwayDecks = []
  for (const rd of env.roads) {
    if (rd.tunnel || rd.layer < 0) continue
    const elevated = rd.bridge || rd.layer > 0 || rd.kind === 'motorway' || rd.kind === 'motorway_link'
    // Include all elevated/motorway/trunk/primary roads; include secondary only when crossing close.
    const maxDist = elevated || rd.kind === 'trunk' ? CORRIDOR : rd.kind === 'primary' ? 210 : 140
    const w = round(roadWidth(rd))
    const lineEN = rd.points.map(xy)
    emitLine(lineEN, 'roads', { k: rd.kind, b: elevated, l: rd.layer, w }, maxDist)
    if (rd.kind === 'motorway' && !elevated) {
      const pts = lineEN.map(xz)
      motorwayDecks.push({ w, pts, bbox: ringBBox(pts) })
    }
  }

  // 5) Railway yard polygons
  for (const y of env.yards) {
    for (const llRing of y.outer) {
      const ringXZ = llRing.map((ll) => xz(xy(ll)))
      if (ringArea(ringXZ) < 120) continue
      const bbox = ringBBox(ringXZ)
      emitPoly(ringXZ, bbox, (id, r) => {
        ;(ensure(id).yards ??= []).push({ r })
      })
      yardMaskPolys.push({ bbox, ring: ringXZ })
    }
  }

  // 6) Level crossings (e.g., Daini Nakazato between Komagome and Tabata)
  for (const cr of env.crossings) {
    const en = xy(cr.ll)
    const hit = nearest(en)
    if (hit.distance <= 35) {
      const p = qpt(xz(en))
      ;(ensure(owner(hit)).crossings ??= []).push(p)
    }
  }

  // 7) Retaining walls / cliffs / embankments
  for (const w of env.walls) {
    emitLine(w.points.map(xy), 'walls', { k: w.kind }, 120)
  }

  // Spatial bucket index over exclusion polygons (200 m cells) so checking 40k buildings takes <100 ms.
  const CELL = 200
  const bucket = (list, pad = 0) => {
    const map = new Map()
    for (const item of list) {
      const [x0, z0, x1, z1] = item.bbox
      for (let ix = Math.floor((x0 - pad) / CELL); ix <= Math.floor((x1 + pad) / CELL); ix++) {
        for (let iz = Math.floor((z0 - pad) / CELL); iz <= Math.floor((z1 + pad) / CELL); iz++) {
          const k = ix * 100000 + iz
          let arr = map.get(k)
          if (!arr) map.set(k, (arr = []))
          arr.push(item)
        }
      }
    }
    return map
  }
  const gGrid = bucket(greenPolys, 0)
  const wGrid = bucket(waterMaskPolys, 0)
  const yGrid = bucket(yardMaskPolys, 0)
  const rGrid = bucket(riverLines, 45)
  const mGrid = bucket(motorwayDecks, 15)

  function isExcludedByEnv(cx, cz) {
    const k = Math.floor(cx / CELL) * 100000 + Math.floor(cz / CELL)
    const gs = gGrid.get(k)
    if (gs) for (const g of gs) if (pointInRing(cx, cz, g.ring)) return 'green'
    const ws = wGrid.get(k)
    if (ws) for (const w of ws) if (pointInRing(cx, cz, w.ring)) return 'water'
    const ys = yGrid.get(k)
    if (ys) for (const y of ys) if (pointInRing(cx, cz, y.ring)) return 'yard'
    const rs = rGrid.get(k)
    if (rs) {
      for (const r of rs) {
        if (distToLine(cx, cz, r.pts) < r.w * 0.45) return 'river'
      }
    }
    const ms = mGrid.get(k)
    if (ms) {
      for (const m of ms) {
        if (distToLine(cx, cz, m.pts) < m.w * 0.45) return 'road'
      }
    }
    return null
  }

  function distToLine(px, pz, pts) {
    let best = Infinity
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1],
        [bx, bz] = pts[i]
      const dx = bx - ax,
        dz = bz - az,
        l2 = dx * dx + dz * dz
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
      const d = Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
      if (d < best) best = d
    }
    return best
  }

  // Silence unused lint for helpers exported/used later.
  void distToPoly
  void count

  return { isExcludedByEnv }
}
