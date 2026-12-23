import { expect, test } from '@playwright/test'

test('advisory default, opt-in strict D-ATC toggle, and automatic overrun teleport', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/?start=JY24')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames > 100)

  // Default mode is advisory (strictAtc: false) — cruising overspeed does not slam B7.
  const defaultStrict = await page.evaluate(() => window.ride.service.strictAtc)
  expect(defaultStrict).toBe(false)
  await expect(page.locator('#strict-atc')).not.toBeChecked()
  await page.evaluate(() => {
    const { ride } = window
    ride.service.train.v = 26
    ride.service.blockEnd = 600
    ride.input.set(5)
  })
  await page.waitForTimeout(150)
  expect(await page.evaluate(() => window.ride.service.atc.brake)).toBe(0)

  // Opt-in strict D-ATC toggle enables reactive B7 supervision & red cab indicator.
  await page.locator('#strict-atc').check()
  await expect(page.locator('#clock')).toContainText('ATC B7')
  await page.screenshot({ path: 'artifacts/manual-atc.png' })

  // Overrunning past +20 m shows OVERRUN toast and teleports back to the missed stop marker at 0 km/h.
  await page.evaluate(async () => {
    const { ride, world } = window
    ride.rate = 0
    ride.service.strictAtc = false
    ride.service.blockEnd = Infinity
    ride.input.set(5)
    ride.service.train.s = ride.service.next.s + 22
    ride.service.train.v = 12
    await world.sync(ride.service.train.s)
    ride.rate = 1
  })
  await expect(page.locator('#overrun-toast')).toBeVisible()
  await expect(page.locator('#overrun-toast')).toContainText('過走')
  const postTeleport = await page.evaluate(() => {
    const { ride } = window
    return {
      teleports: ride.service.overrunTeleports,
      waiting: ride.service.waiting,
      doorsOpen: ride.service.doorsOpen,
      v: ride.service.train.v,
      sError: Math.abs(ride.service.train.s - ride.service.next.s),
      notch: ride.input.notch,
      code: ride.service.lastOverrunCode,
    }
  })
  expect(postTeleport.teleports).toBe(1)
  expect(postTeleport.waiting).toBe(true)
  expect(postTeleport.doorsOpen).toBe(true)
  expect(postTeleport.v).toBe(0)
  expect(postTeleport.sError).toBeLessThan(0.01)
  expect(postTeleport.notch).toBe(0)
  expect(postTeleport.code).toBe('JY23')
  await page.screenshot({ path: 'artifacts/manual-overrun.png' })
  expect(errors).toEqual([])
  expect(await page.evaluate(() => window.stats.peakCalls)).toBeLessThan(150)
})
