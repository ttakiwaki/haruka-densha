import { createReadStream, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
import { gzipSync, gunzipSync } from 'node:zlib'
import parse from 'osm-pbf-parser'
import { corridor, distance, lerp, project } from './geo.mjs'

const pbf = '.cache/Tokyo.osm.pbf'
const snapshot = 'data/yamanote-osm.json.gz'
const out = 'data/yamanote-env.json.gz'
const BUFFER = 340

// Pack 1e-7 deg lon/lat into a single safe integer for fast city-wide lookups.
const base = 10000000
const unpack = (n) => [
  Math.round(((1390000000 + Math.floor(n / base)) / 1e7) * 1e6) / 1e6,
  Math.round(((350000000 + (n % base)) / 1e7) * 1e6) / 1e6,
]

function scan(visit) {
  return pipeline(
    createReadStream(pbf),
    parse(),
    new Writable({
      objectMode: true,
      write(batch, _, done) {
        try {
          for (const el of batch) visit(el)
          done()
        } catch (err) {
          done(err)
        }
      },
    }),
  )
}

function stitchRings(parts) {
  const result = []
  const pool = parts.filter((p) => p && p.length >= 2).map((p) => p.slice())
  while (pool.length) {
    const ring = pool.pop()
    let guard = 0
    while (ring[0] !== ring.at(-1) && guard++ < 5000) {
      const tail = ring.at(-1)
      const i = pool.findIndex((p) => p[0] === tail || p.at(-1) === tail)
      if (i < 0) break
      const next = pool.splice(i, 1)[0]
      if (next[0] !== tail) next.reverse()
      ring.push(...next.slice(1))
    }
    if (ring.length >= 4 && ring[0] === ring.at(-1)) result.push(ring)
  }
  return result
}

function greenKind(t) {
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood'
  if (t.landuse === 'cemetery') return 'cemetery'
  if (t.leisure === 'garden') return 'garden'
  if (t.leisure === 'park') return 'park'
  if (t.landuse === 'grass' || t.landuse === 'meadow' || t.natural === 'scrub') return 'grass'
  return null
}

function roadKind(t) {
  const h = t.highway
  if (h === 'motorway' || h === 'motorway_link') return h === 'motorway' ? 'motorway' : 'motorway_link'
  if (h === 'trunk' || h === 'primary' || h === 'secondary') return h
  return null
}

function simplifyLine(pts, tolM = 1.5) {
  if (pts.length <= 2) return pts
  const keep = [pts[0]]
  let prev = project(pts[0])
  for (let i = 1; i < pts.length - 1; i++) {
    const cur = project(pts[i])
    if (distance(prev, cur) >= tolM) {
      keep.push(pts[i])
      prev = cur
    }
  }
  keep.push(pts.at(-1))
  return keep
}

function simplifyRing(pts, tolM = 2.5) {
  if (pts.length <= 5) return pts
  const closed = simplifyLine(pts, tolM)
  if (closed.length < 4) return pts
  if (closed[0][0] !== closed.at(-1)[0] || closed[0][1] !== closed.at(-1)[1]) closed.push(closed[0])
  return closed
}

export async function extractEnv() {
  const osm = JSON.parse(gunzipSync(readFileSync(snapshot)))
  const tracks = new Map(osm.tracks.map((w) => [w.id, w]))
  const path = osm.lines[0].ways.flatMap((id) => tracks.get(id).points.slice(0, -1))
  path.push(path[0])
  const nearest = corridor(path.map(project), BUFFER)

  const nodes = new Map()
  const memberWays = new Map()
  const multiPolys = []
  const crossings = []

  // Pass 1: cache Tokyo bbox nodes + relation shells + level crossings.
  await scan((el) => {
    const t = el.tags
    if (el.type === 'node') {
      if (el.lat < 35.57 || el.lat > 35.81 || el.lon < 139.62 || el.lon > 139.86) return
      const packed = Math.round((el.lon - 139) * 1e7) * base + Math.round((el.lat - 35) * 1e7)
      nodes.set(el.id, packed)
      if (t?.railway === 'level_crossing') {
        const ll = [el.lon, el.lat]
        if (nearest(project(ll)).distance <= BUFFER) crossings.push({ id: el.id, ll: unpack(packed) })
      }
    } else if (el.type === 'relation' && t?.type === 'multipolygon') {
      const g = greenKind(t)
      const isWater = t.natural === 'water' || t.waterway === 'riverbank'
      const isYard = t.landuse === 'railway'
      if (!g && !isWater && !isYard) return
      const ways = el.members.filter((m) => m.type === 'way')
      if (!ways.length) return
      multiPolys.push({
        id: 'r' + el.id,
        category: g ? 'green' : isWater ? 'water' : 'yard',
        kind: g ?? (isWater ? 'water' : 'railway'),
        name: t.name ?? '',
        ways,
      })
      for (const w of ways) memberWays.set(w.id, null)
    }
  })

  function nearbyRefs(refs) {
    let prev
    for (const id of refs) {
      const packed = nodes.get(id)
      if (packed === undefined) return false
      const p = project(unpack(packed))
      if (nearest(p).distance <= BUFFER) return true
      if (prev) {
        const steps = Math.ceil(distance(prev, p) / 40)
        for (let j = 1; j < steps; j++) {
          if (nearest(lerp(prev, p, j / steps)).distance <= BUFFER) return true
        }
      }
      prev = p
    }
    return false
  }

  // Fallback bbox check for large polygons whose perimeter might skip past a buffer segment.
  function ringNearby(refs) {
    if (nearbyRefs(refs)) return true
    if (refs.length < 4) return false
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const id of refs) {
      const packed = nodes.get(id)
      if (packed === undefined) return false
      const [x, y] = project(unpack(packed))
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    // Sample grid across polygon bbox only when bbox overlaps Tokyo rail corridor (~15x10 km).
    if (maxX - minX > 12000 || maxY - minY > 12000) return false
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
    if (nearest([cx, cy]).distance <= BUFFER) return true
    return false
  }

  const green = []
  const treeRows = []
  const waterPolys = []
  const waterLines = []
  const roads = []
  const yards = []
  const walls = []

  const coords = (refs) => refs.map((id) => unpack(nodes.get(id)))

  // Pass 2: ways.
  await scan((el) => {
    if (el.type !== 'way') return
    const { id, refs, tags: t = {} } = el
    if (memberWays.has(id)) memberWays.set(id, refs)
    if (!refs || refs.length < 2 || !refs.every((n) => nodes.has(n))) return

    const closed = refs.length >= 4 && refs[0] === refs.at(-1)
    const g = greenKind(t)
    if (g && closed && ringNearby(refs)) {
      green.push({ id: 'w' + id, kind: g, name: t.name ?? '', outer: [simplifyRing(coords(refs), 2.5)] })
    }
    if (t.natural === 'tree_row' && nearbyRefs(refs)) {
      treeRows.push({ id: 'w' + id, points: simplifyLine(coords(refs), 2.5) })
    }
    if ((t.natural === 'water' || t.waterway === 'riverbank') && closed && ringNearby(refs)) {
      waterPolys.push({ id: 'w' + id, name: t.name ?? '', outer: [simplifyRing(coords(refs), 2.5)] })
    }
    if ((t.waterway === 'river' || t.waterway === 'canal') && nearbyRefs(refs)) {
      if (t.tunnel === 'yes' || t.tunnel === 'culvert' || /暗渠/.test(t.name ?? '')) return
      const width = parseFloat(t.width) || (t.waterway === 'river' ? 18 : 13)
      waterLines.push({
        id: 'w' + id,
        kind: t.waterway,
        name: t.name ?? '',
        width: Math.max(4, Math.min(80, width)),
        points: simplifyLine(coords(refs), 2),
      })
    }
    const rk = roadKind(t)
    if (rk && nearbyRefs(refs)) {
      const layer = t.layer !== undefined ? Number(t.layer) : 0
      const bridge = t.bridge === 'yes' || t.bridge === 'viaduct' || t.man_made === 'bridge' || false
      const tunnel = t.tunnel === 'yes' || false
      const lanes = Number(t.lanes) || (rk === 'motorway' ? 4 : rk === 'trunk' || rk === 'primary' ? 4 : 2)
      const oneway = t.oneway === 'yes' || t.oneway === '1'
      roads.push({
        id: 'w' + id,
        kind: rk,
        name: t.name ?? '',
        bridge,
        tunnel,
        layer: Number.isFinite(layer) ? layer : 0,
        lanes: Math.max(1, Math.min(8, lanes)),
        oneway,
        points: simplifyLine(coords(refs), 2),
      })
    }
    if (t.landuse === 'railway' && closed && ringNearby(refs)) {
      yards.push({ id: 'w' + id, name: t.name ?? '', outer: [simplifyRing(coords(refs), 2.5)] })
    }
    if (
      (t.barrier === 'retaining_wall' || t.natural === 'cliff' || t.man_made === 'embankment') &&
      nearbyRefs(refs)
    ) {
      walls.push({
        id: 'w' + id,
        kind: t.barrier === 'retaining_wall' ? 'retaining' : t.natural === 'cliff' ? 'cliff' : 'embankment',
        points: simplifyLine(coords(refs), 2),
      })
    }
  })

  // Stitch multipolygon relations.
  for (const mp of multiPolys) {
    if (!mp.ways.every((w) => memberWays.get(w.id)?.every((n) => nodes.has(n)))) continue
    const outers = stitchRings(mp.ways.filter((w) => w.role !== 'inner').map((w) => memberWays.get(w.id)))
    if (!outers.length || !outers.some(ringNearby)) continue
    const rec = {
      id: mp.id,
      kind: mp.kind,
      name: mp.name,
      outer: outers.map((r) => simplifyRing(coords(r), 2.5)),
    }
    if (mp.category === 'green') green.push(rec)
    else if (mp.category === 'water') waterPolys.push(rec)
    else yards.push(rec)
  }

  const data = {
    source: 'Tokyo.osm.pbf',
    bufferM: BUFFER,
    green,
    treeRows,
    waterPolys,
    waterLines,
    roads,
    yards,
    crossings,
    walls,
  }
  const json = JSON.stringify(data)
  const gz = gzipSync(json)
  writeFileSync(out + '.tmp', gz)
  renameSync(out + '.tmp', out)
  console.log({
    bytesRaw: json.length,
    bytesGz: gz.length,
    green: green.length,
    treeRows: treeRows.length,
    waterPolys: waterPolys.length,
    waterLines: waterLines.length,
    roads: roads.length,
    roadsElevated: roads.filter((r) => r.bridge || r.layer > 0).length,
    yards: yards.length,
    crossings: crossings.length,
    walls: walls.length,
  })
}

if (import.meta.url === `file://${process.argv[1]}`) extractEnv()
