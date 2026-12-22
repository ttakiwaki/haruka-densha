import { installTestDriver } from '../sim/driver'
import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { clockwise } from '../../src/sim/slice'
import { schedule } from '../../src/traffic/schedule'
import { car } from '../../src/traffic/car'
import { Lanes, opposing, keihin, bullet } from '../../src/world/lanes'
import { wrap, type Platforms } from '../../src/world/route'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import data from '../../public/route/platforms.json'
import messages from '../../data/announcements.json'

const platforms: Platforms = data as Platforms

test('every jump rotates timetable, grade and PA origin together', () => {
  for (const [i, s] of route.stations.entries()) {
    const { service, start } = clockwise(route, profile, s.code)
    expect(start).toBe(s.s)
    expect(service.position).toBe(start)
    expect(service.route.stations[0].code).toBe(s.code)
    expect(service.next.code).toBe(route.stations[(i + 1) % 30].code)
    expect(service.stops.at(-1)).toMatchObject({ code: s.code, s: 34500, arrival: 3540 })
    expect(service.stops.every((v, j) => v.s > (service.stops[j - 1]?.s ?? 0))).toBe(true)
    expect(!!platforms[s.code].right).toBe(messages[s.code as keyof typeof messages].arrival.includes('右側'))
    expect(s.platform ?? platforms[s.code].outer).toBeTruthy()
  }
})

test('traffic headways separate whole consists across dwell, acceleration and wrap', () => {
  for (const lane of [opposing, keihin, bullet]) {
    const run = schedule(route.stations, lane)
    let gap = Infinity
    for (let t = 0; t < run.cycle / run.fleet; t += 0.25) {
      for (let i = 0; i < run.fleet; i++) {
        const s = run.head(i, t)
        const ahead = run.head((i + 1) % run.fleet, t)
        gap = Math.min(gap, wrap((ahead - s) * run.dir))
      }
    }
    expect(gap).toBeGreaterThan(run.size * run.cars + 50)
    expect(run.head(0, run.cycle)).toBe(run.head(0, 0))
    for (const end of [-1, 0, 1]) {
      const geometry = car(lane, end)
      expect(Math.max(...geometry.index!.array)).toBeLessThan(geometry.attributes.position.count)
      geometry.computeBoundingSphere()
      expect(geometry.boundingSphere!.radius).toBeLessThan(run.size / 2 + 1)
      geometry.dispose()
    }
  }
})

test('parallel axes match across seams, with room for the right-side islands', () => {
  const lanes = Array.from(
    { length: 70 },
    (_, i) =>
      new Lanes(
        JSON.parse(readFileSync('public/route/chunks/chunk_' + String(i).padStart(2, '0') + '.json', 'utf8')),
        route.stations,
        platforms,
        1,
      ),
  )
  for (const [i, lane] of lanes.entries()) {
    expect(lane.x(opposing, 100)).toBeCloseTo(lanes[(i + 1) % 70].x(opposing, 0), 8)
    expect(lane.has(keihin)).toBe(i >= 36 && i < 69)
    expect(lane.has(bullet)).toBe(i >= 36)
    for (let j = 0; j < 100; j++) {
      const x = lane.x(opposing, j)
      expect(x).toBeGreaterThanOrEqual(4.4)
      expect(Math.abs(x - lane.x(opposing, j + 1))).toBeLessThan(0.24)
      expect(lane.x(keihin, j) - x).toBeGreaterThan(5)
      if (
        route.stations.some(
          (s) => platforms[s.code].right && wrap(s.s - ((i * 100 + j) * 34500) / 7000 + 10) < 230,
        )
      )
        expect(x).toBeCloseTo(10.5)
    }
  }
})

test('all 30 starts can complete the clockwise service with D-ATC', () => {
  for (const station of route.stations) {
    const { service } = clockwise(route, profile, station.code)
    installTestDriver(service)
    for (let i = 0; i < 650000 && !(service.waiting && service.index === 29); i++) service.step(5)
    expect(service.index, station.code).toBe(29)
    expect(service.waiting, station.code).toBe(true)
    expect(service.next.code).toBe(station.code)
    expect(service.train.s).toBeCloseTo(34500, 0)
    expect(service.scores.every(score => Math.abs(score.cm) <= 500)).toBe(true)
  }
}, 90000)
