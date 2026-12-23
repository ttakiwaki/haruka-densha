import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { loadSource, saveSource } from './source.mjs'
import { corridor, distance, lerp, round, wrap } from './geo.mjs'
import { buildLoop, lengthM, count, intervals, samples, step } from './loop.mjs'
import { validate } from './validate.mjs'
import { buildUchimawari } from './uchimawari.mjs'
import { attachEnv } from './env-chunks.mjs'

const offline = process.argv.includes('--offline'),
  refresh = process.argv.includes('--refresh')
if (offline && refresh) throw Error('Choose --offline or --refresh')
for (const dir of ['data', '.cache', 'public/route/chunks']) mkdirSync(dir, { recursive: true })
const source = await loadSource({ offline, refresh })
const { points, stations, transform, spans, origin, scale, rawLength } = buildLoop(source)
const nearest = corridor([...points, points[0]], 310)
const owner = (hit) => Math.floor((hit.index + hit.f) / intervals) % count
const xy = (ll) => transform(ll).map(round)
const knots = points.map(([x, n, y], i) => {
  const a = points[wrap(i - 1, samples)],
    b = points[(i + 1) % samples]
  const grade = round((1000 * (b[2] - a[2])) / distance(a, b))
  return { s: round(i * step), x, y, z: -n, grade }
})
const chunks = Array.from({ length: count }, (_, id) => {
  const i = id * intervals,
    start = round(i * step),
    end = round((i + intervals) * step)
  const at = (j) => knots[wrap(j, samples)]
  return {
    id,
    start,
    end,
    track: [...knots.slice(i, i + intervals), { ...at(i + intervals), s: end }],
    before: at(i - 1),
    after: at(i + intervals + 1),
    structures: spans.filter((w) => w.start < end && w.end > start),
    rails: [],
    buildings: [],
  }
})

// Find the closest footprint boundary, including long edges whose ends are outside.
// Distance to the route is 1-Lipschitz, so subdivisions can stop away from the cut.
function footprintHit(outer) {
  let best = { distance: Infinity }
  function inspect(p) {
    const hit = nearest(p)
    if (hit.distance < best.distance) best = hit
    return Math.min(hit.distance, 310)
  }
  function edge(a, b, da, db) {
    const d = distance(a, b)
    if (best.distance <= 300 || d < 0.002 || (da + db - d) / 2 > 300) return
    const m = lerp(a, b, 0.5),
      dm = inspect(m)
    edge(a, m, da, dm)
    edge(m, b, dm, db)
  }
  for (const ring of outer) {
    const distances = ring.map(inspect)
    for (let i = 1; i < ring.length; i++) edge(ring[i - 1], ring[i], distances[i - 1], distances[i])
  }
  return best
}
const xz = ([x, n]) => [x, -n]
// Long-range sites share the smoothed, scaled track projection. Fit their
// bases to the same estimated ground level as the nearest city block.
const landmarks = JSON.parse(readFileSync('data/landmarks.json', 'utf8')).map(site => {
  const [x, z] = xz(xy(site.ll))
  const d = p => (p.x - x) ** 2 + (p.z - z) ** 2
  const closest = knots.reduce((a, b) => d(a) < d(b) ? a : b)
  const y = round(closest.y - 9.25)
  if (site.id !== 'meiji') return { ...site, x, y, z }
  // Western forest edge follows the railway with a setback for the viaduct.
  const edge = knots.filter((p,i) => i % 4 === 0 && p.s > 6440 && p.s < 7650)
    .map(p => [round(p.x - x - 32), round(p.y - 9.25 - y), round(p.z - z)])
  return { ...site, x, y, z, edge }
})
const precincts = stations.filter(s => ['JY01','JY03','JY17','JY26'].includes(s.code))
function reserved(cx, north, radius) {
  if (landmarks.some(site => site.radius && Math.hypot(cx-site.x, north+site.z) < radius+site.radius)) return true
  const hit = nearest([cx, north])
  if (hit.index < 0) return false
  const s = (hit.index + hit.f) * step
  const west = cx < knots[hit.index].x
  if (west && s > 6400-radius && s < 7660+radius) return true
  for (const stop of precincts) {
    if (Math.abs(s - stop.s + 100) > 178 + radius) continue
    const limit = stop.code === 'JY01' && west ? 87 : stop.code === 'JY26' && west ? 140 :
      stop.code === 'JY17' ? 63 : 48
    if (hit.distance < radius + limit) return true
  }
  return false
}
// Keep a few street openings between generic extrusions. Retain footprints,
// tapering only the roof heights that would close each line of sight.
const sightlines = [
  ['tower', 29060, 80, 0.054], ['tower', 29740, 65, 0.062],
  ['tocho', 7380, 70, 0.073], ['skytree', 20230, 70, 0.067],
  ['sunshine', 12520, 60, 0.082],
].map(([name, s, width, slope]) => {
  const eye = knots[Math.round(s / step)]
  const target = landmarks.find(l => l.id === name)
  const dx = target.x-eye.x, dz = target.z-eye.z, length = Math.hypot(dx,dz)
  return { eye, u: dx/length, v: dz/length, width, slope, length }
})
const roofLimits = {}
function skylineClearance(id, cx, z, radius) {
  for (const {eye,u,v,width,slope,length} of sightlines) {
    const x0 = cx-eye.x, z0 = z-eye.z
    const depth = x0*u + z0*v
    const margin = Math.abs(x0*v-z0*u)-radius-width
    if (depth <= 0 || depth > length || margin > 40) continue
    const h = 8 + Math.max(0,depth-radius)*slope + Math.max(0,margin)*1.7
    roofLimits[id] = Math.min(roofLimits[id] ?? 190,Math.ceil(h))
  }
}
const envPath = 'data/yamanote-env.json.gz'
const envData = existsSync(envPath) ? JSON.parse(gunzipSync(readFileSync(envPath))) : null
const envMask = envData ? attachEnv({ env: envData, chunks, xy, xz, nearest, owner, count }) : null
const envExcluded = { green: 0, water: 0, river: 0, yard: 0, road: 0 }

