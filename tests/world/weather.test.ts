import { expect, test } from 'vitest'
import { Vector2, ShapeUtils } from 'three/webgpu'
import { WeatherClock } from '../../src/shaders/weather'
import { bevel } from '../../src/world/city'

test('sky wraps at midnight and follows accelerated service without speeding the wipers', () => {
  const clock = new WeatherClock()
  clock.hour = 23.99
  clock.speed = 60
  clock.mode = 'rain'
  clock.advance(0.1, 1)
  expect(clock.hour).toBeCloseTo(0.4 / 60)
  expect(clock.rain).toBeCloseTo(0.032)
  expect(clock.sweep).toBe(0)
})

test('showers arrive and clear, wipers finish a sweep and the surface dries later', () => {
  const clock = new WeatherClock()
  clock.mode = 'dynamic'
  let peak = 0,
    swept = false,
    drying = false
  for (let i = 0; i < 2400; i++) {
    const old = clock.rain
    clock.advance(0.1)
    expect(Math.abs(clock.rain - old)).toBeLessThan(0.033)
    peak = Math.max(peak, clock.rain)
    swept ||= clock.sweep > 0.99
    drying ||= clock.rain === 0 && clock.wet > 0.2
  }
  expect(peak).toBe(1)
  expect(swept && drying).toBe(true)
  clock.mode = 'clear'
  for (let i = 0; i < 400; i++) clock.advance(0.1)
  expect(clock.wet + clock.rain + clock.sweep).toBe(0)
})

test('beveled walls close in clockwise order and match the cap triangulation', () => {
  const ring = bevel([new Vector2(), new Vector2(10, 0), new Vector2(10, 10), new Vector2(0, 10)])
  expect(ring).toHaveLength(8)
  expect(ShapeUtils.area(ring)).toBeCloseTo(-100 + 2 * 0.29 ** 2)
  const triangles = ShapeUtils.triangulateShape(ring, [])
  let area = 0
  for (const [i, j, k] of triangles) {
    const part = ShapeUtils.area([ring[i], ring[k], ring[j]])
    expect(part).toBeLessThan(0)
    area += part
  }
  expect(area).toBeCloseTo(ShapeUtils.area(ring))
})
