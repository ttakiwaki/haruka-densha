import { existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { loadSource, saveSource } from './source.mjs'
import { corridor, distance, lerp, round, wrap } from './geo.mjs'
import { buildLoop, lengthM, count, intervals, samples, step } from './loop.mjs'
import { validate } from './validate.mjs'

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
for (const { id, tags, outer, inner } of source.buildings) {
  const rings = outer.map((r) => r.map(xy))
  const hit = footprintHit(rings)
  if (hit.distance > 300) continue
  chunks[owner(hit)].buildings.push({
    id,
    tags,
    outer: rings.map((r) => r.map(xz)),
    inner: inner.map((r) => r.map((ll) => xz(xy(ll)))),
  })
}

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

const metadata = {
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
if (refresh || !existsSync('data/yamanote-osm.json.gz')) saveSource(source)
console.log(report)
