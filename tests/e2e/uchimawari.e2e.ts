import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT_DIR = 'artifacts/phase8c'

function monitor(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
  })
  return errors
}

type ShotSpec = {
  offset: number
  label: string
  look?: 'ArrowLeft' | 'ArrowRight'
  checkSites?: string[]
  stopAfter?: boolean
}

type SegmentSpec = {
  id: string
  start: string
  stops: { code: string; shots: ShotSpec[] }[]
}

// Uchimawari runs counter-clockwise (increasing JY index):
// - Seg 1: JY24 -> JY25 -> JY26
// - Seg 2: JY01 -> JY02 -> JY03
// - Seg 3: JY17 -> JY18 -> JY19 -> JY20 (same Shinjuku-Yoyogi-Harajuku-Shibuya corridor)
const segments: SegmentSpec[] = [
  {
    id: 'seg1',
    start: 'JY24',
    stops: [
      {
        code: 'JY25',
        shots: [
          { offset: -260, label: 'seg1-jy25-approach' },
          { offset: 0, label: 'seg1-jy25-stopped', stopAfter: true },
        ],
      },
      {
        code: 'JY26',
        shots: [
          { offset: -260, label: 'seg1-jy26-approach' },
          { offset: -120, label: 'seg1-jy26-origami' },
          { offset: 0, label: 'seg1-jy26-stopped', stopAfter: true },
        ],
      },
    ],
  },
  {
    id: 'seg2',
    start: 'JY01',
    stops: [
      {
        code: 'JY02',
        shots: [
          { offset: -260, label: 'seg2-jy02-approach' },
          { offset: 0, label: 'seg2-jy02-stopped', stopAfter: true },
        ],
      },
      {
        code: 'JY03',
        shots: [
          { offset: -260, label: 'seg2-jy03-approach' },
          { offset: -120, label: 'seg2-jy03-sobu' },
          { offset: 0, label: 'seg2-jy03-stopped', stopAfter: true },
        ],
      },
    ],
  },
  {
    id: 'seg3',
    start: 'JY17',
    stops: [
      {
        code: 'JY18',
        shots: [
          { offset: -260, label: 'seg3-jy18-approach' },
          { offset: 0, label: 'seg3-jy18-stopped', stopAfter: true },
        ],
      },
      {
        code: 'JY19',
        shots: [
          { offset: -260, label: 'seg3-jy19-approach', checkSites: ['meiji'] },
          { offset: 0, label: 'seg3-jy19-stopped', stopAfter: true },
        ],
      },
      {
        code: 'JY20',
        shots: [
          { offset: -260, label: 'seg3-jy20-approach' },
          { offset: 0, label: 'seg3-jy20-stopped', stopAfter: true },
        ],
      },
    ],
  },
]

test('launcher toggles Uchimawari direction, rotated start list, map arrow, and slice precedence', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const errors = monitor(page)
  await page.goto('/')
  await page.getByRole('button', { name: /DRIVE/i }).click()
  await expect(page.locator('#direction')).toHaveValue('sotomawari')
  await expect(page.locator('#direction-kicker')).toContainText('外回り')
  await expect(page.locator('#start option')).toHaveCount(30)

  await page.locator('.seg-btn[data-dir="uchimawari"]').click()
  await expect(page.locator('#direction-kicker')).toContainText('Counter-clockwise')
  await expect(page.locator('#direction-kicker')).toContainText('内回り')
  await expect(page.locator('#direction-kicker')).toContainText('↺')
  await expect(page.locator('#preview')).toContainText('Shinagawa')
  await page.locator('summary').click()
  await expect(page.locator('#schedule li').first()).toContainText('JY25')
  await expect(page.locator('#schedule li').last()).toHaveText(/JY24.*59:00/)
  await page.screenshot({ path: `${OUT_DIR}/launcher-uchimawari.png` })

  // Verify ?slice=tokyo takes precedence over ?direction=uchimawari
  await page.goto('/?slice=tokyo&direction=uchimawari')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  const sliceMode = await page.evaluate(() => ({ mode: window.ride.mode, dir: window.ride.dir }))
  expect(sliceMode).toEqual({ mode: 'slice', dir: -1 })
  expect(errors).toEqual([])
})

