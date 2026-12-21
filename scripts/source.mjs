import { createReadStream, existsSync, renameSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
import { gzipSync, gunzipSync } from 'node:zlib'
import parse from 'osm-pbf-parser'
import { corridor, project, distance, lerp } from './geo.mjs'

const url = 'https://download.bbbike.org/osm/bbbike/Tokyo/Tokyo.osm.pbf'
const pbf = '.cache/Tokyo.osm.pbf'
const snapshot = 'data/yamanote-osm.json.gz'
const outer = 1972920,
  inner = 1972960
function download(url, path) {
  execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '240', '-o', path + '.tmp', url])
  renameSync(path + '.tmp', path)
}

function scan(visit) {
  return pipeline(
    createReadStream(pbf),
    parse(),
    new Writable({
      objectMode: true,
      write(batch, _, done) {
        try {
          for (const element of batch) visit(element)
          done()
        } catch (error) {
          done(error)
        }
      },
    }),
  )
}

// Pack 1e-7 degree coordinates into a single safe integer for the city-wide node index.
const base = 10000000
const unpack = (n) => [(1390000000 + Math.floor(n / base)) / 1e7, (350000000 + (n % base)) / 1e7]
function rings(parts) {
  const result = []
  while (parts.length) {
    const ring = parts.pop().slice()
    while (ring[0] !== ring.at(-1)) {
      const i = parts.findIndex((p) => p[0] === ring.at(-1) || p.at(-1) === ring.at(-1))
      if (i < 0) return []
      const next = parts.splice(i, 1)[0].slice()
      if (next[0] !== ring.at(-1)) next.reverse()
      ring.push(...next.slice(1))
    }
    result.push(ring)
  }
  return result
}

async function extract() {
  const nodes = new Map(),
    rails = new Map(),
    stops = new Map(),
    elevations = new Map()
  const routes = new Map(),
    polygons = [],
    members = new Map()
  await scan(({ type, id, tags: t, lat, lon, refs, members: parts }) => {
    if (type === 'node') {
      if (lat < 35.57 || lat > 35.81 || lon < 139.62 || lon > 139.86) return
      nodes.set(id, Math.round((lon - 139) * 1e7) * base + Math.round((lat - 35) * 1e7))
      if (t.railway === 'stop' || t.public_transport === 'stop_position') stops.set(id, t)
      if (t.ele || t.incline) elevations.set(id, t)
    } else if (type === 'way' && t.railway === 'rail') rails.set(id, { id, refs, tags: t })
    else if (type === 'relation') {
      if (id === outer || id === inner) routes.set(id, parts)
      if (t.type === 'multipolygon' && t.building && t.building !== 'no') {
        const ways = parts.filter((m) => m.type === 'way')
        polygons.push({ id, tags: t, ways })
        for (const w of ways) members.set(w.id, null)
      }
    }
  })
  function route(id) {
    const parts = routes.get(id)
    const ways = parts.filter((m) => m.type === 'way' && !m.role).map((m) => m.id)
    const stopsOnLine = [...new Set(parts.filter((m) => m.role === 'stop').map((m) => m.id))]
    return {
      id,
      ways,
      stops: stopsOnLine.map((id) => ({ id, tags: stops.get(id), ll: unpack(nodes.get(id)) })),
    }
  }
  const lines = [route(outer), route(inner)]
  const path = lines[0].ways.flatMap((id) => rails.get(id).refs.slice(0, -1))
  path.push(path[0])
  const xy = (id) => project(unpack(nodes.get(id)))
  const nearest = corridor(path.map(xy), 340)
  // Leave margin for resampling, then apply the precise 300 m cut at compilation.
  function nearby(refs) {
    let prev
    for (const id of refs) {
      if (!nodes.has(id)) return false
      const p = xy(id)
      if (nearest(p).distance <= 340) return true
      if (prev) {
        const steps = Math.ceil(distance(prev, p) / 50)
        for (let j = 1; j < steps; j++)
          if (nearest(lerp(prev, p, j / steps)).distance <= 340) return true
      }
      prev = p
    }
    return false
  }
  const tracks = [],
    buildings = []
  for (const way of rails.values()) {
    if (!nearby(way.refs) && !lines.some((l) => l.ways.includes(way.id))) continue
    if (!way.refs.every((id) => nodes.has(id))) continue
    tracks.push({ ...way, points: way.refs.map((id) => unpack(nodes.get(id))) })
  }
  const taggedNodes = [...new Set(tracks.flatMap((w) => w.refs))]
    .filter((id) => elevations.has(id))
    .map((id) => ({ id, ll: unpack(nodes.get(id)), tags: elevations.get(id) }))
  const coords = (refs) => refs.map((id) => unpack(nodes.get(id)))
  await scan(({ type, id, tags, refs }) => {
    if (type !== 'way') return
    if (members.has(id)) {
      members.set(id, refs)
      return
    }
    if (!tags.building || tags.building === 'no' || refs.length < 4 || refs[0] !== refs.at(-1)) return
    if (nearby(refs) && refs.every((id) => nodes.has(id)))
      buildings.push({ id: 'w' + id, tags, outer: [coords(refs)], inner: [] })
  })
  for (const { id, tags, ways } of polygons) {
    if (!ways.every((w) => members.get(w.id)?.every((n) => nodes.has(n)))) continue
    const join = (inner) =>
      rings(ways.filter((w) => (w.role === 'inner') === inner).map((w) => members.get(w.id)))
    const outer = join(false)
    if (outer.some(nearby))
      buildings.push({ id: 'r' + id, tags, outer: outer.map(coords), inner: join(true).map(coords) })
  }
  console.log({ tracks: tracks.length, buildings: buildings.length, taggedNodes: taggedNodes.length })
  return { url, lines, tracks, buildings, taggedNodes }
}

function terrain(lines) {
  const tiles = new Map()
  return lines.map(([lon, lat]) => {
    const x = ((lon + 180) / 360) * 4096,
      y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 2048
    const i = Math.floor(x),
      j = Math.floor(y),
      key = i + '-' + j
    if (!tiles.has(key)) {
      const file = '.cache/' + key + '.txt'
      if (!existsSync(file))
        download('https://cyberjapandata.gsi.go.jp/xyz/dem/12/' + i + '/' + j + '.txt', file)
      const data = readFileSync(file, 'utf8')
        .trim()
        .split(/[,\s]+/)
        .map(Number)
      if (data.length !== 65536) throw Error('Bad DEM tile ' + key)
      tiles.set(key, data)
    }
    const height = tiles.get(key)[Math.floor((y - j) * 256) * 256 + Math.floor((x - i) * 256)]
    if (!Number.isFinite(height)) throw Error('Missing terrain height at ' + [lon, lat])
    return height
  })
}

export async function loadSource({ offline, refresh }) {
  if (!refresh && existsSync(snapshot)) return JSON.parse(gunzipSync(readFileSync(snapshot)))
  if (offline) throw Error('Missing offline snapshot ' + snapshot)
  if (refresh || !existsSync(pbf)) download(url, pbf)
  const source = await extract()
  const tracks = new Map(source.tracks.map((t) => [t.id, t]))
  for (const id of source.lines[0].ways) {
    const way = tracks.get(id)
    way.terrain = terrain(way.points)
  }
  return source
}
export function saveSource(source) {
  writeFileSync(snapshot + '.tmp', gzipSync(JSON.stringify(source)))
  renameSync(snapshot + '.tmp', snapshot)
}
