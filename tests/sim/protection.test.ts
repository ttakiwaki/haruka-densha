import { expect, test } from 'vitest'
import { Atc, envelope } from '../../src/sim/atc'
import { Score, Service } from '../../src/sim/service'
import { Train, SERVICE, EB, braking } from '../../src/sim/train'

const route = { lengthM: 2000, stations: [{code:'A', nameEn:'A', s:0}, {code:'B', nameEn:'B', s:1000}] }
const flat = { grade: [0], curvature: [0] }

test('advisory mode (default strictAtc: false) never slams B7 or penalizes mid-station cruising', () => {
  const curvature = Array<number>(400).fill(0)
  curvature[100] = 1 / 200
  const run = new Service(route, { grade: Array<number>(400).fill(0), curvature })
  expect(run.strictAtc).toBe(false)
  run.train.s = 300
  run.train.v = 24
  for (let i = 0; i < 200; i++) {
    run.step(5)
    expect(run.atc.brake).toBe(0)
    expect(run.atc.warning).toBe(false)
    expect(run.atcInterventions).toBe(0)
    expect(run.atc.limit).toBeLessThan(25)
  }
})

test('P5 exceeds 70 before B7 intervention, power cut and 3 km/h hysteresis (strict D-ATC)', () => {
  const t = new Train(), atc = new Atc(true)
  t.v = 65 / 3.6
  let overspeed = false
  for (let i = 0; i < 3000; i++) {
    atc.begin()
    atc.restrict(0, 70 / 3.6)
    const before = t.v
    const brake = atc.supervise(t, 5)
    if (!overspeed && before <= 70/3.6) expect(brake).toBe(0)
    t.step(5, 0, Infinity, brake)
    if (brake) {
      if (!overspeed) expect(before).toBeGreaterThan(70/3.6)
      overspeed = true
      expect(brake).toBe(SERVICE)
      expect(t.motor).toBe(0)
      expect(atc.atcInterventions).toBe(1)
    } else if (overspeed) {
      expect(before).toBeLessThan(67/3.6)
      expect(atc.warning).toBe(true)
      expect(atc.chimes).toBeGreaterThan(0)
      return
    }
  }
  throw Error('No release')
})

test('blowing past +20 m automatically teleports back to the missed stop marker at 0 km/h', () => {
  const run = new Service(route, flat)
  run.train.s = 900
  run.train.v = 60/3.6
  for (let i = 0; i < 800 && !run.waiting; i++) {
    run.step(0)
    expect(run.atc.limit).toBe(25)
    expect(run.atc.brake).toBe(0)
  }
  expect(run.overrunTeleports).toBe(1)
  expect(run.lastOverrunCode).toBe('B')
  expect(run.overrun).toBe(false)
  expect(run.waiting).toBe(true)
  expect(run.doorsOpen).toBe(true)
  expect(run.train.s).toBe(run.next.s)
  expect(run.train.v).toBe(0)
  expect(run.scores[0].overruns).toBe(1)
  expect(run.scores[0].accuracy).toBe(0)
})

test('stopping between +5 m and +20 m automatically teleports back to the exact stop marker', () => {
  const run = new Service(route, flat)
  run.train.s = run.next.s + 8
  run.train.v = 1
  while (!run.waiting) run.step(-7)
  expect(run.overrunTeleports).toBe(1)
  expect(run.waiting).toBe(true)
  expect(run.train.s).toBe(run.next.s)
  expect(run.train.v).toBe(0)
  expect(run.doorsOpen).toBe(true)
})

test.each([-3,-4,-5])('manual notch %i stops within 50 cm with zero interventions', notch => {
  const reference = new Train()
  reference.v = 60/3.6
  while(reference.v>0) reference.step(notch)
  const run = new Service(route, flat)
  run.train.s = 1000-reference.s
  run.train.v = 60/3.6
  while(run.train.v>0) run.step(notch)
  expect(run.waiting).toBe(true)
  expect(Math.abs(run.scores[0].cm)).toBeLessThanOrEqual(50)
  expect(run.atcInterventions).toBe(0)
  expect(run.scores[0].accuracy).toBe(100)
})

test('red block latches EB until stationary, clear and manual EB selected (strict D-ATC)', () => {
  const run = new Service(route, flat, route.stations.length, 0, 'sotomawari', undefined, true)
  run.train.s = 399
  run.train.v = 3
  run.blockEnd = 400
  run.step(5)
  expect(run.atc.emergency).toBe(true)
  expect(run.atc.brake).toBe(braking(EB))
  expect(run.scores[0].atcInterventions).toBe(1)
  expect(run.scores[0].comfort).toBeLessThan(100)
  run.blockEnd = Infinity
  for(let i=0;i<1000;i++) run.step(5)
  expect(run.train.v).toBe(0)
  expect(run.atc.emergency).toBe(true)
  run.step(EB)
  expect(run.atc.emergency).toBe(false)
})

test('descending curve pattern and tail clearance (strict D-ATC)', () => {
  const curvature = Array<number>(400).fill(0)
  curvature[100] = 1 / 200
  const run = new Service(route,{grade:Array<number>(400).fill(0),curvature}, route.stations.length, 0, 'sotomawari', undefined, true)
  run.train.s=300
  run.train.v=22
  run.step(0)
  expect(run.atc.limit).toBeCloseTo(envelope(200,Math.sqrt(250)))
  expect(run.atc.pattern).toBe(true)
  expect(run.atc.upcoming).toBeCloseTo(Math.sqrt(250))
  expect(run.atc.brake).toBe(SERVICE)
  run.train.s=710
  run.step(0)
  expect(run.atc.limit).toBeCloseTo(Math.sqrt(250))
  run.train.s=730
  run.step(0)
  expect(run.atc.limit).toBe(25)
})

test('scoring tolerances are symmetric', () => {
  for (const sign of [-1,1]) {
    const score = new Score()
    score.finish(sign*0.5,sign)
    expect(score.accuracy).toBe(100)
    expect(score.timing).toBe(100)
    score.finish(sign*0.62,sign*3)
    expect(score.accuracy).toBe(88)
    expect(score.timing).toBe(90)
  }
})
