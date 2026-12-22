import { expect, test } from 'vitest'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import lines from '../../data/announcements.json'
import { installTestDriver } from '../sim/driver'
import { Service } from '../../src/sim/service'
import { tokyoSlice } from '../../src/sim/slice'
import { Cues } from '../../src/audio/cues'
import { Inverter, effortAt, electricalHz, environment, flange, joints } from '../../src/audio/model'
import { melodyFor, scores } from '../../src/audio/melodies'

test('four axle crossings per joint, invariant to step boundaries', () => {
  const hits: number[] = []
  for (let i = 0; i < 50; i++) joints(i, i+1, f => hits.push(i+f))
  expect(hits).toEqual([2,4.1,15.8,17.9,27,29.1,40.8,42.9])
})

test('speed, signed slip, low speed regen fade and bounded PWM output', () => {
  expect(effortAt(0, 0, 1)).toBe(0)
  expect(effortAt(12, 0, 1)).toBeLessThan(0)
  expect(electricalHz(10, 1)).toBeGreaterThan(electricalHz(10, -1))
  expect(electricalHz(20, 0)).toBeCloseTo(2 * electricalHz(10, 0))
  const samples = new Float32Array(24000)
  function rms(speed: number, load: number) {
    new Inverter().render(samples, 48000, speed, load)
    expect(samples.every(v => Math.abs(v) < 0.4)).toBe(true)
    return Math.sqrt(samples.reduce((sum,x) => sum + x*x, 0) / samples.length)
  }
  expect(rms(0,1)).toBe(0)
  expect(rms(20,1)).toBeGreaterThan(10 * rms(20,0))
  expect(rms(12,-1)).toBeGreaterThan(0.02)
})

test('acoustic classification and flange thresholds', () => {
  expect(environment({bridge:'viaduct'})).toBe('viaduct')
  expect(environment({bridge:'yes'})).toBe('bridge')
  expect(environment({covered:'yes'})).toBe('wall')
  expect(environment({tunnel:'building_passage'})).toBe('tunnel')
  expect(environment({cutting:'yes'})).toBe('tunnel')
  expect(flange(0, 0.01)).toBe(0)
  expect(flange(20, 0.001)).toBe(0)
  expect(flange(12, 0.005)).toBe(1)
})

test('Japanese speech, side consistency and seven scores across compiled stations', () => {
  expect(Object.keys(lines)).toHaveLength(30)
  for (const {code,name} of route.stations) {
    const row = lines[code as keyof typeof lines]
    expect(row.next).toContain('次は、'+name)
    expect(row.arrival).toContain('まもなく、'+name)
    expect(row.next).toContain(row.arrival.slice(-9))
    for (const text of Object.values(row)) expect(text).not.toMatch(/[a-z0-9]/i)
    expect(scores[melodyFor(code)]).toBeDefined()
  }
  expect(new Set(route.stations.map(s => melodyFor(s.code))).size).toBe(7)
  for (const code of ['JY03','JY17']) expect(melodyFor(code)).toBe('JRE-IKST-010')
})

test.each([false,true])('one cue per phase in test-driven service, inner=%s', inner => {
  const run = inner ? tokyoSlice(route, profile).service : new Service(route,profile)
  installTestDriver(run)
  const events: string[] = []
  const cues = new Cues(inner, (code,kind) => events.push(code+'-'+kind))
  cues.update(run,0)
  cues.update(run,11)
  for (let i = 0; i < 650000; i++) {
    run.step(5)
    if (i % 4 === 0) cues.update(run,11+run.time)
    if (run.waiting && run.index === run.stops.length-1) break
  }
  expect(events).toEqual(run.stops.flatMap(({code}, i) => {
    const prev = run.route.stations[i].code
    return [prev+'-melody',prev+(inner?'-inner':'-platform'),code+'-next',code+'-arrival']
  }))
})
