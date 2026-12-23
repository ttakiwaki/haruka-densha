import { test, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'

type Shot = [number, string, 'ArrowRight'?, string[]?]
const drives: [string, string, Shot[]][] = [
  [
    'JY02',
    'JY01',
    [
      [25408, 'tokyo'],
      [25465, 'marunouchi', 'ArrowRight'],
      [25532, 'tokyo-hall'],
    ],
  ],
  [
    'JY04',
    'JY03',
    [
      [23464, 'akihabara'],
      [23522, 'sobu'],
    ],
  ],
  [
    'JY19',
    'JY17',
    [
      [7396, 'yoyogi', undefined, ['docomo', 'tocho', 'meiji']],
      [8258, 'shinjuku'],
      [8346, 'concourse'],
    ],
  ],
  [
    'JY27',
    'JY26',
    [
      [30968, 'linkpillar', undefined, ['linkNorth', 'linkSouth']],
      [31378, 'gateway'],
      [31460, 'origami'],
    ],
  ],
  [
    'JY28',
    'JY27',
    [
      [29054, 'tower', 'ArrowRight', ['tower']],
      [29789, 'tamachi', 'ArrowRight', ['tower']],
    ],
  ],
]

for (const light of ['golden', 'rain']) {
  test('clockwise hero approaches at ' + light, async ({ page }) => {
    test.setTimeout(200000)
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    const runs = []
    for (const [start, end, shots] of drives) {
      await page.goto('/?start=' + start + (light === 'rain' ? '&hour=21&weather=rain' : '&hour=17.43'))
      await expect(page.locator('#backend')).toHaveText('WebGPU')
      await page.waitForFunction(() => window.stats.frames >= 105)
      await page.evaluate(async () => {
        const path = "/tests/sim/driver.ts"
        const { installRecordedDriver } = await import(path)
        installRecordedDriver(window.ride.service)
        for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
      })
      let frames = 0,
        ms = 0
      const views = []
      // Time every moving segment, excluding only stationary capture holds.
      for (const [s, name, key, sites] of [...shots, [0, 'stop'] as Shot]) {
        const leg = await page.evaluate(
          async ({ s, end }) => {
            const { ride, stats, landmarks, settings } = window
            const { service } = ride
            ride.rate = 10
            ride.input.set(5)
            const t = stats.time,
              n = stats.frames
            do {
              await new Promise(requestAnimationFrame)
              if (service.time > 500) throw Error('Missed ' + end)
            } while (s ? service.position < s : !service.waiting || service.next.code !== end)
            ride.rate = 0
            return {
              frames: stats.frames - n,
              ms: stats.time - t,
              s: service.position,
              rain: settings.clock.rain,
              visible: landmarks.root.children.filter((m) => m.visible).map((m) => m.name),
            }
          },
          { s, end },
        )
        frames += leg.frames
        ms += leg.ms
        if (!s) break
        expect(leg.rain).toBe(light === 'rain' ? 1 : 0)
        expect(leg.s).toBeLessThan(s + 15)
        for (const id of sites ?? []) expect(leg.visible).toContain(id)
        if (key) await page.keyboard.down(key)
        await page.waitForTimeout(key ? 610 : 180)
        await page.screenshot({ path: 'artifacts/phase-7-' + light + '-' + name + '.png' })
        if (key) await page.keyboard.up(key)
        await page.waitForTimeout(key ? 520 : 120)
        views.push({ name, ...leg })
      }
      const metrics = await page.evaluate(() => ({
        calls: window.stats.peakCalls,
        mb: window.stats.peakMB,
        cm: window.ride.service.scores[window.ride.service.index].cm,
        skyline: window.landmarks.root.children.length,
      }))
      runs.push({ start, end, frames, ms, fps: (1000 * frames) / ms, ...metrics, views })
    }
    writeFileSync('artifacts/phase-7-' + light + '.json', JSON.stringify({ runs, errors }, null, 2))
    console.table(runs.map(({ views, ...run }) => run))
    expect(errors).toEqual([])
    for (const run of runs) {
      expect(run.skyline).toBeLessThanOrEqual(12)
      expect(run.calls).toBeLessThan(150)
      expect(run.mb).toBeLessThan(500)
      expect(Math.abs(run.cm)).toBeLessThan(50)
      expect(run.fps, run.end).toBeGreaterThanOrEqual(55)
    }
  })
}
