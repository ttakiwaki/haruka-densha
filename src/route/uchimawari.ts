import type { Profile, Station } from '../sim/service'

export type { RouteDirection } from '../sim/service'

export type PlatformSide = 'left' | 'right'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface UchimawariStation extends Station {
  name: string
  platform: string
  platformSide: PlatformSide
  cw: number
  boardCw: number
  marker: Vec3
  tangent: Vec3
}

export interface DAtcBlock {
  id: number
  start: number
  end: number
  limitKmh: number
}

export interface UchimawariCurveLimit {
  start: number
  end: number
  limitKmh: number
}

export interface UchimawariSpline {
  x: number[]
  y: number[]
  z: number[]
  tx: number[]
  ty: number[]
  tz: number[]
  cw: number[]
}

export interface UchimawariProfile extends Profile {
  curveSpeed: number[]
}

export interface UchimawariRouteData {
  direction: 'uchimawari'
  lengthM: number
  knotCount: number
  spacing: number
  innerLengthM: number
  scale: number
  lane: { name: string; baseOffsetM: number; platformOffsetM: number }
  spline: UchimawariSpline
  profile: UchimawariProfile
  blocks: DAtcBlock[]
  curveLimits: UchimawariCurveLimit[]
  stations: UchimawariStation[]
}

const wrap = (s: number, length: number) => ((s % length) + length) % length