for (const light of ['golden', 'rain'] as const) {
  test(`Uchimawari 3-segment verification and captures (${light})`, async ({ page }) => {
    test.setTimeout(240000)
    mkdirSync(OUT_DIR, { recursive: true })
    const errors = monitor(page)
    const report: Record<string, unknown>[] = []

    for (const seg of segments) {
      const hour = light === 'rain' ? '&hour=21&weather=rain' : '&hour=17.43'
      await page.goto(`/?direction=uchimawari&start=${seg.start}${hour}`)
      await expect(page.locator('#backend')).toHaveText('WebGPU')
      await expect(page.locator('header small')).toContainText('内回り')
      await page.waitForFunction(() => window.stats.frames >= 105)

      const modeCheck = await page.evaluate(() => ({
        mode: window.ride.mode,
        direction: window.ride.service.direction,
        hasInner: !!window.ride.inner,
      }))
      expect(modeCheck).toEqual({ mode: 'uchimawari', direction: 'uchimawari', hasInner: true })

      // Capture initial departure-ready / station view at Tokyo (JY01), Shinjuku (JY17), and Osaki (JY24)
      if (light === 'golden') {
        await page.screenshot({ path: `${OUT_DIR}/${seg.id}-${seg.start.toLowerCase()}-origin-${light}.png` })
      }

      const views: Record<string, unknown>[] = []
      let totalFrames = 0
      let totalMs = 0

      // Helper: pause loop cleanly, sync chunks BEFORE moving train (prevents
      // 'Train left loaded track'), advance ticks once so the Canvas2D LCD
      // redraws in sync with the HUD.
      async function teleport(placeS: number, idx: number, v: number, waiting: boolean, cylinder: number, code?: string) {
        return page.evaluate(
          async ({ placeS, idx, v, waiting, cylinder, code }) => {
            const { ride, world, stats, settings, landmarks, traffic, camera } = window
            const { service } = ride
            ride.rate = 0
            // Pause follow() only while teleporting across chunks so rAF and
            // main.ts's 100 ms sync interval do not race against the jump.
            const origFollow = world.follow.bind(world)
            let syncing = true
            world.follow = (d, cam) => { if (!syncing) origFollow(d, cam) }
            service.train.s = placeS
            await world.sync(placeS)
            syncing = false
            world.follow = origFollow
            service.index = idx
            service.waiting = waiting
            service.overrun = false
            service.train.v = v
            service.train.motor = 0
            service.train.cylinder = cylinder
            service.ticks++
            if (waiting && code) {
              service.departure.beginStop(code, idx, service.time, service.time + 22)
              service.departure.phase = 'chorus1'
              service.departure.chorus = 1
              service.departure.elapsed = 0.5
              ride.input.set(-4)
            } else {
              service.departure.phase = 'ready'
              service.departure.chorus = 0
              ride.input.set(0)
            }
            ride.onDisplay(ride.input.notch)
            world.follow(placeS, camera)
            traffic?.update(world.cw, 0)
            // Warm frames and measure FPS over ~60 frames when moving
            for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
            const n0 = stats.frames
            const t0 = stats.time
            if (!waiting) {
              for (let i = 0; i < 60; i++) await new Promise(requestAnimationFrame)
            }
            return {
              frames: stats.frames - n0,
              ms: stats.time - t0,
              s: service.train.s,
              rain: settings.clock.rain,
              calls: stats.peakCalls,
              mb: stats.peakMB,
              waiting: service.waiting,
              doorsOpen: service.doorsOpen,
              pilotLamp: service.pilotLamp,
              phase: service.departure.phase,
              camPos: camera.position.toArray(),
              visibleSites: landmarks.root.children.filter((m) => m.visible).map((m) => m.name),
              nextCode: service.next.code,
            }
          },
          { placeS, idx, v, waiting, cylinder, code },
        )
      }

      for (const stop of seg.stops) {
        const meta = await page.evaluate(
          ({ code }) => {
            const idx = window.ride.service.stops.findIndex((st) => st.code === code)
            const target = window.ride.service.stops[idx]
            return { idx, s: target.s, code: target.code, nameEn: target.nameEn }
          },
          { code: stop.code },
        )

        for (const shot of stop.shots) {
          if (shot.offset < 0) {
            const leg = await teleport(Math.max(0, meta.s + shot.offset), meta.idx, 16.5, false, 0.25)
            totalFrames += leg.frames
            totalMs += leg.ms
            expect(leg.rain).toBe(light === 'rain' ? 1 : 0)
            for (const site of shot.checkSites ?? []) expect(leg.visibleSites).toContain(site)
            if (shot.look) await page.keyboard.down(shot.look)
            await page.waitForTimeout(shot.look ? 520 : 120)
            await page.screenshot({ path: `${OUT_DIR}/${shot.label}-${light}.png` })
            if (shot.look) {
              await page.keyboard.up(shot.look)
              await page.waitForTimeout(420)
            }
            views.push({ label: shot.label, ...leg })
          } else {
            const stopped = await teleport(meta.s, meta.idx, 0, true, 0.85, meta.code)
            expect(stopped.doorsOpen).toBe(true)
            expect(stopped.pilotLamp).toBe(false)
            await page.waitForTimeout(120)
            await page.screenshot({ path: `${OUT_DIR}/${shot.label}-${light}.png` })
            views.push({ label: shot.label, ...stopped })
          }
        }
      }

      const finalStats = await page.evaluate(() => ({
        peakCalls: window.stats.peakCalls,
        peakMB: window.stats.peakMB,
      }))
      const fps = totalMs > 0 ? (1000 * totalFrames) / totalMs : 0
      report.push({ seg: seg.id, light, fps, ...finalStats, views })
      expect(finalStats.peakCalls, `${seg.id} ${light} calls`).toBeLessThan(150)
      expect(finalStats.peakMB, `${seg.id} ${light} MB`).toBeLessThan(500)
      expect(fps, `${seg.id} ${light} fps`).toBeGreaterThanOrEqual(55)
    }

    writeFileSync(`${OUT_DIR}/report-${light}.json`, JSON.stringify({ report, errors }, null, 2))
    console.table(report.map(({ views, ...r }) => r))
    expect(errors).toEqual([])
  })
}

