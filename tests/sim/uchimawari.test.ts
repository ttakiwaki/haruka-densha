import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { MAX_SPEED } from '../../src/sim/atc'
import { uchimawari } from '../../src/sim/slice'
import { SERVICE } from '../../src/sim/train'
import {
  parseUchimawariRoute,
  sampleUchimawariSpline,
  tangentUchimawariSpline,
  uchimawariBlockAt,
  uchimawariCurveLimitAt,
} from '../../src/route/uchimawari'

const data = parseUchimawariRoute(
  JSON.parse(readFileSync('public/route/uchimawari.json', 'utf8')),
)
const platforms = JSON.parse(readFileSync('public/route/platforms.json', 'utf8'))
const stations = JSON.parse(readFileSync('public/route/stations.json', 'utf8'))
const wrap = (s: number) => ((s % 34500) + 34500) % 34500
const codes = Array.from(
  { length: 30 },
  (_, i) => 'JY' + String(((23 + i) % 30) + 1).padStart(2, '0'),
)

test('Uchimawari stations advance JY24 through JY30 and JY01 through JY23 over 34.5 km', () => {
  expect(data.direction).toBe('uchimawari')
  expect(data.stations.map((station) => station.code)).toEqual(codes)
  expect(data.stations[0].code).toBe('JY24')
  expect(data.stations[0].s).toBe(0)
  expect(data.lengthM).toBeCloseTo(34500, 0)
  for (let i = 1; i < data.stations.length; i++)
    expect(data.stations[i].s, data.stations[i].code).toBeGreaterThan(data.stations[i - 1].s)
  const legs = data.stations.slice(1).map((station, i) => station.s - data.stations[i].s)
  legs.push(data.lengthM - data.stations.at(-1)!.s)
  expect(legs.every((leg) => leg > 0)).toBe(true)
  expect(legs.reduce((sum, leg) => sum + leg, 0)).toBeCloseTo(data.lengthM, 6)

  const { service, start, direction } = uchimawari(data)
  expect(start).toBe(0)
  expect(direction).toBe('uchimawari')
  expect(service.direction).toBe('uchimawari')
  expect(service.stops.map((station) => station.code)).toEqual([...codes.slice(1), codes[0]])
  service.stops.slice(0, -1).forEach((station, i) => {
    expect(station.s).toBeCloseTo(data.stations[i + 1].s, 6)
  })
  expect(service.stops.at(-1)!.s).toBe(data.lengthM)

  const jump = uchimawari(data, 'JY20')
  expect(jump.service.position).toBeCloseTo(data.stations.find((s) => s.code === 'JY20')!.s, 6)
  expect(jump.service.stops[0].code).toBe('JY21')
  expect(jump.service.stops.at(-1)).toMatchObject({ code: 'JY20', s: data.lengthM })
})