function fail(message: string): never {
  throw Error('Invalid Uchimawari route: ' + message)
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function numbers(value: unknown, length: number, name: string): number[] {
  if (!Array.isArray(value) || value.length !== length || !value.every(finite))
    fail(name + ' must contain ' + length + ' finite numbers')
  return value
}

function vec3(value: unknown, name: string): Vec3 {
  if (!value || typeof value !== 'object') fail(name)
  const point = value as Record<string, unknown>
  if (![point.x, point.y, point.z].every(finite)) fail(name)
  return value as Vec3
}

// Validate route metadata from public/route/uchimawari.json before it binds
// simulation or rendering consumers to the inner track geometry.
export function parseUchimawariRoute(value: unknown): UchimawariRouteData {
  if (!value || typeof value !== 'object') fail('root')
  const data = value as UchimawariRouteData
  if (data.direction !== 'uchimawari') fail('direction')
  if (!finite(data.lengthM) || data.lengthM <= 0) fail('lengthM')
  if (!Number.isInteger(data.knotCount) || data.knotCount < 2) fail('knotCount')
  if (!finite(data.spacing) || Math.abs(data.spacing * data.knotCount - data.lengthM) > 0.001) fail('spacing')
  if (!finite(data.innerLengthM) || data.innerLengthM <= 0) fail('innerLengthM')
  if (!finite(data.scale) || data.scale <= 0) fail('scale')
  if (!data.lane || typeof data.lane.name !== 'string' || !finite(data.lane.baseOffsetM) || !finite(data.lane.platformOffsetM))
    fail('lane')
  if (!data.spline || typeof data.spline !== 'object') fail('spline')
  for (const key of ['x', 'y', 'z', 'tx', 'ty', 'tz'] as const) numbers(data.spline[key], data.knotCount, 'spline.' + key)
  numbers(data.spline.cw, data.knotCount, 'spline.cw')
  for (let i = 0; i < data.knotCount; i++) {
    const norm = Math.hypot(data.spline.tx[i], data.spline.ty[i], data.spline.tz[i])
    if (Math.abs(norm - 1) > 0.01) fail('spline tangent ' + i)
    const cw = data.spline.cw[i]
    if (cw < 0 || cw >= data.lengthM) fail('spline cw range ' + i)
    const next = data.spline.cw[(i + 1) % data.knotCount]
    let delta = next - cw
    if (delta > 0) delta -= data.lengthM
    if (!(delta < 0 && -delta < data.spacing * 2)) fail('spline cw order ' + i)
  }
  if (!data.profile || typeof data.profile !== 'object') fail('profile')
  for (const key of ['grade', 'curvature', 'curveSpeed'] as const)
    numbers(data.profile[key], data.knotCount, 'profile.' + key)
  if (!Array.isArray(data.blocks) || data.blocks.length === 0) fail('blocks')
  data.blocks.forEach((block, i) => {
    if (!block || block.id !== i || !finite(block.start) || !finite(block.end) || !(block.end > block.start) || !finite(block.limitKmh) || !(block.limitKmh > 0))
      fail('block ' + i)
    if (i === 0 && Math.abs(block.start) > 0.001) fail('block start')
    if (i > 0 && Math.abs(block.start - data.blocks[i - 1].end) > 0.001) fail('block gap ' + i)
  })
  if (Math.abs(data.blocks.at(-1)!.end - data.lengthM) > 0.001) fail('block end')
  if (!Array.isArray(data.curveLimits)) fail('curveLimits')
  let previous = -1
  for (const [i, span] of data.curveLimits.entries()) {
    if (!span || !finite(span.start) || !finite(span.end) || !(span.end > span.start) || !finite(span.limitKmh) || !(span.limitKmh > 0))
      fail('curve limit ' + i)
    if (span.start < previous || span.end > data.lengthM + 0.001) fail('curve limit order ' + i)
    previous = span.end
  }
  if (!Array.isArray(data.stations) || data.stations.length !== 30) fail('stations')
  const codes = new Set<string>()
  data.stations.forEach((station, i) => {
    const expected = 'JY' + String(((23 + i) % 30) + 1).padStart(2, '0')
    if (!station || station.code !== expected) fail('station code ' + i)
    if (codes.has(station.code) || typeof station.name !== 'string' || typeof station.nameEn !== 'string') fail('station ' + i)
    codes.add(station.code)
    if (!finite(station.s) || !finite(station.cw) || !finite(station.boardCw)) fail('station distance ' + i)
    if (i === 0 ? Math.abs(station.s) > 0.001 : station.s <= data.stations[i - 1].s) fail('station order ' + i)
    if (station.s >= data.lengthM) fail('station range ' + i)
    if (station.cw < 0 || station.cw >= data.lengthM || station.boardCw < 0 || station.boardCw >= data.lengthM)
      fail('station cw range ' + i)
    if (station.platformSide !== 'left' && station.platformSide !== 'right') fail('platform side ' + i)
    vec3(station.marker, 'station marker ' + i)
    const tangent = vec3(station.tangent, 'station tangent ' + i)
    if (Math.abs(Math.hypot(tangent.x, tangent.y, tangent.z) - 1) > 0.001) fail('station tangent ' + i)
    const mapped = uchimawariCwAt(data, station.s)
    const error = ((station.cw - mapped + data.lengthM * 1.5) % data.lengthM) - data.lengthM / 2
    if (Math.abs(error) > 0.05) fail('station cw mapping ' + i)
  })
  return data
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

function knots(data: UchimawariRouteData, s: number) {
  const k = wrap(s, data.lengthM) / data.spacing
  const base = Math.floor(k)
  const i = base % data.knotCount
  const n = data.knotCount
  return {
    t: k - base,
    a: (i + n - 1) % n,
    b: i,
    c: (i + 1) % n,
    d: (i + 2) % n,
  }
}

// Uniform Catmull-Rom interpolation over the compiled Uchimawari inner spline.
export function sampleUchimawariSpline(data: UchimawariRouteData, s: number, out: Vec3 = { x: 0, y: 0, z: 0 }) {
  const { t, a, b, c, d } = knots(data, s)
  const p = data.spline
  out.x = cubic(p.x[a], p.x[b], p.x[c], p.x[d], t)
  out.y = cubic(p.y[a], p.y[b], p.y[c], p.y[d], t)
  out.z = cubic(p.z[a], p.z[b], p.z[c], p.z[d], t)
  return out
}

export function tangentUchimawariSpline(data: UchimawariRouteData, s: number, out: Vec3 = { x: 0, y: 0, z: 0 }) {
  const { t, a, b, c, d } = knots(data, s)
  const p = data.spline
  const derivative = (v: number[]) =>
    0.5 * (v[c] - v[a] + 2 * t * (2 * v[a] - 5 * v[b] + 4 * v[c] - v[d]) + 3 * t * t * (3 * (v[b] - v[c]) + v[d] - v[a]))
  const x = derivative(p.x),
    y = derivative(p.y),
    z = derivative(p.z),
    length = Math.hypot(x, y, z)
  out.x = x / length
  out.y = y / length
  out.z = z / length
  return out
}

// Clockwise chainage represented by the inner spline at Uchimawari distance s.
// The inner spline runs counter-clockwise, so cw decreases between knots.
export function uchimawariCwAt(data: UchimawariRouteData, s: number, length = data.lengthM): number {
  const k = wrap(s, length) / data.spacing
  const base = Math.floor(k)
  const i = base % data.knotCount
  const j = (i + 1) % data.knotCount
  const a = data.spline.cw[i]
  let delta = data.spline.cw[j] - a
  if (delta > 0) delta -= length
  return wrap(a + delta * (k - base), length)
}

export function uchimawariBlockAt(data: UchimawariRouteData, s: number): DAtcBlock {
  const position = wrap(s, data.lengthM)
  for (const block of data.blocks) if (position < block.end || block.id === data.blocks.length - 1) return block
  return data.blocks[data.blocks.length - 1]
}

export function uchimawariCurveLimitAt(data: UchimawariRouteData, s: number): number {
  const k = (wrap(s, data.lengthM) / data.lengthM) * data.knotCount
  const base = Math.floor(k)
  const i = base % data.knotCount,
    j = (i + 1) % data.knotCount,
    f = k - base
  return data.profile.curveSpeed[i] + (data.profile.curveSpeed[j] - data.profile.curveSpeed[i]) * f
}

export type { Profile, Station }
