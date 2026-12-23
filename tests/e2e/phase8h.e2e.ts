import { mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Passengers } from '../../src/world/passengers'

declare global {
  interface Window {
    passengers: Passengers
    doorAudio: { open: () => number; close: () => number; closeQuiet: () => number }
    doorCoord: { openEvents: number; closeEvents: number; closeQuietEvents: number }
    feedback: { showBadge: (r: unknown) => void; showScorecard: () => void }
  }
}

const OUT = 'artifacts/phase8h'
mkdirSync(OUT, { recursive: true })

async function settle(page: import('@playwright/test').Page, frames = 22) {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let i = 0
        const tick = () => (++i >= n ? resolve() : requestAnimationFrame(tick))
        requestAnimationFrame(tick)
      }),
    frames,
  )
}

async function jumpTo(page: import('@playwright/test').Page, distExpr: string, stopAtArrival = false) {
  await page.evaluate(
    async ({ expr, arrive }) => {
      const s = window.ride.service
      const dist = expr === 'stop+0.4' ? s.next.s + 0.4 : expr === 'next-38' ? s.next.s - 38 : expr === 'next-34' ? s.next.s - 34 : Number(expr)
      const origFollow = window.world.follow.bind(window.world)
      window.world.follow = () => {}
      try {
        s.train.s = dist
        s.train.v = 0
        await window.world.sync(dist)
        if (arrive) {
          s.ticks = Math.round(s.next.arrival / 0.01)
          s.step(-7)
          window.ride.onDisplay(0)
        }
      } finally {
        window.world.follow = origFollow
      }
      window.world.follow(dist, window.camera)
    },
    { expr: distExpr, arrive: stopAtArrival },
  )
}

test('Phase 8H visuals: passengers (Golden Hour + Rainy Night umbrellas), corridor fog, stop badge, scorecard, hero', async ({
  page,
}) => {
  test.setTimeout(120000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()} ${r.url()}`)
  })

  // 1. Platform with commuters queued (Golden Hour, Sotomawari left platform JY25)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/?start=JY24&hour=17.25&weather=clear')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Boolean(window.stats?.frames > 5 && window.passengers))
  // Unlock audio so door audio coordinator runs
  await page.keyboard.press('h')
  await page.waitForFunction(() => window.audio?.state === 'running')
  await page.keyboard.up('h')

  // Jump near JY25 platform edge so commuters standing behind the yellow strip are clearly visible
  await jumpTo(page, 'next-38')
  await settle(page, 25)
  await page.screenshot({ path: `${OUT}/platform-golden-queued.png` })

  // Check peak draw calls & memory budget on station approach
  const goldenStats = await page.evaluate(() => ({
    peakCalls: window.stats.peakCalls,
    peakMB: window.stats.peakMB,
    phase: window.passengers.debugPhase,
  }))
  expect(goldenStats.peakCalls).toBeLessThan(150)
  expect(goldenStats.peakMB).toBeLessThan(500)
  expect(goldenStats.phase).toBe('waiting')

  // 2. Arrive at JY25 stop (+0.4 m PERFECT), doors open -> alighting commuters + accuracy badge
  await jumpTo(page, 'stop+0.4', true)
  await settle(page, 30)
  await expect(page.locator('#stop-badge')).toBeVisible()
  const badgeText = await page.locator('#stop-badge').textContent()
  expect(badgeText).toMatch(/PERFECT · \+0\.4 m/)
  await page.screenshot({ path: `${OUT}/stop-badge-perfect.png` })

  // 3. Rainy Night Uchimawari platform (JY25 right side) — verify commuters + umbrellas in rain
  await page.goto('/?direction=uchimawari&start=JY24&hour=21.2&weather=rain')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Boolean(window.stats?.frames > 5 && window.passengers))
  await jumpTo(page, 'next-34')
  await page.evaluate(() => {
    window.settings.clock.rain = 1
    window.settings.clock.wet = 1
  })
  await settle(page, 28)
  await page.screenshot({ path: `${OUT}/platform-rainy-night-umbrellas.png` })
  const rainStats = await page.evaluate(() => ({
    peakCalls: window.stats.peakCalls,
    peakMB: window.stats.peakMB,
  }))
  expect(rainStats.peakCalls).toBeLessThan(150)
  expect(rainStats.peakMB).toBeLessThan(500)

  // 4. Corridor vista blending smoothly into Golden Hour distance fog (Meguro -> Ebisu cutting)
  await page.goto('/?start=JY22&hour=17.2&weather=clear')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => Boolean(window.stats?.frames > 5))
  await jumpTo(page, '280')
  await settle(page, 28)
  await page.screenshot({ path: `${OUT}/corridor-fog-blend.png` })

  // 5. End-of-Run Scorecard modal opened from Esc menu
  await page.evaluate(() => {
    const s = window.ride.service
    s.stopResults.push(
      { code: 'JY23', nameEn: 'Gotanda', deltaM: 0.3, lateS: 0.2, grade: 'PERFECT', onTime: true, overrun: false },
      { code: 'JY24', nameEn: 'Ōsaki', deltaM: -1.4, lateS: 2.0, grade: 'GREAT', onTime: true, overrun: false },
    )
  })
  await page.keyboard.press('Escape')
  await expect(page.locator('#pause-menu')).toBeVisible()
  await page.click('#pause-end-run')
  await expect(page.locator('#scorecard-modal')).toBeVisible()
  await page.screenshot({ path: `${OUT}/scorecard-modal.png` })

  // 6. Refreshed title screen hero shot
  await page.goto('/')
  await expect(page.locator('#launcher')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/title-screen-hero.png` })

  expect(errors).toEqual([])
})
