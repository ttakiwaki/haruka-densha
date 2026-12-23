import { expect, test } from 'vitest'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import {
  CHORUS_DURATION_SOTOMAWARI,
  CHORUS_DURATION_UCHIMAWARI,
  CLOSING_PA_SECONDS,
  DOOR_CLOSE_SECONDS,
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

test('1-chorus stop dwell is capped at <= 20 s even when arriving 40 s early', () => {
  for (const direction of ['sotomawari', 'uchimawari'] as const) {
    const run = new Service(route, profile, route.stations.length, 0, direction, () => 1)
    const scheduledDeparture = run.next.departure
    arriveFirstStop(run, 40)
    expect(run.departureIn).toBeLessThanOrEqual(20 + 1e-6)
    expect(run.departure.lockedDuration).toBeLessThanOrEqual(20)
    expect(run.stops[0].departure).toBeLessThan(scheduledDeparture)
    const startTime = run.time
    while (run.waiting) run.step(0)
    expect(run.time - startTime).toBeLessThanOrEqual(20 + DT * 2)
  }
})

test('Conductor 1-chorus stop plays Chorus 1 -> solo closing PA -> doorclose chime -> unlock', () => {
  const run = new Service(route, profile, route.stations.length, 0, 'sotomawari', () => 1)
  arriveFirstStop(run)
  expect(run.departure.phase).toBe('boarding')
  expect(run.departure.chorusDuration).toBe(CHORUS_DURATION_SOTOMAWARI)
  const boardingKey = run.departure.stateKey
  const phases: string[] = []

  let chorus1Key = -1
  let closingKey = -1
  let doorCloseKey = -1
  for (let i = 0; i < 3500 && run.waiting; i++) {
    // Player cannot override conductor stop with D or Power.
    expect(run.requestDoorClose()).toBe(false)
    run.step(5)
    if (phases.at(-1) !== run.departure.phase) phases.push(run.departure.phase)
    if (run.waiting) expect(run.train.v).toBe(0)
    if (run.departure.phase === 'chorus1') {
      chorus1Key = run.departure.stateKey
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
    }
    if (run.departure.phase === 'closing') {
      closingKey = run.departure.stateKey
      expect(run.departure.chorus).toBe(0)
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
    }
    if (run.departure.phase === 'doorclose') {
      doorCloseKey = run.departure.stateKey
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
    }
  }
  expect(phases).toEqual(['boarding', 'chorus1', 'closing', 'doorclose', 'ready'])
  expect(chorus1Key).not.toBe(boardingKey)
  expect(closingKey).not.toBe(chorus1Key)
  expect(doorCloseKey).not.toBe(closingKey)
  expect(run.waiting).toBe(false)
  expect(run.index).toBe(1)
  expect(run.doorsOpen).toBe(false)
  expect(run.pilotLamp).toBe(true)
  expect(run.departure.phase).toBe('ready')
  expect(run.departure.chorusEvents).toBe(1)
  expect(run.departure.closingEvents).toBe(1)
  expect(run.departure.doorCloseEvents).toBe(1)
  expect(run.departure.closingDuration).toBe(CLOSING_PA_SECONDS)
  expect(run.departure.doorCloseDuration).toBe(DOOR_CLOSE_SECONDS)

  for (let i = 0; i < 200; i++) run.step(5)
  expect(run.train.v).toBeGreaterThan(0)
})

test('Conductor 2-chorus stop plays BOTH choruses -> closing PA -> doorclose chime -> unlock', () => {
  const run = new Service(route, profile, route.stations.length, 0, 'uchimawari', () => 2)
  arriveFirstStop(run)
  expect(run.departure.chorusDuration).toBe(CHORUS_DURATION_UCHIMAWARI)
  const phases: string[] = []
  const startTime = run.time

  while (run.waiting) {
    // Player cannot override conductor 2-chorus stop early.
    expect(run.requestDoorClose()).toBe(false)
    run.step(5)
    if (phases.at(-1) !== run.departure.phase) phases.push(run.departure.phase)
    if (run.waiting) {
      expect(run.doorsOpen).toBe(true)
      expect(run.pilotLamp).toBe(false)
      expect(run.train.v).toBe(0)
    }
  }

  expect(phases).toEqual(['boarding', 'chorus1', 'chorus2', 'closing', 'doorclose', 'ready'])
  expect(run.time - startTime).toBeLessThanOrEqual(MAX_DWELL_SECONDS + DT * 2)
  expect(run.departure.chorusEvents).toBe(2)
  expect(run.departure.closingEvents).toBe(1)
  expect(run.departure.doorCloseEvents).toBe(1)
  expect(run.doorsOpen).toBe(false)
  expect(run.pilotLamp).toBe(true)
})

test('One-Man mode loops melody continuously until D is pressed, then plays closing PA -> doorclose -> unlock', () => {
  const run = new Service(route, profile, route.stations.length, 0, 'sotomawari', () => 2, false, 'oneman')
  arriveFirstStop(run)
  expect(run.awaitingOneManClose).toBe(true)

  // Wait 30 s (> 3 melody loops) with P5 held: doors must remain open, locked, looping chorus1.
  for (let i = 0; i < 3000; i++) {
    run.step(5)
    expect(run.waiting).toBe(true)
    expect(run.doorsOpen).toBe(true)
    expect(run.pilotLamp).toBe(false)
    expect(run.train.v).toBe(0)
  }
  expect(run.departure.phase).toBe('chorus1')
  expect(run.departure.closingEvents).toBe(0)

  // Press D to close doors: cuts looping melody immediately -> closing PA -> doorclose -> unlock.
  expect(run.requestDoorClose()).toBe(true)
  expect(run.departure.phase).toBe('closing')
  expect(run.departure.cutEvents).toBe(1)
  expect(run.departure.closingEvents).toBe(1)
  expect(run.requestDoorClose()).toBe(false)

  const phases: string[] = ['closing']
  while (run.waiting) {
    run.step(5)
    if (phases.at(-1) !== run.departure.phase) phases.push(run.departure.phase)
    if (run.waiting) expect(run.pilotLamp).toBe(false)
  }
  expect(phases).toEqual(['closing', 'doorclose', 'ready'])
  expect(run.pilotLamp).toBe(true)
  expect(run.doorsOpen).toBe(false)
  expect(run.departure.doorCloseEvents).toBe(1)
})

test('DepartureGate keeps final station locked permanently', () => {
  const gate = new DepartureGate({ chorusDuration: 7.764 })
  gate.lockFinal()
  expect(gate.locked).toBe(true)
  expect(gate.pilotLamp).toBe(false)
  gate.step(10, 100, 5, 0)
  expect(gate.phase).toBe('final')
})
