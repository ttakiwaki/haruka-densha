import { expect, test } from '@playwright/test'
import type { announcements } from '../../src/audio'
import type { sound } from '../../src/audio/sound'

declare global {
  interface Window {
    audio: AudioContext
    master: GainNode
    trigger: ReturnType<typeof announcements>
    engine: Awaited<ReturnType<typeof sound>>
  }
}

test('live worklet, hold horns, mute, 30 station scores and Japanese PA', async ({page}) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/?start=JY24')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.keyboard.down('h')
  await page.waitForFunction(() => window.audio?.state === 'running' && !!window.engine.motor)
  await page.evaluate(() => {
    window.engine.motor!.onprocessorerror = () => console.error('motor processor error')
  })
  await page.keyboard.up('h')
  await page.keyboard.press('m')
  await expect(page.locator('#mute')).toHaveText('M Unmute')
  await page.waitForFunction(() => window.master.gain.value < 0.001)
  await page.keyboard.press('m')
  await page.keyboard.down('j')
  await page.waitForTimeout(180)
  await page.keyboard.up('j')
  await page.keyboard.press('w')
  await page.waitForFunction(() => window.ride.service.train.v > 0.12)
  const peak = await page.evaluate(async () => {
    const analyser = window.audio.createAnalyser()
    window.engine.motor!.connect(analyser)
    await new Promise(resolve => setTimeout(resolve, 180))
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    window.engine.motor!.disconnect(analyser)
    return Math.max(...data)
  })
  expect(peak).toBeGreaterThan(0.0001)
  await page.keyboard.press('Space')
  await page.screenshot({path:'artifacts/phase-5-audio.png'})
  const durations = await page.evaluate(async () => {
    const results = []
    for (const {code} of window.ride.stops) {
      for (const kind of ['next','arrival','melody','platform'] as const) {
        results.push(await window.trigger(code, kind))
      }
      if (['JY01','JY02','JY03'].includes(code)) results.push(await window.trigger(code,'inner'))
    }
    return results
  })
  expect(durations).toHaveLength(123)
  expect(durations.every(d => d && d > 1 && d < 30)).toBe(true)
  expect(errors).toEqual([])
})
