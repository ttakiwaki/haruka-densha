import { expect, test } from 'vitest'
import { DoorAudioCoordinator } from '../../src/audio/doors'
import { platformLayout, resolvePassengerState } from '../../src/world/passengerState'
import { formatStopBadge, formatStopTiming, gradeStop, Service } from '../../src/sim/service'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'

test('DoorAudioCoordinator triggers JR East chime on BOTH door open and door close', () => {
  const coord = new DoorAudioCoordinator()
  expect(coord.update(false, 'ready')).toBeNull()
  // Train stops -> doors open (G#5 -> D#5 chime + slide)
  expect(coord.update(true, 'boarding')).toBe('open')
  // Still open during chorus1, chorus2 & closing PA -> silent
  expect(coord.update(true, 'chorus1')).toBeNull()
  expect(coord.update(true, 'chorus2')).toBeNull()
  expect(coord.update(true, 'closing')).toBeNull()
  // Closing PA finishes -> doorclose phase triggers full close G#5 -> D#5 chime + slide + thud
  expect(coord.update(true, 'doorclose')).toBe('close')
  expect(coord.update(false, 'ready')).toBeNull()
  // Second stop: open -> chorus1 -> closing -> doorclose -> ready
  expect(coord.update(true, 'boarding')).toBe('open')
  expect(coord.update(true, 'chorus1')).toBeNull()
  expect(coord.update(true, 'closing')).toBeNull()
  expect(coord.update(true, 'doorclose')).toBe('close')
  expect(coord.update(false, 'ready')).toBeNull()
  // Overrun teleport resets cleanly without stray audio trigger
  expect(coord.update(true, 'boarding', true)).toBeNull()
  expect(coord.openEvents).toBe(2)
  expect(coord.closeEvents).toBe(2)
})

test('resolvePassengerState sequences waiting -> alighting -> boarding -> closing cleanly', () => {
  // Approaching train: queued waiting
  expect(resolvePassengerState(false, false, 'ready', 0, 0, 3, 8.885, 80, 12).phase).toBe('waiting')
  // Stopped, first ~1 s of boarding: alighting
  expect(resolvePassengerState(true, true, 'boarding', 0.8, 0, 3, 8.885, 0, 0).phase).toBe('alighting')
  // Late boarding / chorus1: boarding
  expect(resolvePassengerState(true, true, 'boarding', 2.4, 0, 3, 8.885, 0, 0).phase).toBe('boarding')
  expect(resolvePassengerState(true, true, 'chorus1', 4.0, 2.0, 3, 8.885, 0, 0).phase).toBe('boarding')
  // Closing PA / chorus2 / departure: closing (stays behind yellow line)
  expect(resolvePassengerState(true, true, 'closing', 12, 0.5, 3, 8.885, 0, 0).phase).toBe('closing')
  expect(resolvePassengerState(true, false, 'chorus2', 12, 1.0, 3, 8.885, 0, 0).phase).toBe('closing')
  // Far between stations: not at platform (0 draw calls)
  expect(resolvePassengerState(false, false, 'ready', 0, 0, 3, 8.885, 700, 20).atPlatform).toBe(false)
})

test('platformLayout keeps queued commuters strictly behind yellow tactile strips on all 3 configurations', () => {
  const outerLeft = platformLayout('outer-left')
  expect(outerLeft.queue1X).toBeLessThan(-2.65)
  expect(outerLeft.queue2X).toBeLessThan(outerLeft.queue1X)
  expect(outerLeft.doorInsideX).toBeGreaterThan(outerLeft.screenDoorX)

  const outerRight = platformLayout('outer-right')
  expect(outerRight.queue1X).toBeGreaterThan(2.65)
  expect(outerRight.queue2X).toBeGreaterThan(outerRight.queue1X)
  expect(outerRight.doorInsideX).toBeLessThan(outerRight.screenDoorX)

  const innerRight = platformLayout('inner-right')
  expect(innerRight.queue1X).toBeLessThan(7.85)
  expect(innerRight.queue2X).toBeLessThan(innerRight.queue1X)
  expect(innerRight.doorInsideX).toBeGreaterThan(innerRight.screenDoorX)
})

test('stop-accuracy grading, badge formatting, and run summary stats', () => {
  expect(gradeStop(0)).toBe('PERFECT')
  expect(gradeStop(-0.98)).toBe('PERFECT')
  expect(gradeStop(1.0)).toBe('PERFECT')
  expect(gradeStop(1.01)).toBe('GREAT')
  expect(gradeStop(-2.5)).toBe('GREAT')
  expect(gradeStop(2.51)).toBe('GOOD')
  expect(gradeStop(-5.0)).toBe('GOOD')
  expect(gradeStop(5.5)).toBe('OK')

  expect(formatStopTiming(0.2)).toBe('定刻')
  expect(formatStopTiming(-0.4)).toBe('定刻')
  expect(formatStopTiming(3.2)).toBe('+3 s')
  expect(formatStopTiming(-4.1)).toBe('-4 s')

  expect(
    formatStopBadge({ code: 'JY25', nameEn: 'Shinagawa', deltaM: 0.4, lateS: 0.1, grade: 'PERFECT', onTime: true, overrun: false }),
  ).toBe('PERFECT · +0.4 m · 定刻')
  expect(
    formatStopBadge({ code: 'JY26', nameEn: 'Takanawa Gateway', deltaM: -1.8, lateS: 3, grade: 'GREAT', onTime: true, overrun: false }),
  ).toBe('GREAT · -1.8 m · +3 s')

  const svc = new Service(route, profile, 3)
  svc.train.s = svc.next.s + 0.4
  svc.train.v = 0
  svc.ticks = Math.round(svc.next.arrival / 0.01)
  svc.step(-7)
  expect(svc.stopResultEvents).toBe(1)
  expect(svc.lastStopResult?.grade).toBe('PERFECT')
  const summary = svc.getRunSummary()
  expect(summary.stopsCompleted).toBe(1)
  expect(summary.totalStops).toBe(3)
  expect(summary.averageStopErrorM).toBeCloseTo(0.4, 3)
  expect(summary.overruns).toBe(0)
  expect(summary.onTimeRatePct).toBe(100)
})
