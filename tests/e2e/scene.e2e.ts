import { expect, test } from '@playwright/test'

test('WebGPU renders consecutive HUD samples without errors', async ({ page }) => {
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?start=JY24')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Number(document.querySelector('#hud')?.getAttribute('data-samples')) >= 3)
  const [fps, ms, calls, triangles, memory] = (
    await page.locator('#fps, #ms, #calls, #triangles, #memory').allTextContents()
  ).map(Number)
  await page.screenshot({ path: 'artifacts/phase-3-osaki.png' })
  console.log({ fps, ms, calls, triangles, memory, errors })
  expect(errors).toEqual([])
  expect(fps).toBeGreaterThanOrEqual(55)
  expect(ms).toBeGreaterThan(0)
  expect(calls).toBeGreaterThan(1)
  expect(calls).toBeLessThan(150)
  expect(triangles).toBeGreaterThan(1)
  expect(memory).toBeGreaterThan(0)
  expect(memory).toBeLessThan(500)
})

test('keyboard, mouse and gamepad operate the live train', async ({ page }) => {
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?start=JY24')
  await expect(page.locator('#status')).toContainText('Gotanda')
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#handle')).toHaveText('P1')
  const slider = page.locator('#mascon')
  const box = (await slider.boundingBox())!
  await slider.click({ position: { x: box.width - 2, y: box.height / 2 } })
  await expect(page.locator('#handle')).toHaveText('P5')
  await expect(page.locator('#drive')).not.toHaveText(/^0\.0 km/)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ axes: [0, 1], buttons: [] }],
    })
  })
  await expect(page.locator('#handle')).toHaveText('P4')
  await page.keyboard.press('Space')
  await expect(page.locator('#handle')).toHaveText('EB')
  await expect(page.locator('#drive')).toHaveText(/^0\.0 km/)
  expect(errors).toEqual([])
})
