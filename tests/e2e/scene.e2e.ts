import { expect, test } from '@playwright/test'

test('WebGPU renders consecutive HUD samples without errors', async ({ page }) => {
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Number(document.querySelector('#hud')?.getAttribute('data-samples')) >= 3)
  const [fps, ms, calls, triangles, memory] = (await page.locator('#hud strong').allTextContents()).map(Number)
  await page.screenshot({ path: 'artifacts/phase-0.png' })
  console.log({ fps, ms, calls, triangles, memory, errors })
  expect(errors).toEqual([])
  expect(fps).toBeGreaterThanOrEqual(60)
  expect(ms).toBeGreaterThan(0)
  expect(calls).toBeGreaterThan(1)
  expect(calls).toBeLessThan(150)
  expect(triangles).toBeGreaterThan(1)
  expect(memory).toBeGreaterThan(0)
  expect(memory).toBeLessThan(500)
})
