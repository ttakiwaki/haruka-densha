import { expect, test } from 'vitest'
import { braking, DT, EB, resistance, SERVICE, traction, Train } from '../../src/sim/train'

test('P1–P5 torque plateaus, constant power and neutral', () => {
  expect(traction(0, 0)).toBe(0)
  for (let p = 1; p <= 5; p++) {
    const force = 331500 * p / 5
    expect(traction(0, p)).toBeCloseTo(force)
    expect(traction(42 / 3.6, p)).toBeCloseTo(force)
    for (let speed = 43; speed <= 90; speed++) {
      expect(traction(speed / 3.6, p) * speed).toBeCloseTo(force * 42)
    }
  }
})

test.each([[0, 29.18], [60000, 34.49], [120000, 39.88]])('0–80 km/h with %i kg passengers', (load, seconds) => {
  const train = new Train(load)
  expect(train.mass).toBe(330000 + load)
  let ticks = 0
  while (train.v < 80 / 3.6 && ticks < 5000) {
    train.step(5)
    ticks++
    if (ticks === 150 && load === 60000) expect(train.a * 3.6).toBeCloseTo(3, 1)
  }
  expect(ticks * DT).toBeCloseTo(seconds, 1)
  for (let i = 0; i < 150; i++) train.step(0)
  expect(train.motor).toBe(0)
  expect(train.a).toBeLessThan(0)
})

test('B1–B7 and emergency stop distances from 80 km/h include cylinder lag', () => {
  const distances = [1188, 664.46, 463.26, 356.83, 291.42, 247.38, 215.87, 177.88]
  for (let b = 1; b <= 8; b++) {
    const train = new Train()
    train.v = 80 / 3.6
    expect(braking(-b) * 3.6).toBeCloseTo(b === 8 ? 5 : 0.6 * b)
    for (let i = 0; i < 12000 && train.v > 0; i++) train.step(-b)
    expect(train.v).toBe(0)
    expect(train.s).toBeCloseTo(distances[b - 1], 1)
    const stopped = train.s
    train.step(EB)
    expect(train.s).toBe(stopped)
  }
})

test('brake builds and releases gradually, interlocking power', () => {
  const t = new Train()
  t.v = 15
  t.step(-7)
  expect(t.cylinder).toBeCloseTo(1.25 * DT, 6)
  for (let i = 0; i < 300; i++) t.step(-7)
  expect(t.cylinder).toBeCloseTo(SERVICE, 2)
  for (let i = 0; i < 50; i++) t.step(5)
  expect(t.cylinder).toBeGreaterThan(0.5)
  expect(t.motor).toBe(0)
  for (let i = 0; i < 300; i++) t.step(5)
  expect(t.motor).toBeGreaterThan(0)
  expect(() => t.step(6)).toThrow()
})

test('Davis resistance, signed gradients and inverse-radius curves', () => {
  const drag = (v: number, grade = 0, radius = Infinity) => resistance(v, 390000, grade, radius)
  expect(drag(20) - drag(10)).toBeGreaterThan(drag(10) - drag(0))
  expect(drag(10, 20) - drag(10, -20)).toBeCloseTo(9.80665 * 0.04)
  expect(drag(10, 0, 300) - drag(10)).toBeCloseTo(2 * (drag(10, 0, 600) - drag(10)))
  const t = new Train()
  t.step(0, -20)
  expect(t.v).toBeGreaterThan(0)
})
