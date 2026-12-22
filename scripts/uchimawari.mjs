import { round } from './geo.mjs'
import { count, intervals, lengthM, samples, step as knotStep } from './loop.mjs'

const innerOffset = 4.4
const islandOffset = 10.5
const platformCentre = 4.72
const stopShift = -210
const boardShift = stopShift - 5.8
const denseStep = 0.5
const denseCount = lengthM / denseStep
const curveRadius = 0.002
const maxSpeedKmh = 90
const blockCount = 70
const wrap = (s) => ((s % lengthM) + lengthM) % lengthM
const chunkSpan = lengthM / count

function cubic(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

// Mirror the renderer and traffic lane offset at the inner (opposing) axis.
const centerAt = (chunks, s) => {
  const w = wrap(s)
  const id = Math.min(count - 1, Math.floor(w / chunkSpan))
  const chunk = chunks[id]
  const local = w / knotStep - id * intervals
  const i = Math.min(intervals - 1, Math.max(0, Math.floor(local)))
  const t = local - i
  const p = chunk.track
  const a = p[i - 1] ?? chunk.before,
    b = p[i],
    c = p[i + 1],
    d = p[i + 2] ?? chunk.after
  return {
    x: cubic(a.x, b.x, c.x, d.x, t),
    y: cubic(a.y, b.y, c.y, d.y, t),
    z: cubic(a.z, b.z, c.z, d.z, t),
  }
}

const laneTangentStep = 0.05 * knotStep

export function buildUchimawari({ chunks, stations, platforms }) {
  const lane = new Float64Array(samples).fill(innerOffset)
  for (const stop of stations) {
    if (!platforms[stop.code]?.right) continue
    for (let i = 0; i < samples; i++) {
      const d = Math.abs(wrap(i * knotStep - stop.s + 105 + lengthM / 2) - lengthM / 2)
      const t = Math.max(0, Math.min(1, (330 - d) / 200))
      lane[i] = Math.max(lane[i], innerOffset + (islandOffset - innerOffset) * t * t * (3 - 2 * t))
    }
  }
  const laneAt = (s) => {
    const k = wrap(s) / knotStep
    const i = Math.floor(k) % samples
    return lane[i] + (lane[(i + 1) % samples] - lane[i]) * (k - Math.floor(k))
  }
  const innerAt = (s) => {
    const c = centerAt(chunks, s)
    const ahead = centerAt(chunks, s + laneTangentStep),
      behind = centerAt(chunks, s - laneTangentStep)
    const dx = ahead.x - behind.x,
      dz = ahead.z - behind.z,
      h = Math.hypot(dx, dz)
    const o = laneAt(s)
    return { x: c.x - (dz / h) * o, y: c.y, z: c.z + (dx / h) * o }
  }

  const osaki = stations.find((s) => s.code === 'JY24')
  if (!osaki) throw Error('Missing JY24')
  const startCw = wrap(osaki.s + stopShift)
  const dense = new Float64Array(denseCount + 1)
  let previous = innerAt(startCw)
  for (let j = 1; j <= denseCount; j++) {
    const p = innerAt(startCw - j * denseStep)
    dense[j] = dense[j - 1] + Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z)
    previous = p
  }
  const innerLength = dense[denseCount]
  const scale = lengthM / innerLength
  const arcAt = (t) => {
    t = wrap(t)
    const k = t / denseStep
    const i = Math.min(denseCount - 1, Math.floor(k))
    return dense[i] + (dense[i + 1] - dense[i]) * (k - i)
  }
  const timeAt = (arc) => {
    let lo = 0,
      hi = denseCount
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (dense[mid] <= arc) lo = mid
      else hi = mid
    }
    return (lo + (arc - dense[lo]) / (dense[hi] - dense[lo])) * denseStep
  }
  const tangentAt = (s) => {
    const ahead = innerAt(s - 0.25),
      behind = innerAt(s + 0.25)
    const x = ahead.x - behind.x,
      y = ahead.y - behind.y,
      z = ahead.z - behind.z,
      h = Math.hypot(x, y, z)
    return { x: x / h, y: y / h, z: z / h }
  }

  const spacing = lengthM / samples
  const spline = { x: [], y: [], z: [], tx: [], ty: [], tz: [], cw: [] }
  for (let i = 0; i < samples; i++) {
    const s = i * spacing
    const cw = wrap(startCw - timeAt(s / scale))
    const p = innerAt(cw),
      t = tangentAt(cw)
    spline.x.push(round(p.x))
    spline.y.push(round(p.y))
    spline.z.push(round(p.z))
    spline.tx.push(Math.round(t.x * 1e5) / 1e5)
    spline.ty.push(Math.round(t.y * 1e5) / 1e5)
    spline.tz.push(Math.round(t.z * 1e5) / 1e5)
    spline.cw.push(Number(cw.toFixed(5)))
  }

  const grade = new Array(samples),
    curvature = new Array(samples)
  const at = (i) => ((i % samples) + samples) % samples
  for (let i = 0; i < samples; i++) {
    const a = at(i - 1),
      b = at(i + 1)
    grade[i] = round((1000 * (spline.y[b] - spline.y[a])) / Math.hypot(spline.x[b] - spline.x[a], spline.z[b] - spline.z[a]))
  }
  const chord = (p, q) => Math.hypot(spline.x[p] - spline.x[q], spline.z[p] - spline.z[q])
  for (let i = 0; i < samples; i++) {
    const a = at(i - 4),
      b = i,
      c = at(i + 4)
    const cross = (spline.x[b] - spline.x[a]) * (spline.z[c] - spline.z[b]) - (spline.z[b] - spline.z[a]) * (spline.x[c] - spline.x[b])
    curvature[i] = Number((2 * Math.abs(cross) / (chord(a, b) * chord(b, c) * chord(a, c))).toFixed(7))
  }
  const curveSpeed = curvature.map((c) =>
    Number((c > curveRadius ? Math.sqrt(1.25 / c) * 3.6 : maxSpeedKmh).toFixed(3)),
  )
  const curveLimits = []
  for (let i = 0; i < samples; ) {
    if (curvature[i] <= curveRadius) {
      i++
      continue
    }
    let j = i,
      limit = Infinity
    while (j < samples && curvature[j] > curveRadius) limit = Math.min(limit, curveSpeed[j++])
    curveLimits.push({ start: round(i * spacing), end: round(j * spacing), limitKmh: limit })
    i = j
  }

  const blocks = Array.from({ length: blockCount }, (_, i) => ({
    id: i,
    start: round((i * lengthM) / blockCount),
    end: round(((i + 1) * lengthM) / blockCount),
    limitKmh: 90,
  }))

  const byCode = new Map(stations.map((s) => [s.code, s]))
  const routeStations = Array.from({ length: 30 }, (_, i) => {
    const code = 'JY' + String(((23 + i) % 30) + 1).padStart(2, '0')
    const stop = byCode.get(code),
      spec = platforms[code]
    if (!stop || !spec) throw Error('Missing station ' + code)
    const cw = wrap(stop.s + stopShift)
    const s = arcAt(startCw - cw) * scale
    const marker = innerAt(cw),
      tangent = tangentAt(cw)
    // Platforms render at +4.72 m clockwise-right for right-hand stations
    // and -4.72 m otherwise, while the inner lane sits at 4.4 or 10.5 m
    // clockwise-right. The platform is therefore clockwise-left of the inner
    // lane, which is the cab's right-hand side when travelling Uchimawari.
    const platformX = spec.right ? platformCentre : -platformCentre
    const side = laneAt(cw) - platformX > 0 ? 'right' : 'left'
    return {
      code,
      name: stop.name,
      nameEn: stop.nameEn,
      platform: spec.inner ?? stop.platform ?? spec.outer ?? '',
      platformSide: side,
      s: round(s),
      cw: round(cw),
      boardCw: round(wrap(stop.s + boardShift)),
      marker: { x: round(marker.x), y: round(marker.y), z: round(marker.z) },
      tangent: {
        x: Math.round(tangent.x * 1e5) / 1e5,
        y: Math.round(tangent.y * 1e5) / 1e5,
        z: Math.round(tangent.z * 1e5) / 1e5,
      },
    }
  })
  for (let i = 0; i < routeStations.length; i++) {
    if (routeStations[i].s <= (routeStations[i - 1]?.s ?? -1)) throw Error('Uchimawari station order')
  }

  return {
    direction: 'uchimawari',
    lengthM,
    knotCount: samples,
    spacing,
    innerLengthM: Number(innerLength.toFixed(3)),
    scale: Number(scale.toFixed(9)),
    lane: { name: 'opposing', baseOffsetM: innerOffset, platformOffsetM: islandOffset },
    spline,
    profile: { grade, curvature, curveSpeed },
    blocks,
    curveLimits,
    stations: routeStations,
  }
}
