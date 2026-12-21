import { expect, test } from 'vitest'
import { FrameMeter } from '../../src/ui/meter'

test('waits for a full half second before publishing', () => {
  const meter = new FrameMeter()
  meter.tick(100)
  meter.tick(599)
  expect(meter.samples).toBe(0)
  meter.tick(600)
  expect(meter.ms).toBe(250)
  expect(meter.fps).toBe(4)
})

test('counts intervals without dropping the boundary frame', () => {
  const meter = new FrameMeter()
  for (let i = 0; i <= 30; i++) meter.tick(500 * i / 30)
  expect(meter.fps).toBeCloseTo(60)
  for (let i = 1; i <= 60; i++) meter.tick(500 + 500 * i / 60)
  expect(meter.samples).toBe(2)
  expect(meter.fps).toBeCloseTo(120)
  expect(meter.ms).toBeCloseTo(8.333)
})