test('Uchimawari inner spline, forward tangents, stop markers, platform sides and blocks', () => {
  expect(data.knotCount).toBe(7000)
  expect(data.spacing * data.knotCount).toBeCloseTo(data.lengthM, 6)
  for (const key of ['x', 'y', 'z', 'tx', 'ty', 'tz'] as const)
    expect(data.spline[key]).toHaveLength(data.knotCount)
  for (const key of ['grade', 'curvature', 'curveSpeed'] as const)
    expect(data.profile[key]).toHaveLength(data.knotCount)

  const n = data.knotCount
  for (let i = 0; i < n; i++) {
    const norm = Math.hypot(data.spline.tx[i], data.spline.ty[i], data.spline.tz[i])
    expect(Math.abs(norm - 1)).toBeLessThan(0.001)
    const a = (i + n - 1) % n
    const c = (i + 1) % n
    const dx = data.spline.x[c] - data.spline.x[a]
    const dy = data.spline.y[c] - data.spline.y[a]
    const dz = data.spline.z[c] - data.spline.z[a]
    const h = Math.hypot(dx, dy, dz)
    expect(
      (dx * data.spline.tx[i] + dy * data.spline.ty[i] + dz * data.spline.tz[i]) / h,
    ).toBeGreaterThan(0.95)
    if (Math.abs(data.profile.grade[i]) > 0.5)
      expect(Math.sign(data.profile.grade[i])).toBe(Math.sign(dy))
  }
  const seam = Math.hypot(
    data.spline.x[n - 1] - data.spline.x[0],
    data.spline.y[n - 1] - data.spline.y[0],
    data.spline.z[n - 1] - data.spline.z[0],
  )
  expect(seam).toBeGreaterThan(4)
  expect(seam).toBeLessThan(6)

  for (const station of data.stations) {
    const stop = stations.stations.find((s: { code: string }) => s.code === station.code)
    expect(station.cw).toBeCloseTo(wrap(stop.s - 210), 3)
    expect(station.boardCw).toBeCloseTo(wrap(stop.s - 215.8), 3)
    // With the head at cw stop - 210 and a 220 m 11-car consist, the tail
    // sits at the clockwise platform end (+10 m) and the marker is at the
    // forward end for decreasing-clockwise Uchimawari travel.
    const tailError = Math.abs(((station.cw + 220 - (stop.s + 10) + 17250) % 34500) - 17250)
    expect(tailError).toBeLessThan(0.01)
    const p = sampleUchimawariSpline(data, station.s)
    const t = tangentUchimawariSpline(data, station.s)
    expect(Math.hypot(p.x - station.marker.x, p.y - station.marker.y, p.z - station.marker.z)).toBeLessThan(0.01)
    expect(
      t.x * station.tangent.x + t.y * station.tangent.y + t.z * station.tangent.z,
    ).toBeGreaterThan(0.999)

    // Rendered platforms sit at +4.72 m clockwise-right for right-hand
    // stations and -4.72 m otherwise, while the inner lane is 10.5 m or
    // 4.4 m clockwise-right. Every platform is therefore clockwise-left of
    // the inner lane, which is the cab's right when heading Uchimawari.
    const spec = platforms[station.code]
    const platformX = spec.right ? 4.72 : -4.72
    const laneOffset = spec.right ? data.lane.platformOffsetM : data.lane.baseOffsetM
    expect(station.platformSide).toBe('right')
    expect(station.platformSide).toBe(laneOffset - platformX > 0 ? 'right' : 'left')
  }

  expect(data.curveLimits.length).toBeGreaterThan(0)
  let previous = 0
  let tightest = 90
  for (const span of data.curveLimits) {
    expect(span.start).toBeGreaterThanOrEqual(previous)
    expect(span.end).toBeGreaterThan(span.start)
    expect(span.end).toBeLessThanOrEqual(data.lengthM)
    expect(span.limitKmh).toBeGreaterThan(0)
    expect(span.limitKmh).toBeLessThanOrEqual(90)
    tightest = Math.min(tightest, span.limitKmh)
    previous = span.end
  }
  expect(tightest).toBeLessThan(80)
  for (let i = 0; i < n; i++) {
    const curvature = data.profile.curvature[i]
    const expected = curvature > 0.002 ? Math.sqrt(1.25 / curvature) * 3.6 : 90
    expect(data.profile.curveSpeed[i]).toBeCloseTo(expected, 2)
  }
  const curve = data.curveLimits.reduce((a, b) => (a.limitKmh < b.limitKmh ? a : b))
  expect(uchimawariCurveLimitAt(data, (curve.start + curve.end) / 2)).toBeLessThan(80)

  expect(data.blocks.length).toBe(70)
  data.blocks.forEach((block, i) => {
    expect(block.id).toBe(i)
    expect(block.start).toBe(i === 0 ? 0 : data.blocks[i - 1].end)
    expect(block.end).toBeGreaterThan(block.start)
    expect(block.limitKmh).toBeGreaterThan(0)
  })
  expect(data.blocks.at(-1)!.end).toBe(data.lengthM)
  expect(uchimawariBlockAt(data, 0).id).toBe(0)
  expect(uchimawariBlockAt(data, data.blocks[1].start).id).toBe(1)
  expect(uchimawariBlockAt(data, data.lengthM - 0.001).id).toBe(69)
  expect(uchimawariBlockAt(data, data.lengthM).id).toBe(0)
})

test('holding P5 on Uchimawari exceeds a curve limit before reactive B7 and releases below limit - 3 km/h', () => {
  const { service: run } = uchimawari(data)
  expect(run.train.v).toBe(0)
  expect(run.atcInterventions).toBe(0)
  let braking = false
  let interventionLimit = 0
  for (let i = 0; i < 5000; i++) {
    const before = run.train.v
    run.step(5)
    const limit = run.atc.limit
    if (!braking) {
      if (run.atc.brake === 0) {
        expect(before).toBeLessThanOrEqual(limit)
        expect(run.atcInterventions).toBe(0)
      } else {
        braking = true
        interventionLimit = limit
        expect(before).toBeGreaterThan(limit)
        expect(run.atc.brake).toBe(SERVICE)
        expect(run.train.motor).toBe(0)
        expect(run.atcInterventions).toBe(1)
        expect(run.scores[0].atcInterventions).toBe(1)
        expect(interventionLimit * 3.6).toBeLessThan(90)
      }
    } else if (run.atc.brake === 0) {
      expect(before).toBeLessThan(limit - 3 / 3.6)
      expect(limit).toBeCloseTo(interventionLimit, 6)
      expect(run.atcInterventions).toBe(1)
      expect(run.atc.warning).toBe(true)
      expect(run.atc.chimes).toBeGreaterThan(0)
      return
    } else {
      expect(run.atc.brake).toBe(SERVICE)
      expect(run.train.motor).toBe(0)
    }
  }
  throw Error('No reactive D-ATC release')
})

test('coasting in N into a clear Uchimawari station does not auto-brake and triggers OVERRUN', () => {
  const { service: run } = uchimawari(data, 'JY25')
  expect(run.next.code).toBe('JY26')
  run.train.s = run.next.s - 100
  run.train.v = 60 / 3.6
  run.blockEnd = Infinity
  for (let i = 0; i < 1200 && !run.overrun; i++) {
    run.step(0)
    expect(run.atc.limit).toBe(MAX_SPEED)
    expect(run.atc.brake).toBe(0)
    expect(run.atcInterventions).toBe(0)
    expect(run.waiting).toBe(false)
  }
  expect(run.overrun).toBe(true)
  expect(run.train.s).toBeGreaterThan(run.next.s + 5)
  expect(run.train.v).toBeGreaterThan(0)
  expect(run.waiting).toBe(false)
  expect(run.scores[0].overruns).toBe(1)
  expect(run.scores[0].accuracy).toBe(0)
  expect(run.scores[0].timing).toBe(0)
  expect(run.skipOverrun()).toBe(false)
  while (run.train.v > 0) run.step(-7)
  expect(run.skipOverrun()).toBe(true)
  expect(run.index).toBe(1)
  expect(run.next.code).toBe('JY27')
})
