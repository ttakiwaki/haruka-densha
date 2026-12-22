import { expect, test } from 'vitest'
import { Mascon } from '../../src/input/mascon'

test('all detents are reachable and bounded, neutral and EB are direct', () => {
  const input = new Mascon()
  input.key('Space')
  expect(input.notch).toBe(-8)
  for (let i = -7; i <= 5; i++) {
    input.key('KeyW')
    expect(input.notch).toBe(i)
  }
  input.key('ArrowUp')
  expect(input.notch).toBe(5)
  input.key('KeyN')
  expect(input.notch).toBe(0)
  for (let i = 0; i < 10; i++) input.key('KeyS')
  expect(input.notch).toBe(-8)
  expect(input.key('KeyQ')).toBe(false)
})

test('gamepad detects edges, disconnects and emergency priority', () => {
  const input = new Mascon()
  const pad = (axis: number, button = -1) => ({
    axes: [0, axis],
    buttons: Array.from({length: 16}, (_, i) => ({pressed: i === button})),
  })
  input.poll(pad(0.2))
  expect(input.notch).toBe(0)
  input.poll(pad(-1))
  input.poll(pad(-1))
  expect(input.notch).toBe(1)
  input.poll(null)
  input.poll(pad(0, 12))
  expect(input.notch).toBe(2)
  input.poll(pad(0, 13))
  expect(input.notch).toBe(1)
  input.poll(pad(-1, 1))
  expect(input.notch).toBe(-8)
  input.poll(pad(0, 0))
  expect(input.notch).toBe(0)
})
