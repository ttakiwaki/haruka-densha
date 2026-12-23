import { expect, test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import type { Traffic } from '../../src/traffic'
import type { PerspectiveCamera, WebGPURenderer } from 'three/webgpu'

declare global {
  interface Window {
    landmarks: import('../../src/world/landmarks').Landmarks
    traffic: Traffic
    camera: PerspectiveCamera
    info: WebGPURenderer['info']
  }
}

function monitor(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  return errors
}

test('jump in at Takanawa Gateway with accelerated showers', async ({ page }) => {
  const errors = monitor(page)
  await page.goto('/')
  await page.getByRole('button', { name: /DRIVE/i }).click()
  await expect(page.locator('#start option')).toHaveCount(30)
  await page.locator('#start').selectOption('JY26')
  await page.locator('#departure').fill('17:30')
  await page.locator('[name=cycle]').fill('60')
  await page.locator('[name=weather]').selectOption('dynamic')
  await expect(page.locator('#preview')).toContainText('Shinagawa')
  await page.locator('summary').click()
  await expect(page.locator('#schedule li').last()).toHaveText(/JY26.*59:00/)
  await page.getByRole('button', { name: /DEPART/i }).click()
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Number(document.getElementById('hud')?.dataset.samples) >= 3)
  await page.screenshot({ path: 'artifacts/phase-6-jump.png' })
  const result = await page.evaluate(() => {
    const { service, start } = window.ride
    const { speed, mode, hour } = window.settings.clock
    return { start, speed, mode, hour, next: service.next.code, end: service.stops.at(-1)?.code }
  })
  expect(result).toMatchObject({ start: 31647.607, speed: 60, mode: 'dynamic', next: 'JY25', end: 'JY26' })
  expect(result.hour).toBeGreaterThanOrEqual(17.5)
  expect(result.hour).toBeLessThan(18)
  expect(errors).toEqual([])
})

test('Sotomawari test driver streams the entire closed loop', async ({ page }) => {
  test.setTimeout(120000)
  const errors = monitor(page)
  await page.goto('/')
  await expect(page.locator('#drive-hud')).toBeHidden()
  await page.screenshot({ path: 'artifacts/phase-6-launcher.png' })
  await page.getByRole('button', { name: /DRIVE/i }).click()
  await expect(page.locator('#start')).toHaveValue('JY24')
  await page.getByRole('button', { name: /DEPART/i }).click()
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames > 115)
  const result = await page.evaluate(async () => {
    const { ride, world, camera, stats, traffic, info } = window
    const { service } = ride

    const visited = new Set<number>()
    const seen = [0, 0, 0]
    const samples = []
    const memory = () => ({
      mb: info.memory.total / 1e6,
      attributes: info.memory.attributesSize,
      textures: info.memory.textures,
      geometries: info.memory.geometries,
    })
    // Warm the same set of resident buffers, including the rear chunk that
    // would otherwise be cold on spawn but already uploaded on return.
    async function resident() {
      const reset: (() => void)[] = []
      // Include the fixed skyline & commuter buffers that would otherwise upload
      // lazily on first station stop / six-kilometre radius entry.
      const roots = [world.root, window.landmarks.root]
      const pass = (window as unknown as { passengers?: { root: typeof world.root } }).passengers
      if (pass) roots.push(pass.root)
      for (const root of roots) root.traverse((o) => {
        const { visible, frustumCulled } = o
        reset.push(() => {
          o.visible = visible
          o.frustumCulled = frustumCulled
        })
        o.visible = true
        o.frustumCulled = false
      })
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
      for (const restore of reset) restore()
      return memory()
    }
    const baseline = await resident()
    for (let i = 0; i < 40; i++) await new Promise(requestAnimationFrame)
    let dropped = 0,
      previous = stats.time
    const stalls: number[] = []
    const eye = camera.position.clone().add(world.origin.anchor)
    let last = 0,
      maxStepError = 0,
      maxYaw = 0,
      maxChunks = 0
    const q = camera.quaternion.clone()
    const path = "/tests/sim/driver.ts"
    const { installRecordedDriver } = await import(path)
    ride.service.strictAtc = true
    installRecordedDriver(ride.service)
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
    const start = { ...stats }
    previous = stats.time
    ride.input.set(5)
    ride.rate = 80
    for (;;) {
      await new Promise(requestAnimationFrame)
      const s = service.train.s
      if (stats.time - previous > 24) {
        dropped += Math.round((stats.time - previous) / (1000 / 60)) - 1
        stalls.push(Math.round(s))
      }
      previous = stats.time
      const current = Math.floor(((s % 34500) * 70) / 34500)
      if (!world.mounted.has(current)) throw Error('Missing chunk ' + current)
      visited.add(current)
      const location = camera.position.clone().add(world.origin.anchor)
      maxStepError = Math.max(maxStepError, Math.abs(eye.distanceTo(location) - (s - last)))
      maxYaw = Math.max(maxYaw, q.angleTo(camera.quaternion))
      eye.copy(location)
      q.copy(camera.quaternion)
      last = s
      maxChunks = Math.max(maxChunks, world.mounted.size)
      for (const [i, line] of traffic.lines.entries()) {
        if (line.nearest < 150) seen[i]++
        for (const mesh of line.meshes) {
          if (mesh.count > mesh.instanceMatrix.count) throw Error('Traffic buffer overflow')
          for (let k = 0; k < mesh.count; k++) {
            const a = mesh.instanceMatrix.array
            const dx = a[k * 16 + 12] - camera.position.x,
              dz = a[k * 16 + 14] - camera.position.z
            if (!(Math.hypot(dx, dz) > 3.2)) throw Error('Cab collision or invalid pose at ' + s)
          }
        }
      }
      if (service.waiting && service.index === samples.length) {
        samples.push({ code: service.next.code, s, cm: service.scores[service.index].cm, ...memory() })
        if (samples.length === 30) break
      }
      if (service.time > 6500 || !Number.isFinite(s)) throw Error('Invalid run at ' + s)
    }
    const fps = (1000 * (stats.frames - start.frames)) / (stats.time - start.time)
    await world.sync(service.train.s)
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
    const arrival = memory()
    const final = await resident()
    return {
      ...stats,
      fps,
      dropped,
      stalls,
      baseline,
      arrival,
      final,
      seen,
      chunks: visited.size,
      maxChunks,
      maxStepError,
      maxYaw,
      rebases: world.rebases,
      last,
      speed: service.train.v,
      seconds: service.time,
      samples,
    }
  })
  await page.screenshot({ path: 'artifacts/phase-6-return.png' })
  writeFileSync('artifacts/phase-6-loop.json', JSON.stringify({ ...result, errors }, null, 2))
  const { samples, ...metrics } = result
  console.log({ metrics, errors })
  expect(errors).toEqual([])
  expect(result.chunks).toBe(70)
  expect(result.maxChunks).toBeLessThanOrEqual(5)
  expect(result.rebases).toBe(Math.floor(result.last / 500))
  expect(result.maxStepError).toBeLessThan(0.5)
  expect(result.maxYaw).toBeLessThan(0.5)
  expect(result.seen.every((n) => n > 0)).toBe(true)
  expect(new Set(samples.map((s) => s.code)).size).toBe(30)
  expect(samples.at(-1)?.code).toBe('JY24')
  expect(samples.every((s) => Math.abs(s.cm) < 50)).toBe(true)
  expect(result.last).toBeCloseTo(34500, 0)
  expect(result.speed).toBe(0)
  expect(result.peakCalls).toBeLessThan(150)
  expect(result.peakMB).toBeLessThan(500)
  expect(result.final.mb).toBeLessThan(result.baseline.mb + 1)
  expect(result.final.geometries).toBe(result.baseline.geometries)
  expect(result.final.attributes).toBe(result.baseline.attributes)
  expect(result.final.textures).toBe(result.baseline.textures)
  expect(result.fps).toBeGreaterThanOrEqual(55)
})