const spanningBuildings = []
for (const { id, tags, outer, inner } of source.buildings) {
  const rings = outer.map((r) => r.map(xy))
  const hit = footprintHit(rings)
  if (hit.distance > 300) continue
  // Check every ring against the closed line, including the service tracks,
  // platform structures and balconies. A building may span several chunks.
  let skip = false
  for (const ring of rings) {
    const xs = ring.map(p => p[0]), ys = ring.map(p => p[1])
    const centre = [(Math.min(...xs) + Math.max(...xs))/2, (Math.min(...ys) + Math.max(...ys))/2]
    const radius = Math.hypot(Math.max(...xs)-Math.min(...xs), Math.max(...ys)-Math.min(...ys))/2
    skylineClearance(id, centre[0], -centre[1], radius)
    if (nearest(centre).distance < radius + 25 || reserved(centre[0], centre[1], radius)) {
      skip = true
      continue
    }
    const reason = envMask?.isExcludedByEnv(centre[0], -centre[1])
    if (reason) {
      envExcluded[reason]++
      skip = true
    }
  }
  if (skip) spanningBuildings.push(id)
  chunks[owner(hit)].buildings.push({
    id,
    tags,
    outer: rings.map((r) => r.map(xz)),
    inner: inner.map((r) => r.map((ll) => xz(xy(ll)))),
  })
}
if (envData) console.log('envExcluded buildings:', envExcluded)

const [outer, inner] = source.lines
const main = new Set(outer.ways),
  opposing = new Set(inner.ways)
// Split nearby lines at chunk changes and the corridor edge, sharing endpoints.
for (const way of source.tracks) {
  if (main.has(way.id)) continue
  let fragment,
    last = -1
  function emit(a, b, id) {
    if (id < 0) {
      last = -1
      return
    }
    const start = xz(a).map(round),
      end = xz(b).map(round)
    if (!distance(start, end)) return
    if (last !== id) {
      fragment = { id: way.id, tags: way.tags, inner: opposing.has(way.id), points: [start] }
      chunks[id].rails.push(fragment)
      last = id
    }
    fragment.points.push(end)
  }
  function split(a, b) {
    const d = distance(a, b),
      m = lerp(a, b, 0.5),
      hit = nearest(m)
    if (d > 10 || (d > 0.01 && Math.abs(hit.distance - 300) <= d / 2)) {
      split(a, m)
      split(m, b)
    } else emit(a, b, hit.distance <= 300 ? owner(hit) : -1)
  }
  const line = way.points.map(xy)
  for (let i = 1; i < line.length; i++) split(line[i - 1], line[i])
}

// Cover the ends of procedural service tracks where mapped traffic leaves
// the shared corridor. Preserve every source rail fragment unchanged.
for (const [line, name] of [['local', '京浜東北線'], ['express', '新幹線']]) {
  const active = chunks.map(c => c.rails.some(r => r.tags.name?.endsWith(name)))
  for (const c of chunks) {
    if (!active[c.id]) continue
    for (const edge of [-1, 1]) {
      if (!active[wrap(c.id + edge, count)]) (c.portals ??= []).push({ line, edge })
    }
  }
}

const metadata = {
  landmarks,
  roofLimits,
  spanningBuildings,
  lengthM,
  chunkCount: count,
  rawLength,
  scale,
  origin,
  relations: [outer.id, inner.id],
  attribution: '© OpenStreetMap contributors (ODbL 1.0) via BBBike. Processed GSI DEM (国土地理院).',
  source: source.url,
  elevation: 'Smoothed terrain estimate, not surveyed track heights',
  taggedNodes: source.taggedNodes,
  stations,
}
const report = validate(metadata, chunks)
function write(name, data) {
  const path = 'public/route/' + name + '.json'
  writeFileSync(
    path + '.tmp',
    JSON.stringify(data, (_, v) => {
      if (typeof v === 'number' && !Number.isFinite(v)) throw Error('Nonfinite value in ' + name)
      return v
    }) + '\n',
  )
  renameSync(path + '.tmp', path)
}
for (const chunk of chunks) write('chunks/chunk_' + String(chunk.id).padStart(2, '0'), chunk)
write('stations', metadata)
// Compact physics profile independent of scenery streaming. Estimate curvature
// from three points spanning ~40 m to suppress local coordinate noise.
const curvature = knots.map((b, i) => {
  const a = knots.at(i - 4), c = knots[(i + 4) % knots.length]
  const cross = (b.x-a.x)*(c.z-b.z) - (b.z-a.z)*(c.x-b.x)
  const chord = (p, q) => Math.hypot(p.x-q.x, p.z-q.z)
  return Number((2 * Math.abs(cross) / (chord(a,b)*chord(b,c)*chord(a,c))).toFixed(7))
})
write('profile', { grade: knots.map(p => p.grade), curvature })
// Counter-clockwise metadata is derived from the rendered opposing lane,
// platform side flags and the compiled seam-consistent chunks.
const platforms = JSON.parse(readFileSync(new URL('../public/route/platforms.json', import.meta.url), 'utf8'))
write('uchimawari', buildUchimawari({ chunks, stations, platforms }))
if (refresh || !existsSync('data/yamanote-osm.json.gz')) saveSource(source)
console.log(report)
