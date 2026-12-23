import { expect, test } from '@playwright/test'
import type { WeatherClock } from '../../src/shaders/weather'

declare global {
  interface Window {
    settings: { high: boolean; clock: WeatherClock }
  }
}

test('High renders golden hour, night and a wet platform with moving wipers', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.type() === 'warning' || m.type() === 'error') console.log(m.text().slice(0, 700))
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.stack)
  })
  page.on('requestfailed', (r) => errors.push(r.url()))
  await page.goto('/?quality=high&hour=17.22')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Number(document.getElementById('hud')?.dataset.samples) >= 3)
  await page.screenshot({ path: 'artifacts/phase-4-golden-hour.png' })
  await page.evaluate(() => {
    window.settings.clock.hour = 21.5
  })
  await page.waitForFunction(() => window.settings.clock.hour > 21 && window.stats.frames > 100)
  await page.waitForTimeout(650)
  await page.screenshot({ path: 'artifacts/phase-4-night.png' })
  await page.evaluate(() => {
    window.settings.clock.mode = 'rain'
  })
  await page.waitForFunction(() => window.settings.clock.wet >= 0.99 && window.settings.clock.sweep > 0.78)
  await page.waitForFunction(() => window.settings.clock.sweep < 0.2)
  await page.waitForFunction(() => window.settings.clock.sweep > 0.3)
  await page.screenshot({ path: 'artifacts/phase-4-rainy-night.png' })
  await page.evaluate(() => {
    window.settings.clock.mode = 'dynamic'
    window.settings.clock.speed = 60
  })
  await page.waitForFunction(() => window.settings.clock.speed === 60)
  await page.waitForFunction(() => window.settings.clock.rain < 0.85)
  await page.evaluate(() => {
    window.ride.rate = 10
  })
  for (let i = 0; i < 5; i++) await page.keyboard.press('KeyW')
  await page.waitForFunction(() => window.world.rebases > 0)
  await page.waitForFunction(() => window.ride.service.train.s > 590)
  await page.screenshot({ path: 'artifacts/phase-4-showers.png' })
  const stats = await page.evaluate(() => ({
    ...window.stats,
    fps: Number(document.querySelector('#fps')?.textContent),
  }))
  console.log({ stats, errors: errors.length })
  expect(errors).toEqual([])
  expect(stats.peakCalls).toBeLessThan(150)
  expect(stats.peakMB).toBeLessThan(500)
  expect(stats.fps).toBeGreaterThanOrEqual(55)
})

test('automatic WebGL2 fallback keeps weather controls working', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.goto('/?weather=rain&hour=18&quality=high')
  await expect(page.locator('#backend')).toHaveText('WebGL2')
  await page.waitForFunction(() => Number(document.getElementById('hud')?.dataset.samples) >= 3)
  const fallback = await page.evaluate(() => ({
    rain: window.settings.clock.rain,
    quality: (window.stats as { quality?: string }).quality,
    downgraded: (window.stats as { downgradedForWebGL2?: boolean }).downgradedForWebGL2,
  }))
  expect(fallback.rain).toBe(1)
  expect(fallback.quality).toBe('medium')
  expect(fallback.downgraded).toBe(true)
  await page.screenshot({ path: 'artifacts/phase-4-fallback.png' })
  expect(errors).toEqual([])
})
