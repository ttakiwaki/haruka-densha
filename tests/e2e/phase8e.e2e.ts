import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const OUT_DIR = 'artifacts/phase8e'

test('title screen split hero, keyboard nav, DRIVE drawer, and OSM CREDITS panel', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const errors: string[] = []
  let heroStatus = 0
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })
  page.on('response', (r) => {
    if (r.url().includes('/images/hero/yamanote.jpg')) heroStatus = r.status()
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
  })

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await expect(page.locator('#launcher')).toBeVisible()
  await page.waitForFunction(() => {
    const img = document.querySelector<HTMLImageElement>('.hero-img')
    return Boolean(img && img.complete && img.naturalWidth >= 1920)
  })
  expect(heroStatus).toBe(200)

  // Verify Haruka branding & completely static hero background (zero drift/shake)
  await expect(page).toHaveTitle('Haruka — Tokyo Rail Simulator')
  await expect(page.locator('.rail-wordmark strong')).toHaveText('Haruka')
  await expect(page.locator('.rail-wordmark span')).toHaveText('Tokyo Rail Simulator')
  const heroStyleA = await page.evaluate(() => {
    const img = document.querySelector<HTMLImageElement>('.hero-img')!
    const panel = document.querySelector<HTMLElement>('.hero-panel')!
    const csImg = getComputedStyle(img)
    const csPanel = getComputedStyle(panel)
    const rect = img.getBoundingClientRect()
    return {
      imgAnim: csImg.animationName,
      imgTransform: csImg.transform,
      panelAnim: csPanel.animationName,
      panelTransform: csPanel.transform,
      rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
    }
  })
  expect(heroStyleA.imgAnim).toBe('none')
  expect(heroStyleA.imgTransform).toBe('none')
  expect(heroStyleA.panelAnim).toBe('none')
  expect(heroStyleA.panelTransform).toBe('none')
  await page.waitForTimeout(400)
  const heroRectB = await page.evaluate(() => {
    const rect = document.querySelector<HTMLImageElement>('.hero-img')!.getBoundingClientRect()
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
  })
  expect(heroRectB).toEqual(heroStyleA.rect)

  await expect(page.locator('#rail-back')).toBeHidden()

  // Verify zero scrollbars / overflow on 100vw × 100vh split screen
  const overflow = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    sh: document.documentElement.scrollHeight,
    ih: window.innerHeight,
  }))
  expect(overflow.sw).toBeLessThanOrEqual(overflow.iw)
  expect(overflow.sh).toBeLessThanOrEqual(overflow.ih)

  // Capture 1280×720 title screen
  await page.screenshot({ path: `${OUT_DIR}/title-screen.png` })

  // Keyboard navigation check: ArrowDown highlights ROUTES, ArrowUp returns to DRIVE, Enter opens DRIVE
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#view-main .menu-item').nth(1)).toHaveClass(/is-active/)
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#view-main .menu-item').nth(0)).toHaveClass(/is-active/)
  await page.keyboard.press('Enter')
  await expect(page.locator('#view-drive')).toBeVisible()
  await expect(page.locator('#rail-back')).toBeVisible()
  await page.locator('summary').click()
  await expect(page.locator('.depart-btn')).toBeInViewport()
  await page.screenshot({ path: `${OUT_DIR}/drive-drawer.png` })

  // Escape returns to main rail; open CREDITS via quiet footer button
  await page.keyboard.press('Escape')
  await expect(page.locator('#view-main')).toBeVisible()
  await page.locator('#osm-footer-btn').click()
  await expect(page.locator('#view-credits')).toBeVisible()
  await expect(page.locator('#credits-content')).toContainText(
    'Track & building data © OpenStreetMap contributors (ODbL)',
  )
  const osmLink = page.locator('#credits-content a[href="https://www.openstreetmap.org/copyright"]')
  await expect(osmLink).toHaveAttribute('target', '_blank')
  await expect(osmLink).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.locator('#credits-content')).toBeVisible()
  await page.screenshot({ path: `${OUT_DIR}/credits-panel.png` })

  expect(errors).toEqual([])
})

