import { expect, test } from '@playwright/test'

test('cab exposes reactive ATC and manual station overrun recovery', async ({page}) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/?start=JY24')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames > 100)
  await page.evaluate(() => {
    const {ride} = window
    ride.service.train.v = 26
    ride.service.blockEnd = 600
    ride.input.set(5)
  })
  await expect(page.locator('#clock')).toContainText('ATC B7')
  await page.screenshot({path:'artifacts/manual-atc.png'})
  await page.evaluate(async () => {
    const {ride,world} = window
    ride.rate = 0
    ride.service.blockEnd = Infinity
    ride.input.set(0)
    ride.service.train.s = ride.service.next.s + 6
    ride.service.train.v = 10
    await world.sync(ride.service.train.s)
    ride.rate = 1
  })
  await expect(page.locator('#clock')).toContainText('OVERRUN')
  expect(await page.evaluate(()=>window.ride.service.waiting)).toBe(false)
  await page.screenshot({path:'artifacts/manual-overrun.png'})
  await page.keyboard.press('Space')
  await page.evaluate(()=>{window.ride.rate=10})
  await expect(page.locator('#clock')).toContainText('R Skip station')
  await page.keyboard.press('r')
  await expect(page.locator('#status')).toContainText('Meguro')
  expect(errors).toEqual([])
  expect(await page.evaluate(()=>window.stats.peakCalls)).toBeLessThan(150)
})
