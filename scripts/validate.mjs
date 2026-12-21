import { isDeepStrictEqual } from 'node:util'
import { count, lengthM, intervals, step } from './loop.mjs'
import { distance, round, project } from './geo.mjs'

function check(ok, message) {
  if (!ok) throw Error(message)
}
function finite(p) {
  return p.length === 2 && p.every(Number.isFinite)
}
export function validate(meta, chunks) {
  check(
    chunks.length === count && meta.chunkCount === count && meta.lengthM === lengthM,
    'Loop dimensions',
  )
  const { stations } = meta
  check(
    stations.length === 30 && stations[0].s === 0 && new Set(stations.map((s) => s.node)).size === 30,
    'Stations',
  )
  stations.forEach((s, i) => {
    const code = 'JY' + String(((53 - i) % 30) + 1).padStart(2, '0')
    check(
      s.code === code &&
        s.name &&
        s.nameEn &&
        s.node &&
        s.innerNode &&
        finite(s.ll) &&
        finite(s.innerLL) &&
        s.s < lengthM &&
        (!i || s.s > stations[i - 1].s),
      'Station ' + code,
    )
  })
  const buildings = new Set(),
    rails = new Set(),
    points = []
  for (const [i, c] of chunks.entries()) {
    const next = chunks[(i + 1) % count]
    check(
      c.id === i &&
        c.track.length === intervals + 1 &&
        c.start === round(i * intervals * step) &&
        c.end === round((i + 1) * intervals * step),
      'Chunk ' + i,
    )
    check(
      isDeepStrictEqual(c.track.at(-1), { ...next.track[0], s: c.end }) &&
        isDeepStrictEqual(c.after, next.track[1]) &&
        isDeepStrictEqual(c.track.at(-2), next.before),
      'Seam ' + i,
    )
    check(c.structures.length && c.rails.length && c.rails.some((r) => r.inner), 'Missing corridor ' + i)
    for (const r of c.rails) {
      check(r.points.length >= 2 && r.points.every(finite), 'Rail ' + r.id)
      rails.add(r.id)
    }
    for (const b of c.buildings) {
      check(!buildings.has(b.id) && b.outer.length, 'Building ' + b.id)
      buildings.add(b.id)
      for (const r of [...b.outer, ...b.inner])
        check(r.length >= 4 && r.every(finite) && isDeepStrictEqual(r[0], r.at(-1)), 'Ring ' + b.id)
    }
    points.push(...c.track.slice(0, -1))
  }
  check(buildings.size > 0, 'Empty building layer')
  let measured = 0,
    maxTurn = 0,
    maxGrade = 0,
    splineLength = 0
  for (const [i, p] of points.entries()) {
    const a = points.at(i - 1),
      b = points[(i + 1) % points.length]
    check(
      [p.x, p.y, p.z, p.grade].every(Number.isFinite) && p.s === round(i * step),
      'Nonfinite or misordered knot ' + i,
    )
    const u = [p.x - a.x, p.y - a.y, p.z - a.z],
      v = [b.x - p.x, b.y - p.y, b.z - p.z]
    const len = Math.hypot(...v)
    const cosine = u.reduce((s, t, j) => s + t * v[j], 0) / (Math.hypot(...u) * len)
    const turn = (Math.acos(Math.min(1, cosine)) * 180) / Math.PI
    check(turn < 2.5, 'Kink at knot ' + i)
    check(Math.abs(len - step) < 0.01, 'Spacing at ' + i)
    check(Math.abs(p.grade) < 40 && Math.abs(p.grade - a.grade) < 2, 'Grade at ' + i)
    // Uniform Catmull–Rom derivative is a quadratic Bézier. Its control
    // vectors must all point along the chord, ruling out stalls and reversals
    // even between the integration samples. Ghost knots ensure C1 at seams.
    const c = points[(i + 2) % points.length]
    const w = [c.x - b.x, c.y - b.y, c.z - b.z]
    const start = v.map((d, j) => (u[j] + d) / 2),
      end = v.map((d, j) => (w[j] + d) / 2)
    const mid = v.map((d, j) => 3 * d - start[j] - end[j])
    for (const ctrl of [start, mid, end]) {
      const dot = ctrl.reduce((s, t, j) => s + t * v[j], 0)
      check(dot > 0.99 * len * len && dot > 0.999 * Math.hypot(...ctrl) * len, 'Spline kink ' + i)
    }
    for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8
      splineLength +=
        Math.hypot(
          ...start.map((d, j) => (1 - t) ** 2 * d + 2 * t * (1 - t) * mid[j] + t * t * end[j]),
        ) / 8
    }
    measured += len
    maxTurn = Math.max(maxTurn, turn)
    maxGrade = Math.max(maxGrade, Math.abs(p.grade))
  }
  check(Math.abs(measured - lengthM) < 0.1, 'Measured length ' + measured)
  check(Math.abs(splineLength - lengthM) < 0.1, 'Spline length ' + splineLength)
  for (const s of stations) {
    const p = points[Math.round(s.s / step) % points.length]
    check(
      distance(
        [p.x, -p.z],
        project(s.ll).map((v, k) => (v - meta.origin[k]) * meta.scale),
      ) < 5,
      'Off-track stop ' + s.code,
    )
  }
  return {
    chunks: count,
    stations: stations.length,
    measured,
    splineLength,
    maxTurn,
    maxGrade,
    rails: rails.size,
    buildings: buildings.size,
  }
}
