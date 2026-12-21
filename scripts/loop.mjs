import { project, distance, lerp, wrap, round } from './geo.mjs'

export const lengthM = 34500,
  count = 70,
  intervals = 100,
  samples = count * intervals
export const step = lengthM / samples

export function ordered(line, tracks) {
  const path = []
  const ways = line.ways.map((id) => tracks.get(id))
  for (const [i, w] of ways.entries()) {
    if (!w || w.refs.at(-1) !== ways[(i + 1) % ways.length]?.refs[0])
      throw Error('Open or reversed OSM way ' + line.ways[i])
    for (let j = 0; j < w.refs.length - 1; j++)
      path.push({
        id: w.refs[j],
        way: w.id,
        xy: project(w.points[j]),
        terrain: w.terrain?.[j],
      })
  }
  const start = path.findIndex((p) => p.id === line.stops.find((s) => s.tags.ref === 'JY24')?.id)
  if (start < 0) throw Error('Missing Ōsaki stop')
  return path.slice(start).concat(path.slice(0, start))
}

function chain(points) {
  const offsets = [0]
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length]
    const d = Math.hypot(distance(a, b), (b[2] ?? 0) - (a[2] ?? 0))
    if (!(d > 0)) throw Error('Invalid source interval')
    offsets.push(offsets.at(-1) + d)
  }
  return offsets
}

function smooth(values, sigma) {
  const width = Math.ceil((3 * sigma) / step)
  const weights = Array.from({ length: 2 * width + 1 }, (_, i) =>
    Math.exp(-0.5 * (((i - width) * step) / sigma) ** 2),
  )
  const sum = weights.reduce((a, b) => a + b)
  return values.map(
    (_, i) => weights.reduce((a, w, j) => a + w * values[wrap(i + j - width, samples)], 0) / sum,
  )
}

export function buildLoop(source) {
  const tracks = new Map(source.tracks.map((w) => [w.id, w]))
  const [line, inner] = source.lines
  ordered(inner, tracks)
  const path = ordered(line, tracks)
  const offsets = chain(path.map((p) => p.xy))
  const rawLength = offsets.at(-1)
  if (Math.abs(rawLength - lengthM) > 250) throw Error('Unexpected mapped loop length ' + rawLength)
  let j = 0
  const raw = Array.from({ length: samples }, (_, i) => {
    const s = (rawLength * i) / samples
    while (offsets[j + 1] <= s) j++
    const a = path[j],
      b = path[(j + 1) % path.length]
    const f = (s - offsets[j]) / (offsets[j + 1] - offsets[j])
    return [...lerp(a.xy, b.xy, f), a.terrain + (b.terrain - a.terrain) * f]
  })
  const x = smooth(
      raw.map((p) => p[0]),
      10,
    ),
    north = smooth(
      raw.map((p) => p[1]),
      10,
    )
  // Terrain varies much faster than the rail bed. Never treat OSM layer as metres.
  const height = smooth(
    raw.map((p) => p[2]),
    230,
  )
  const curve = x.map((v, i) => [v, north[i], height[i]])
  const arc = chain(curve)
  const scale = lengthM / arc.at(-1)
  const origin = curve[0]
  const transform = (ll) => project(ll).map((v, k) => (v - origin[k]) * scale)
  j = 0
  const points = Array.from({ length: samples }, (_, i) => {
    const s = (i * step) / scale
    while (arc[j + 1] <= s) j++
    const p = lerp(curve[j], curve[(j + 1) % samples], (s - arc[j]) / (arc[j + 1] - arc[j]))
    return p.map((v, k) => round((v - origin[k]) * scale))
  })
  function chainage(index) {
    const u = (offsets[index] / rawLength) * samples,
      i = Math.floor(u)
    return round((arc[i] + (u - i) * (arc[i + 1] - arc[i])) * scale)
  }
  const stations = line.stops
    .map(({ id, ll, tags }) => {
      const i = path.findIndex((p) => p.id === id)
      if (i < 0) throw Error('Missing track node ' + id)
      const code = tags.ref,
        other = inner.stops.find((s) => s.tags.ref === code)
      return {
        code,
        name: tags.name,
        nameEn: tags['name:en'],
        s: chainage(i),
        node: id,
        ll,
        platform: tags.local_ref,
        innerNode: other.id,
        innerLL: other.ll,
      }
    })
    .sort((a, b) => a.s - b.s)
  const spans = []
  for (const [i, p] of path.entries()) {
    if (spans.at(-1)?.id === p.way) continue
    const start = chainage(i)
    if (spans.length) spans.at(-1).end = start
    spans.push({ id: p.way, start, end: lengthM, tags: tracks.get(p.way).tags })
  }
  return { points, stations, transform, spans, origin, scale, rawLength }
}
