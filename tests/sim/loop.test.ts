import { expect, test } from 'vitest'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import { installTestDriver } from './driver'
import { Service, timetable } from '../../src/sim/service'

test('clockwise timetable closes at Ōsaki after 59 minutes', () => {
  const stops = timetable(route)
  expect(stops).toHaveLength(30)
  expect(stops[0].code).toBe('JY23')
  expect(stops.at(-1)).toMatchObject({ code: 'JY24', arrival: 3540, s: 34500 })
  for (let i = 0; i < 29; i++) {
    expect(stops[i].departure - stops[i].arrival).toBe(22)
    expect(stops[i + 1].arrival).toBeGreaterThan(stops[i].departure)
  }
})

test('test driver brakes the train at all clockwise markers', () => {
  const run = new Service(route, profile, route.stations.length, 0, 'sotomawari', undefined, true)
  installTestDriver(run)
  let count = 0
  let maxError = 0
  let peak = 0
  for (let tick = 0; tick < 650000 && count < 30; tick++) {
    run.step(5)
    peak = Math.max(peak, run.train.v * 3.6)
    if (run.waiting && count === run.index) {
      const error = run.train.s - run.next.s
      expect(run.train.v).toBe(0)
      expect(run.scores[count].cm).toBe(Math.round(error * 100))
      expect(run.scores[count].seconds).toBeCloseTo(run.time - run.next.arrival)
      expect(Math.abs(error)).toBeLessThan(0.5)
      maxError = Math.max(maxError, Math.abs(error))
      count++
    }
  }
  console.log({count, maxError, peak, elapsed: run.time, latest: Math.max(...run.scores.map(s => s.seconds))})
  expect(count).toBe(30)
  expect(run.atc.chimes).toBeGreaterThan(30)
  expect(peak).toBeGreaterThan(80)
  expect(peak).toBeLessThan(95)
  expect(Math.min(run.position, route.lengthM - run.position)).toBeLessThan(0.5)
})
