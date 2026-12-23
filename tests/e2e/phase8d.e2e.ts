import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const OUT_DIR = 'artifacts/phase8d'

test('3D stopping markers, cab alignment guide, and overrun teleport in both directions', async ({ page }) => {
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

  // 1. Sotomawari Golden Hour approach to Gotanda (JY23) — verify marker & stop-zone guide
  await page.goto('/?start=JY24&hour=17.43')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 105)
  const soto = await page.evaluate(async () => {
    const { ride, world, camera, stats } = window
    const { service } = ride
    const targetS = service.next.s - 18
    ride.rate = 0
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => {
      if (!syncing) origFollow(d, cam)
    }
    service.train.s = targetS
    await world.sync(targetS)
    syncing = false
    world.follow = origFollow
    service.train.v = 6
    service.ticks++
    ride.onDisplay(0)
    world.follow(targetS, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
    return {
      dist: service.next.s - service.train.s,
      peakCalls: stats.peakCalls,
      strictAtc: service.strictAtc,
    }
  })
  expect(soto.strictAtc).toBe(false)
  expect(soto.dist).toBeCloseTo(18, 0)
  expect(soto.peakCalls).toBeLessThan(150)
  await expect(page.locator('#status')).toContainText('18.0 m')
  await page.screenshot({ path: `${OUT_DIR}/sotomawari-marker-golden.png` })

  // 2. Sotomawari Rainy Night close approach (~6 m out) to check emissive readability & zero clipping
  await page.goto('/?start=JY24&hour=21&weather=rain')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 105)
  const sotoNight = await page.evaluate(async () => {
    const { ride, world, camera, stats } = window
    const { service } = ride
    const targetS = service.next.s - 10
    ride.rate = 0
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => {
      if (!syncing) origFollow(d, cam)
    }
    service.train.s = targetS
    await world.sync(targetS)
    syncing = false
    world.follow = origFollow
    service.train.v = 3.5
    service.ticks++
    ride.onDisplay(-4)
    world.follow(targetS, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
    return { peakCalls: stats.peakCalls }
  })
  expect(sotoNight.peakCalls).toBeLessThan(150)
  await page.screenshot({ path: `${OUT_DIR}/sotomawari-marker-rainy-night.png` })

  // 3. Uchimawari Golden Hour & Rainy Night approach to Shinagawa (JY25) + overrun teleport check
  await page.goto('/?direction=uchimawari&start=JY24&hour=17.43')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 105)
  const uchi = await page.evaluate(async () => {
    const { ride, world, camera, stats } = window
    const { service } = ride
    const targetS = service.next.s - 14
    ride.rate = 0
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => {
      if (!syncing) origFollow(d, cam)
    }
    service.train.s = targetS
    await world.sync(targetS)
    syncing = false
    world.follow = origFollow
    service.train.v = 5
    service.ticks++
    ride.onDisplay(0)
    world.follow(targetS, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
    return { peakCalls: stats.peakCalls, code: service.next.code }
  })
  expect(uchi.peakCalls).toBeLessThan(150)
  expect(uchi.code).toBe('JY25')
  await page.screenshot({ path: `${OUT_DIR}/uchimawari-marker-golden.png` })

  // Trigger overrun teleport in Uchimawari and verify clean snap to JY25 stop marker
  await page.evaluate(() => {
    const { ride } = window
    ride.input.set(5)
    ride.service.train.s = ride.service.next.s + 22
    ride.service.train.v = 11
    ride.rate = 1
  })
  await expect(page.locator('#overrun-toast')).toBeVisible()
  const uchiTeleport = await page.evaluate(() => ({
    teleports: window.ride.service.overrunTeleports,
    waiting: window.ride.service.waiting,
    v: window.ride.service.train.v,
    err: Math.abs(window.ride.service.train.s - window.ride.service.next.s),
    notch: window.ride.input.notch,
  }))
  expect(uchiTeleport.teleports).toBe(1)
  expect(uchiTeleport.waiting).toBe(true)
  expect(uchiTeleport.v).toBe(0)
  expect(uchiTeleport.err).toBeLessThan(0.01)
  expect(uchiTeleport.notch).toBe(0)

  // Uchimawari Rainy Night approach capture
  await page.goto('/?direction=uchimawari&start=JY24&hour=21&weather=rain')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 105)
  const uchiNight = await page.evaluate(async () => {
    const { ride, world, camera, stats } = window
    const { service } = ride
    const targetS = service.next.s - 10
    ride.rate = 0
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => {
      if (!syncing) origFollow(d, cam)
    }
    service.train.s = targetS
    await world.sync(targetS)
    syncing = false
    world.follow = origFollow
    service.train.v = 3.5
    service.ticks++
    ride.onDisplay(-4)
    world.follow(targetS, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
    return { peakCalls: stats.peakCalls }
  })
  expect(uchiNight.peakCalls).toBeLessThan(150)
  await page.screenshot({ path: `${OUT_DIR}/uchimawari-marker-rainy-night.png` })

  expect(errors).toEqual([])
})
