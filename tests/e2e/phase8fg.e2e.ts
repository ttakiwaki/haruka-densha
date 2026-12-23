import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'artifacts/phase8fg'
mkdirSync(OUT, { recursive: true })

type Condition = 'golden' | 'rain'

interface Shot {
  name: string
  url: string
  // Relative CW chainage (s in Sotomawari) or Uchimawari service distance (u)
  placeCw?: number
  placeStopCode?: string
  offsetM?: number
  waitMs?: number
  hideCab?: boolean
}

async function waitReady(page: Page) {
  await page.waitForFunction(() => {
    const w = window as unknown as {
      ride?: { service: { route: { stations: { code: string; s: number }[] } } }
      world?: { mounted: Map<number, unknown> }
      info?: { render: { drawCalls: number } }
    }
    return Boolean(w.ride && w.world && w.world.mounted.size >= 3 && w.info)
  }, { timeout: 25000 })
}

async function placeAndSnap(
  page: Page,
  shot: Shot,
  cond: Condition,
  report: Record<string, unknown>[],
) {
  const sep = shot.url.includes('?') ? '&' : '?'
  const qs = cond === 'golden' ? 'hour=17.15&weather=clear' : 'hour=21.5&weather=rain'
  await page.goto(`${shot.url}${sep}${qs}`, { waitUntil: 'domcontentloaded' })
  await waitReady(page)

  // Pause physics & position train cleanly on the exact target location/station stop.
  const metrics = await page.evaluate(async (s) => {
    const w = window as unknown as {
      ride: {
        start: number
        dir: number
        mode: string
        inner?: { stations: { code: string; s: number }[] }
        service: {
          train: { s: number; v: number }
          ticks: number
          index: number
          waiting: boolean
          next: { code: string; s: number }
          route: { stations: { code: string; s: number }[] }
        }
        input: { set: (n: number) => void }
        onDisplay: (n: number) => void
      }
      world: {
        sync: (d: number) => Promise<void>
        follow: (d: number, cam: unknown) => void
        mounted: Map<number, unknown>
      }
      camera: unknown
      info: { render: { drawCalls: number; triangles: number }; memory: { total: number } }
      stats: { peakCalls: number; peakMB: number; frames: number }
      settings: { clock: { hour: number; rain: number; wet: number; mode: string } }
    }
    if (s.cond === 'rain') {
      w.settings.clock.mode = 'rain'
      w.settings.clock.rain = 1
      w.settings.clock.wet = 1
    } else {
      w.settings.clock.mode = 'clear'
      w.settings.clock.rain = 0
      w.settings.clock.wet = 0
    }
    w.ride.input.set(0)
    w.ride.service.train.v = 0
    let targetDist = 0
    if (s.placeStopCode) {
      const idx = w.ride.service.route.stations.findIndex((st) => st.code === s.placeStopCode)
      if (idx >= 0) {
        w.ride.service.index = idx
        w.ride.service.waiting = !(s.offsetM)
        targetDist = w.ride.service.route.stations[idx].s + (s.offsetM ?? 0)
      }
    } else if (s.placeCw !== undefined) {
      targetDist = ((s.placeCw - w.ride.start) % 34500 + 34500) % 34500
    }
    w.ride.service.train.s = targetDist
    await w.world.sync(targetDist)
    w.world.follow(targetDist, w.camera)
    w.ride.service.ticks++
    w.ride.onDisplay(0)
    // Wait several frames so shaders, shadows, and HUD settle.
    for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
    return {
      mounted: w.world.mounted.size,
      calls: w.info.render.drawCalls,
      tris: w.info.render.triangles,
      mb: Number((w.info.memory.total / 1e6).toFixed(2)),
      peakCalls: w.stats.peakCalls,
      peakMB: Number(w.stats.peakMB.toFixed(2)),
    }
  }, { ...shot, cond })

  await page.waitForTimeout(shot.waitMs ?? 350)
  const file = `${OUT}/${shot.name}-${cond}.png`
  await page.screenshot({ path: file })
  report.push({ shot: shot.name, cond, file, ...metrics })
  expect(metrics.calls, `${shot.name}-${cond} draw calls`).toBeLessThan(150)
  expect(metrics.mb, `${shot.name}-${cond} VRAM MB`).toBeLessThan(500)
}

