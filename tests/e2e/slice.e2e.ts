import { expect, test } from '@playwright/test'

declare global {
  interface Window {
    ride: Awaited<ReturnType<typeof import('../../src/ui/drive').drive>>
    stats: { frames: number; time: number; peakCalls: number; peakMB: number }
    world: import('../../src/world/stream').Stream
  }
}

test('drive Tokyo → Kanda → Akihabara with D-ATC', async ({ page }) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('requestfailed', (r) => errors.push(r.url()))
  await page.goto('/?slice=tokyo')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Number(document.getElementById('hud')?.dataset.samples) >= 3)
  await page.screenshot({ path: 'artifacts/phase-3-tokyo.png' })
  const start = await page.evaluate(async () => {
    window.ride.service.strictAtc = true
    const path = "/tests/sim/driver.ts"
    const { installRecordedDriver } = await import(path)
    installRecordedDriver(window.ride.service)
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
    window.ride.rate = 10
    return {
      now: window.stats.time,
      frames: window.stats.frames,
      ids: Array.from(window.world.mounted.keys()),
    }
  })
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp')
  await page.waitForFunction(() => window.ride.service.train.s > 550)
  await page.screenshot({ path: 'artifacts/phase-3-viaduct.png' })
  await expect(page.locator('#clock')).toContainText('Depart in', { timeout: 20000 })
  await page.screenshot({ path: 'artifacts/phase-3-kanda.png' })
  await page.waitForFunction(() => window.ride.service.train.s > 1800)
  await page.screenshot({ path: 'artifacts/phase-3-approach.png' })
  await expect(page.locator('#clock')).toHaveText('Arrived', { timeout: 20000 })
  const result = await page.evaluate((start) => {
    const { service } = window.ride
    return {
      ...window.stats,
      fps: ((window.stats.frames - start.frames) * 1000) / (window.stats.time - start.now),
      ids: Array.from(window.world.mounted.keys()),
      rebases: window.world.rebases,
      codes: service.stops.map((stop) => stop.code),
      cm: service.scores.map((score) => score.cm),
      s: service.train.s,
      speed: service.train.v,
      chimes: service.atc.chimes,
    }
  }, start)
  await page.waitForTimeout(150)
  await page.screenshot({ path: 'artifacts/phase-3-akihabara.png' })
  console.log({ result, errors })
  expect(errors).toEqual([])
  expect(result.codes).toEqual(['JY02', 'JY03'])
  expect(result.cm.every((cm) => Math.abs(cm) < 50)).toBe(true)
  expect(result.s).toBeCloseTo(1995.341, 0)
  expect(result.speed).toBe(0)
  expect(result.chimes).toBeGreaterThan(0)
  expect(result.rebases).toBe(3)
  expect(result.ids).not.toContain(52)
  expect(start.ids).toContain(52)
  expect(result.peakCalls).toBeLessThan(150)
  expect(result.peakMB).toBeLessThan(500)
  expect(result.fps).toBeGreaterThanOrEqual(55)
})