test('compact in-cab telemetry HUD, station pilot-lamp banner, V/F3/Esc shortcuts', async ({ page }) => {
  test.setTimeout(120000)
  mkdirSync(OUT_DIR, { recursive: true })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
  })

  // 1. Golden Hour cruise + approach to stopping marker
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/?start=JY24&hour=17.3')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await expect(page.locator('#hud')).toBeHidden()
  await expect(page.locator('#drive-hud')).toBeVisible()
  await page.waitForFunction(() => window.stats.frames >= 100)

  // Verify no OSM watermark anywhere in the driving screen
  const bodyText = await page.locator('#drive-hud, header, #station-banner').allTextContents()
  expect(bodyText.join(' ')).not.toContain('OpenStreetMap')

  // Cruising view
  await page.evaluate(async () => {
    const { ride, world, camera } = window
    ride.rate = 0
    const s = 300
    const orig = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) orig(d, cam) }
    ride.service.train.s = s
    await world.sync(s)
    syncing = false
    world.follow = orig
    ride.service.train.v = 18.5
    ride.input.set(3)
    ride.service.ticks++
    ride.onDisplay(3)
    world.follow(s, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
  })
  await page.waitForTimeout(120)
  await expect(page.locator('#hud-speed')).toContainText('66.6')
  await expect(page.locator('#handle')).toHaveText('P3')
  await page.screenshot({ path: `${OUT_DIR}/hud-cruise-golden.png` })

  // Approach stopping marker within 200 m (precision 0.1 m + ±5 m guide)
  await page.evaluate(async () => {
    const { ride, world, camera } = window
    const s = ride.service.next.s - 22.4
    const orig = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) orig(d, cam) }
    ride.service.train.s = s
    await world.sync(s)
    syncing = false
    world.follow = orig
    ride.service.train.v = 7.2
    ride.input.set(-4)
    ride.service.ticks++
    ride.onDisplay(-4)
    world.follow(s, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
  })
  await page.waitForTimeout(120)
  await expect(page.locator('#hud-dist')).toContainText('22.4 m')
  await expect(page.locator('#hud-stop-guide')).toBeVisible()
  await page.screenshot({ path: `${OUT_DIR}/hud-approach-golden.png` })

  // Test V toggle (hide HUD) and F3 toggle (show perf stats) and Esc pause menu
  await page.keyboard.press('KeyV')
  await expect(page.locator('body')).toHaveClass(/hud-hidden/)
  await page.keyboard.press('KeyV')
  await expect(page.locator('body')).not.toHaveClass(/hud-hidden/)

  await page.keyboard.press('F3')
  await expect(page.locator('#hud')).toBeVisible()
  await page.waitForFunction(() => Number(document.getElementById('hud')?.dataset.samples) >= 2)
  await page.screenshot({ path: `${OUT_DIR}/hud-stats-f3.png` })
  await page.keyboard.press('F3')
  await expect(page.locator('#hud')).toBeHidden()

  await page.keyboard.press('Escape')
  await expect(page.locator('#pause-menu')).toBeVisible()
  await page.screenshot({ path: `${OUT_DIR}/pause-menu.png` })
  await page.keyboard.press('Escape')
  await expect(page.locator('#pause-menu')).toBeHidden()

  // Stopped at station showing wait-for-pilot-lamp banner -> ready-to-depart banner
  await page.evaluate(async () => {
    const { ride, world, camera } = window
    const s = ride.service.next.s
    const orig = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) orig(d, cam) }
    ride.service.train.s = s
    await world.sync(s)
    syncing = false
    world.follow = orig
    ride.service.train.v = 0
    ride.service.waiting = true
    ride.service.departure.beginStop(ride.service.next.code, 0, ride.service.time)
    ride.service.departure.phase = 'chorus1'
    ride.input.set(0)
    ride.service.ticks++
    ride.onDisplay(0)
    world.follow(s, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
  })
  await expect(page.locator('#station-banner')).toContainText('知らせ灯点灯をお待ちください')
  await page.screenshot({ path: `${OUT_DIR}/hud-stopped-wait.png` })

  await page.evaluate(async () => {
    const { ride } = window
    ride.service.departure.phase = 'ready'
    ride.service.ticks++
    ride.onDisplay(0)
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
  })
  await expect(page.locator('#station-banner')).toContainText('出発可')
  await expect(page.locator('#station-banner')).toHaveClass(/is-ready/)
  await page.screenshot({ path: `${OUT_DIR}/hud-stopped-ready.png` })

  const stats = await page.evaluate(() => ({
    peakCalls: window.stats.peakCalls,
    peakMB: window.stats.peakMB,
  }))
  expect(stats.peakCalls).toBeLessThan(150)
  expect(stats.peakMB).toBeLessThan(500)

  // 2. Rainy Night approach capture
  await page.goto('/?start=JY24&hour=21&weather=rain')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 100)
  await page.evaluate(async () => {
    const { ride, world, camera } = window
    ride.rate = 0
    const s = ride.service.next.s - 18.2
    const orig = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) orig(d, cam) }
    ride.service.train.s = s
    await world.sync(s)
    syncing = false
    world.follow = orig
    ride.service.train.v = 5.4
    ride.input.set(-5)
    ride.service.ticks++
    ride.onDisplay(-5)
    world.follow(s, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
  })
  await page.waitForTimeout(150)
  await expect(page.locator('#hud-stop-guide')).toBeVisible()
  await page.screenshot({ path: `${OUT_DIR}/hud-approach-rainy-night.png` })

  expect(errors).toEqual([])
})