const SHOTS: Shot[] = [
  // 1. Harajuku -> Yoyogi (Meiji Jingu / Yoyogi Park dense greenery)
  { name: '01-harajuku-yoyogi', url: '/?start=JY19', placeCw: 6680 },
  // 2. Ueno -> Nippori (Ueno Park forested bluff & retaining walls, Uchimawari view)
  { name: '02-ueno-nippori', url: '/?direction=uchimawari&start=JY05', placeCw: 21520 },
  // 3. Gotanda -> Meguro -> Ebisu (Meguro River bridge & green sloped cutting)
  { name: '03-meguro-river-cut', url: '/?start=JY24', placeCw: 560 },
  // 4. Shinagawa -> Takanawa Gateway (open rail yard clearance, no misplaced buildings)
  { name: '04-shinagawa-yard', url: '/?start=JY26', placeCw: 31720 },
  // 5a. Previously missing Uchimawari side-platform station stopped: JY19 Harajuku
  { name: '05a-uchi-jy19-harajuku', url: '/?direction=uchimawari&start=JY19', placeStopCode: 'JY19' },
  // 5b. Previously missing Uchimawari side-platform station stopped: JY05 Ueno (hall pier check!)
  { name: '05b-uchi-jy05-ueno', url: '/?direction=uchimawari&start=JY05', placeStopCode: 'JY05' },
  // 5c. Previously missing Uchimawari side-platform station stopped: JY25 Shinagawa
  { name: '05c-uchi-jy25-shinagawa', url: '/?direction=uchimawari&start=JY25', placeStopCode: 'JY25' },
  // 5d. Uchimawari approach to JY05 Ueno (verifying hall pier clear of signboard + props + 11 stop board)
  { name: '05d-uchi-jy05-approach', url: '/?direction=uchimawari&start=JY04', placeStopCode: 'JY05', offsetM: -55 },
  // 6. Road overpass / Shuto Expressway Route 2 crossing (clean clearance above catenary)
  { name: '06-shuto-expressway', url: '/?start=JY23', placeCw: 1215 },
  // Bonus: 2nd Shuto Expressway Route 5 overpass after Ikebukuro
  { name: '07-ikebukuro-overpass', url: '/?start=JY13', placeCw: 13935 },
]

test.describe('Phase 8F + 8G verification and screenshot capture', () => {
  test.setTimeout(240000)

  for (const cond of ['golden', 'rain'] as const) {
    test(`capture and verify all ${cond} scenes`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
      const page = await context.newPage()
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      const networkErrors: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text())
      })
      page.on('pageerror', (e) => pageErrors.push(String(e)))
      page.on('response', (r) => {
        if (r.status() >= 400) networkErrors.push(`${r.status()} ${r.url()}`)
      })

      const report: Record<string, unknown>[] = []
      for (const shot of SHOTS) {
        if (shot.name === '02-ueno-nippori') {
          await placeAndSnap(page, { ...shot, url: '/?start=JY06', placeCw: 21520 }, cond, report)
        } else if (shot.name === '05d-uchi-jy05-approach') {
          await placeAndSnap(page, shot, cond, report)
        } else {
          await placeAndSnap(page, shot, cond, report)
        }
      }
      writeFileSync(`${OUT}/report-${cond}.json`, JSON.stringify(report, null, 2) + '\n')
      await context.close()
      expect(consoleErrors, 'console errors').toEqual([])
      expect(pageErrors, 'page errors').toEqual([])
      expect(networkErrors, 'network errors').toEqual([])
    })
  }
})