test('Uchimawari opposing Sotomawari AI train, departure pilot lamp, and Tokyo Tower framing', async ({ page }) => {
  test.setTimeout(120000)
  mkdirSync(OUT_DIR, { recursive: true })
  const errors = monitor(page)

  // 1. Capture opposing Sotomawari E235 AI train passing cleanly on the outer adjacent track
  await page.goto('/?direction=uchimawari&start=JY24&hour=17.43')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 105)
  const passing = await page.evaluate(async () => {
    const { ride, world, traffic, camera } = window
    const s = 900 // open viaduct between JY24 and JY25
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) origFollow(d, cam) }
    ride.service.train.s = s
    await world.sync(s)
    syncing = false
    world.follow = origFollow
    ride.service.train.v = 18
    ride.service.ticks++
    ride.onDisplay(ride.input.notch)
    world.follow(s, camera)
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
    // Advance traffic until opposing outer train is ~22-35 m ahead of the cab
    for (let step = 0; step < 3000; step++) {
      traffic.update(world.cw, 0.25)
      const outerLine = traffic.lines[0] // outer lane when inner === true
      const mesh = outerLine.meshes[1] // front cab car
      if (!mesh.count) continue
      const a = mesh.instanceMatrix.array
      for (let k = 0; k < mesh.count; k++) {
        const dx = a[k * 16 + 12] - camera.position.x
        const dz = a[k * 16 + 14] - camera.position.z
        const d = Math.hypot(dx, dz)
        if (d > 18 && d < 32) {
          return { found: true, dist: d, lateralX: dx, lane: outerLine.run.lane, step }
        }
      }
    }
    return { found: false, dist: Infinity, lateralX: 0, lane: -1, step: 3000 }
  })
  expect(passing.found).toBe(true)
  expect(passing.lane).toBe(0)
  expect(passing.dist).toBeGreaterThan(3.2)
  await page.waitForTimeout(150)
  await page.screenshot({ path: `${OUT_DIR}/opposing-sotomawari.png` })

  // 2. Capture unlocked pilot lamp (発車可 / Chorus 2) state on cab display
  const unlocked = await page.evaluate(async () => {
    const { ride, world, camera } = window
    const { service } = ride
    const s = service.stops[1].s // JY26
    ride.rate = 0
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) origFollow(d, cam) }
    service.train.s = s
    await world.sync(s)
    syncing = false
    world.follow = origFollow
    service.index = 1
    service.waiting = true
    service.overrun = false
    service.train.v = 0
    service.departure.beginStop('JY26', 1, service.time, service.time + 22)
    service.departure.phase = 'chorus2'
    service.departure.chorus = 2
    service.departure.chorusCount = 2
    ride.input.set(0)
    service.ticks++
    ride.onDisplay(0)
    world.follow(s, camera)
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
    return { doorsOpen: service.doorsOpen, pilotLamp: service.pilotLamp, phase: service.departure.phase }
  })
  expect(unlocked).toEqual({ doorsOpen: false, pilotLamp: true, phase: 'chorus2' })
  await page.waitForTimeout(120)
  await page.screenshot({ path: `${OUT_DIR}/pilot-lamp-unlocked.png` })

  // 3. Capture Tokyo Tower framing from Uchimawari near JY27 -> JY28 approach
  await page.goto('/?direction=uchimawari&start=JY26&hour=17.43')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 105)
  const towerInfo = await page.evaluate(async () => {
    const { ride, world, landmarks, camera } = window
    // Near JY27 Tamachi -> JY28 Hamamatsucho (cw ~ 29054)
    const idx = ride.service.stops.findIndex((st) => st.code === 'JY28')
    const targetS = ride.service.stops[idx].s - 420
    ride.rate = 0
    const origFollow = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) origFollow(d, cam) }
    ride.service.train.s = targetS
    await world.sync(targetS)
    syncing = false
    world.follow = origFollow
    ride.service.index = idx
    ride.service.train.v = 18
    ride.service.ticks++
    ride.onDisplay(ride.input.notch)
    world.follow(targetS, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
    return {
      cw: world.cw,
      visible: landmarks.root.children.filter((m) => m.visible).map((m) => m.name),
    }
  })
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(550)
  await page.screenshot({ path: `${OUT_DIR}/tokyo-tower-left-golden.png` })
  await page.keyboard.up('ArrowLeft')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT_DIR}/tokyo-tower-forward-golden.png` })

  console.log({ passing, unlocked, towerInfo, errors })
  expect(errors).toEqual([])
})
