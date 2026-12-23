import { expect, test } from 'vitest'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import {
  CHORUS_DURATION_SOTOMAWARI,
  CHORUS_DURATION_UCHIMAWARI,
  CLOSING_PA_SECONDS,
  DepartureGate,
  MAX_DWELL_SECONDS,
  defaultChorusCount,
} from '../../src/sim/departure'
import { Service } from '../../src/sim/service'
import { DT } from '../../src/sim/train'

function arriveFirstStop(run: Service, earlySeconds = 0) {
  run.ticks = Math.max(0, Math.round((run.next.arrival - earlySeconds) / DT))
  run.train.s = run.next.s
  run.train.v = 0
  run.step(-7)
  expect(run.waiting).toBe(true)
  expect(run.doorsOpen).toBe(true)
  expect(run.pilotLamp).toBe(false)
}

test('default chorus chooser alternates deterministically 50/50 across all 30 stations', () => {
  const counts = { 1: 0, 2: 0 }
  for (let i = 0; i < 30; i++) {
    const code = 'JY' + String(i + 1).padStart(2, '0')
    const first = defaultChorusCount(code, i)
    expect(defaultChorusCount(code, i)).toBe(first)
    counts[first]++
    if (i > 0) {
      const prev = 'JY' + String(i).padStart(2, '0')
      expect(first).not.toBe(defaultChorusCount(prev, i - 1))
    }
  }
  expect(counts[1]).toBe(15)
  expect(counts[2]).toBe(15)
})

test('station dwell is capped at <= 20 s even when arriving 40 s early', () => {
  for (const direction of ['sotomawari', 'uchimawari'] as const) {
    for (const chorus of [1, 2] as const) {
      const run = new Service(route, profile, route.stations.length, 0, direction, () => chorus)
      const scheduledDeparture = run.next.departure
      arriveFirstStop(run, 40)
      expect(run.departureIn).toBeLessThanOrEqual(MAX_DWELL_SECONDS + 1e-6)
      expect(run.departure.lockedDuration).toBeLessThanOrEqual(MAX_DWELL_SECONDS)
      // Remaining schedule re-baselines cleanly so we don't drift 40 s early forever.
      expect(run.stops[0].departure).toBeLessThan(scheduledDeparture)
      const startTime = run.time
      while (run.waiting) run.step(0)
      expect(run.time - startTime).toBeLessThanOrEqual(MAX_DWELL_SECONDS + DT * 2)
    }
  }
})

test('1-chorus stop plays Chorus 1 locked, then solo closing PA locked, then unlocks cleanly', () => {
  const run = new Service(route, profile, route.stations.length, 0, 'sotomawari', () => 1)
  arriveFirstStop(run)
  expect(run.departure.phase).toBe('boarding')
  expect(run.departure.chorusDuration).toBe(CHORUS_DURATION_SOTOMAWARI)
  const boardingKey = run.departure.stateKey
  const phases: string[] = []

  // Advance with P5 held: train must remain locked throughout boarding, Chorus 1, and closing PA.
  let chorus1Key = -1
  let closingKey = -1
  for (let i = 0; i < 3000 && run.waiting; i++) {
    run.step(5)
    if (phases.at(-1) !== run.departure.phase) phases.push(run.departure.phase)
    if (run.waiting) expect(run.train.v).toBe(0)
    if (run.departure.phase === 'chorus1') {
      chorus1Key = run.departure.stateKey
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
      expect(run.departure.locked).toBe(true)
    }
    if (run.departure.phase === 'closing') {
      closingKey = run.departure.stateKey
      expect(run.departure.chorus).toBe(0)
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
      expect(run.departure.locked).toBe(true)
    }
  }
  expect(phases).toEqual(['boarding', 'chorus1', 'closing', 'ready'])
  expect(chorus1Key).not.toBe(boardingKey)
  expect(closingKey).not.toBe(chorus1Key)
  expect(run.waiting).toBe(false)
  expect(run.index).toBe(1)
  expect(run.doorsOpen).toBe(false)
  expect(run.pilotLamp).toBe(true)
  expect(run.departure.phase).toBe('ready')
  expect(run.departure.chorusEvents).toBe(1)
  expect(run.departure.closingEvents).toBe(1)
  expect(run.departure.cutEvents).toBe(0)
  expect(run.departure.closingDuration).toBe(CLOSING_PA_SECONDS)
  expect(run.departure.stateKey).not.toBe(closingKey)

  for (let i = 0; i < 200; i++) run.step(5)
  expect(run.train.v).toBeGreaterThan(0)
})

test('2-chorus stop unlocks immediately after Chorus 1 with zero closing PA and cuts Chorus 2 on Power', () => {
  const run = new Service(route, profile, route.stations.length, 0, 'uchimawari', () => 2)
  arriveFirstStop(run)
  expect(run.departure.chorusDuration).toBe(CHORUS_DURATION_UCHIMAWARI)

  // Keep neutral through boarding and Chorus 1.
  while (run.waiting) {
    run.step(0)
    expect(run.departure.phase).not.toBe('closing')
    if (run.waiting) {
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
    }
  }

  // Departure is unlocked immediately while Chorus 2 plays with zero closing announcement!
  expect(run.waiting).toBe(false)
  expect(run.index).toBe(1)
  expect(run.departure.phase).toBe('chorus2')
  expect(run.departure.chorus).toBe(2)
  expect(run.departure.chorusEvents).toBe(2)
  expect(run.departure.closingEvents).toBe(0)
  expect(run.doorsOpen).toBe(false)
  expect(run.pilotLamp).toBe(true)
  expect(run.departure.locked).toBe(false)
  const chorus2Key = run.departure.stateKey

  // Waiting for 1 second lets Chorus 2 keep playing cleanly.
  for (let i = 0; i < 100; i++) run.step(0)
  expect(run.departure.phase).toBe('chorus2')
  expect(run.departure.cutEvents).toBe(0)

  // Applying Power (P2) during Chorus 2 cuts the melody immediately and allows departure.
  run.step(2)
  expect(run.departure.phase).toBe('cut')
  expect(run.departure.chorus).toBe(0)
  expect(run.departure.cutEvents).toBe(1)
  expect(run.departure.stateKey).not.toBe(chorus2Key)
  for (let i = 0; i < 100; i++) run.step(2)
  expect(run.train.v).toBeGreaterThan(0)
})

test('2-chorus stop lets Chorus 2 finish normally when the player waits', () => {
  const gate = new DepartureGate({ chorusDuration: 7.764, chooser: () => 2 })
  gate.beginStop('JY25', 1, 100, 140)
  expect(gate.phase).toBe('boarding')
  expect(gate.locked).toBe(true)
  expect(gate.lockedDuration).toBeLessThanOrEqual(MAX_DWELL_SECONDS)

  let t = 100
  let unlockedAt = -1
  for (let i = 0; i < 3500; i++) {
    t += DT
    const step = gate.step(DT, t, 0, 0)
    if (step.unlocked) unlockedAt = t
  }
  expect(unlockedAt).toBeCloseTo(100 + gate.lockedDuration, 1)
  expect(unlockedAt - 100).toBeLessThanOrEqual(MAX_DWELL_SECONDS + 0.1)
  expect(gate.phase).toBe('ready')
  expect(gate.locked).toBe(false)
  expect(gate.doorsOpen).toBe(false)
  expect(gate.pilotLamp).toBe(true)
  expect(gate.chorusEvents).toBe(2)
  expect(gate.closingEvents).toBe(0)
  expect(gate.cutEvents).toBe(0)
})