test('passing trains follow the shared eastern corridor', async ({ page }) => {
  const errors = monitor(page)
  await page.goto('/?start=JY30')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames > 100)
  for (let i = 0; i < 3; i++) {
    await page.evaluate((i) => {
      const { traffic, ride } = window
      const { run } = traffic.lines[i]
      const s = ride.service.position
      for (let step = 0; step < 1000; step++) {
        traffic.update(s, 0.5)
        const m = traffic.lines[i].meshes[run.dir < 0 ? 1 : 2]
        const a = m.instanceMatrix.array
        if (!m.count) continue
        const d = Math.hypot(a[12], a[14])
        if (d > (i ? 43 : 21) && d < (i ? 55 : 31)) return
      }
      throw Error('No passing train')
    }, i)
    await page.waitForTimeout(100)
    await page.screenshot({ path: 'artifacts/phase-6-traffic-' + i + '.png' })
  }
  expect(errors).toEqual([])
})

// Extended shadow and post-processing budget audit on the four-track section.
test('High stays inside draw and memory budgets around the loop', async ({ page }) => {
  test.setTimeout(120000)
  const errors = monitor(page)
  await page.goto('/?start=JY24&quality=high')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames > 135)
  const metrics = await page.evaluate(async () => {
    const { ride, stats, info } = window
    const path = "/tests/sim/driver.ts"
    const { installRecordedDriver } = await import(path)
    ride.service.strictAtc = true
    installRecordedDriver(ride.service)
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
    const start = { ...stats }
    ride.input.set(5)
    ride.rate = 80
    const stalls: number[] = []
    let last = start.time
    let peakAt = 0
    while (!ride.service.waiting || ride.service.index < 29) {
      await new Promise(requestAnimationFrame)
      if (stats.time - last > 24) stalls.push(Math.round(ride.service.train.s))
      last = stats.time
      if (info.render.drawCalls === stats.peakCalls) peakAt = ride.service.train.s
    }
    return {
      ...stats, peakAt, stalls,
      fps: (1000 * (stats.frames - start.frames)) / (stats.time - start.time),
      s: ride.service.train.s,
    }
  })
  console.log({ metrics, errors })
  expect(errors).toEqual([])
  expect(metrics.s).toBeCloseTo(34500, 0)
  expect(metrics.peakCalls).toBeLessThan(150)
  expect(metrics.peakMB).toBeLessThan(500)
  expect(metrics.fps).toBeGreaterThanOrEqual(55)
})
