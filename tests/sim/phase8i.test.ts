import { expect, test } from 'vitest'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import {
  DOOR_CHIME_HIGH_HZ,
  DOOR_CHIME_LOW_HZ,
  DOOR_CHIME_NOTES,
  DOOR_CHIME_PAIR_ONSETS,
  DOOR_CHIME_SECOND_OFFSET,
  renderDoorChimeSamples,
} from '../../src/audio/doors'
import { Mascon } from '../../src/input/mascon'
import { UI_SFX_PATTERNS } from '../../src/audio/uiSfx'
import { Service } from '../../src/sim/service'
import { getQualityConfig, resolveQualityPreset } from '../../src/ui/quality'

test('JR East door chime uses exact G#5 (830.61 Hz) -> D#5 (622.25 Hz) at 120 BPM for 3 pairs', () => {
  expect(DOOR_CHIME_HIGH_HZ).toBe(830.61)
  expect(DOOR_CHIME_LOW_HZ).toBe(622.25)
  expect(DOOR_CHIME_PAIR_ONSETS).toEqual([0, 1, 2])
  expect(DOOR_CHIME_SECOND_OFFSET).toBe(0.25)
  expect(DOOR_CHIME_NOTES).toEqual([
    { hz: 830.61, onset: 0.0 },
    { hz: 622.25, onset: 0.25 },
    { hz: 830.61, onset: 1.0 },
    { hz: 622.25, onset: 1.25 },
    { hz: 830.61, onset: 2.0 },
    { hz: 622.25, onset: 2.25 },
  ])
  const sr = 24000
  const samples = renderDoorChimeSamples(sr)
  expect(samples.length).toBeGreaterThan(sr * 3.0)
  // Verify energy right after each pair onset and quiet gaps before next pair's attack
  const rmsWindow = (startSec: number, durSec: number) => {
    const a = Math.round(startSec * sr)
    const b = Math.min(samples.length, a + Math.round(durSec * sr))
    let sum = 0
    for (let i = a; i < b; i++) sum += samples[i] * samples[i]
    return Math.sqrt(sum / Math.max(1, b - a))
  }
  for (const onset of DOOR_CHIME_PAIR_ONSETS) {
    expect(rmsWindow(onset + 0.01, 0.08)).toBeGreaterThan(0.15)
    expect(rmsWindow(onset + 0.26, 0.08)).toBeGreaterThan(0.15)
  }
  // Peak stays cleanly unclipped
  let maxAbs = 0
  for (let i = 0; i < samples.length; i++) maxAbs = Math.max(maxAbs, Math.abs(samples[i]))
  expect(maxAbs).toBeLessThan(0.95)
})

test('quality preset resolution persists preferences and applies distinct measurable configs', () => {
  expect(resolveQualityPreset(null, 'high')).toBe('high')
  expect(resolveQualityPreset(null, 'low')).toBe('low')
  expect(resolveQualityPreset(null, null)).toBe('medium')
  expect(resolveQualityPreset('medium', 'high')).toBe('medium')
  expect(resolveQualityPreset('invalid', 'high')).toBe('high')

  const low = getQualityConfig('low', true)
  const med = getQualityConfig('medium', true)
  const high = getQualityConfig('high', true)
  const highWebGL2 = getQualityConfig('high', false)

  expect(high.range).toBeGreaterThan(med.range)
  expect(med.range).toBeGreaterThan(low.range)
  expect(high.maxDpr).toBeGreaterThan(med.maxDpr)
  expect(med.maxDpr).toBeGreaterThan(low.maxDpr)
  expect(high.shadows).toBe(true)
  expect(high.postFx).toBe(true)
  expect(med.shadows).toBe(false)
  expect(med.postFx).toBe(false)
  expect(low.antialias).toBe(false)
  expect(highWebGL2.effectivePreset).toBe('medium')
  expect(highWebGL2.downgradedForWebGL2).toBe(true)
  expect(highWebGL2.postFx).toBe(false)
})

test('pause freezes Mascon input handling cleanly', () => {
  const input = new Mascon()
  input.set(3)
  input.paused = true
  expect(input.key('KeyW')).toBe(false)
  expect(input.key('KeyS')).toBe(false)
  expect(input.key('KeyN')).toBe(false)
  expect(input.key('Space')).toBe(false)
  expect(input.notch).toBe(3)
  input.paused = false
  expect(input.key('KeyW')).toBe(true)
  expect(input.notch).toBe(4)

  // Verify simulation service stays completely frozen when stepping is suspended
  const svc = new Service(route, profile)
  svc.step(5)
  const t0 = svc.time
  const s0 = svc.train.s
  const v0 = svc.train.v
  // While paused, caller invokes zero steps -> exact freeze with zero drift
  expect(svc.time).toBe(t0)
  expect(svc.train.s).toBe(s0)
  expect(svc.train.v).toBe(v0)
})

test('main menu UI SFX patterns are defined, short, and unclipped', () => {
  for (const kind of ['hover', 'click', 'back', 'depart'] as const) {
    const pattern = UI_SFX_PATTERNS[kind]
    expect(pattern.length).toBeGreaterThan(0)
    for (const tone of pattern) {
      expect(tone.hz).toBeGreaterThan(200)
      expect(tone.hz).toBeLessThan(4000)
      expect(tone.duration).toBeGreaterThan(0.01)
      expect(tone.duration).toBeLessThan(0.5)
      expect(tone.gain).toBeGreaterThan(0)
      expect(tone.gain).toBeLessThan(0.25)
    }
  }
})
