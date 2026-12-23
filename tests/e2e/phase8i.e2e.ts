import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const OUT_DIR = 'artifacts/phase8i'

test('Phase 8I: grounded elevated scenery, clean UI, true pause, High preset, and One-Man vs Conductor modes', async ({
  page,
}) => {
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

  await page.setViewportSize({ width: 1280, height: 720 })

  // 1. Title screen DRIVE setup shows One-Man / Conductor toggle & Settings persists High quality
  await page.goto('/')
  await expect(page.locator('#launcher')).toBeVisible()
  await page.getByRole('button', { name: /SETTINGS/i }).click()
  await page.locator('#pref-quality').selectOption('high')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /DRIVE/i }).click()
  const conductorBtn = page.locator('.op-btn[data-op="conductor"]')
  const onemanBtn = page.locator('.op-btn[data-op="oneman"]')
  const sotoBtn = page.locator('.seg-btn[data-dir="sotomawari"]')
  const uchiBtn = page.locator('.seg-btn[data-dir="uchimawari"]')
  await expect(conductorBtn).toHaveClass(/is-selected/)
  await expect(sotoBtn).toHaveClass(/is-selected/)
  await uchiBtn.click()
  await expect(uchiBtn).toHaveClass(/is-selected/)
  await expect(conductorBtn).toHaveClass(/is-selected/)
  await onemanBtn.click()
  await expect(onemanBtn).toHaveClass(/is-selected/)
  await expect(conductorBtn).not.toHaveClass(/is-selected/)
  await expect(uchiBtn).toHaveClass(/is-selected/)
  await expect(page.locator('#operation')).toHaveValue('oneman')
  await page.screenshot({ path: `${OUT_DIR}/drive-setup-operation-toggle.png` })
  await conductorBtn.click()
  await expect(conductorBtn).toHaveClass(/is-selected/)
  await expect(onemanBtn).not.toHaveClass(/is-selected/)
  await expect(page.locator('#operation')).toHaveValue('conductor')
  await sotoBtn.click()
  await expect(sotoBtn).toHaveClass(/is-selected/)
  await expect(conductorBtn).toHaveClass(/is-selected/)

  // Launch via menu into Tokyo Station (JY01) and verify High quality actually activated!
  await page.locator('#start').selectOption('JY01')
  await page.getByRole('button', { name: /DEPART/i }).click()
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 100)

  const qualityAudit = await page.evaluate(() => ({
    quality: (window.stats as Record<string, unknown>).quality,
    requestedQuality: (window.stats as Record<string, unknown>).requestedQuality,
    shadows: (window.stats as Record<string, unknown>).shadows,
    postFx: (window.stats as Record<string, unknown>).postFx,
    range: (window.stats as Record<string, unknown>).range,
    pixelRatio: (window.stats as Record<string, unknown>).pixelRatio,
    maxDpr: (window.stats as Record<string, unknown>).maxDpr,
  }))
  expect(qualityAudit.quality).toBe('high')
  expect(qualityAudit.requestedQuality).toBe('high')
  expect(qualityAudit.shadows).toBe(true)
  expect(qualityAudit.postFx).toBe(true)
  expect(qualityAudit.range).toBe(1450)
  expect(qualityAudit.maxDpr).toBe(2)

  // Verify dev bars & shortcut link/badge are completely removed from gameplay UI
  await expect(page.locator('#conditions')).toHaveCount(0)
  await expect(page.locator('#route')).toHaveCount(0)
  await expect(page.locator('#strict-atc')).toHaveCount(0)
  await expect(page.locator('#hud')).toBeHidden()
  await expect(page.locator('header')).not.toContainText('WebGPU')
  await expect(page.locator('header')).not.toContainText('WebGL2')
  await expect(page.locator('header')).not.toContainText('Akihabara')

  // Capture Tokyo Station elevated viaduct view (zero floating/cut-off greenery slabs)
  await page.screenshot({ path: `${OUT_DIR}/tokyo-elevated-golden.png` })

  // Move to F3 overlay to verify backend & High preset readout inside debug overlay
  await page.keyboard.press('F3')
  await expect(page.locator('#hud')).toBeVisible()
  await expect(page.locator('#hud-quality')).toHaveText('high')
  await page.screenshot({ path: `${OUT_DIR}/high-quality-verified.png` })
  await page.keyboard.press('F3')

  // Also capture another elevated viaduct section (Kanda -> Akihabara -> Tokyo approach via ?slice=tokyo)
  await page.goto('/?slice=tokyo&hour=17.2')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 100)
  // Remembered High preference propagates silently into ?slice=tokyo too!
  expect(await page.evaluate(() => (window.stats as Record<string, unknown>).quality)).toBe('high')
  await page.evaluate(async () => {
    const { ride, world, camera } = window
    const orig = world.follow.bind(world)
    let syncing = true
    world.follow = (d, cam) => { if (!syncing) orig(d, cam) }
    ride.service.train.s = 900
    await world.sync(900)
    syncing = false
    world.follow = orig
    ride.service.ticks++
    ride.onDisplay(0)
    world.follow(900, camera)
    for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
  })
  await page.screenshot({ path: `${OUT_DIR}/akihabara-elevated-golden.png` })

  // Clean dark frosted-glass pilot-lamp banner + Run Summary modal overflow check
  await page.goto('/?start=JY24&hour=17.25&quality=medium')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 100)

  // Activate audio, accelerate briefly, then test TRUE PAUSE on Esc!
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(80)
  await page.keyboard.up('KeyW')
  await page.waitForFunction(() => window.ride.service.train.v > 0.4)

  await page.keyboard.press('Escape')
  await expect(page.locator('#pause-menu')).toBeVisible()
  await expect(page.locator('#pause-menu')).toContainText('Close Doors (One-Man)')
  await expect(page.locator('#pause-menu')).toContainText('D')

  const snapPaused = await page.evaluate(() => ({
    paused: (window.ride as unknown as { paused: boolean }).paused,
    time: window.ride.service.time,
    s: window.ride.service.train.s,
    v: window.ride.service.train.v,
    notch: window.ride.input.notch,
    audioState: (window as unknown as { audio?: AudioContext }).audio?.state,
  }))
  expect(snapPaused.paused).toBe(true)
  expect(snapPaused.audioState).toBe('suspended')

  // Wait and try pressing driving keys while paused — state MUST remain completely frozen!
  await page.keyboard.press('KeyW')
  await page.keyboard.press('Space')
  await page.keyboard.press('KeyD')
  await page.waitForTimeout(500)
  const snapAfterWait = await page.evaluate(() => ({
    time: window.ride.service.time,
    s: window.ride.service.train.s,
    v: window.ride.service.train.v,
    notch: window.ride.input.notch,
  }))
  expect(snapAfterWait).toEqual({
    time: snapPaused.time,
    s: snapPaused.s,
    v: snapPaused.v,
    notch: snapPaused.notch,
  })
  await page.screenshot({ path: `${OUT_DIR}/pause-menu-frozen.png` })

  // Resume cleanly
  await page.keyboard.press('Escape')
  await expect(page.locator('#pause-menu')).toBeHidden()
  await page.waitForFunction(
    (prevTime) =>
      window.ride.service.time > prevTime &&
      (window as unknown as { audio?: AudioContext }).audio?.state === 'running',
    snapPaused.time,
  )
  const resumed = await page.evaluate(() => ({
    paused: (window.ride as unknown as { paused: boolean }).paused,
    audioState: (window as unknown as { audio?: AudioContext }).audio?.state,
  }))
  expect(resumed.paused).toBe(false)
  expect(resumed.audioState).toBe('running')

  // Show waiting pilot-lamp banner (dark frosted-glass) & capture
  await page.evaluate(async () => {
    const { ride, world, camera } = window
    ride.rate = 0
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
  const bannerBg = await page.locator('#station-banner').evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(bannerBg).toContain('11, 18, 26')
  await page.screenshot({ path: `${OUT_DIR}/clean-driving-hud-waiting.png` })

  // Run Summary modal overflow assertion + capture
  await page.evaluate(() => {
    const { ride } = window
    ride.service.stopResults = [
      { code: 'JY23', nameEn: 'Gotanda', deltaM: 0.4, lateS: 0.2, grade: 'PERFECT', onTime: true, overrun: false },
      { code: 'JY22', nameEn: 'Meguro', deltaM: -1.1, lateS: 3.4, grade: 'GREAT', onTime: true, overrun: false },
    ]
    ;(window as unknown as { feedback: { showScorecard: () => void } }).feedback.showScorecard()
  })
  await expect(page.locator('#scorecard-modal')).toBeVisible()
  const bounds = await page.evaluate(() => {
    const card = document.querySelector('.scorecard-card')!.getBoundingClientRect()
    const btns = Array.from(document.querySelectorAll('.scorecard-actions .pause-btn')).map((b) =>
      b.getBoundingClientRect(),
    )
    return {
      cardLeft: card.left,
      cardRight: card.right,
      btns: btns.map((r) => ({ left: r.left, right: r.right, width: r.width })),
    }
  })
  for (const b of bounds.btns) {
    expect(b.left).toBeGreaterThanOrEqual(bounds.cardLeft + 1)
    expect(b.right).toBeLessThanOrEqual(bounds.cardRight - 1)
  }
  await page.screenshot({ path: `${OUT_DIR}/scorecard-modal.png` })

  // One-Man mode test (?operation=oneman): melody loops until D -> closing PA -> doorclose -> pilot lamp ON
  await page.goto('/?start=JY24&operation=oneman&hour=17.25&quality=medium')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.waitForFunction(() => window.stats.frames >= 100)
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
  await expect(page.locator('#station-banner')).toContainText('ワンマン停車中 · [D] 戸閉')
  await page.screenshot({ path: `${OUT_DIR}/oneman-banner-waiting.png` })
  await page.keyboard.press('KeyD')
  await expect(page.locator('#station-banner')).toContainText('ドアが閉まります')
  expect(await page.evaluate(() => window.ride.service.departure.phase)).toBe('closing')

  // Verify peak budgets
  const perf = await page.evaluate(() => ({
    peakCalls: window.stats.peakCalls,
    peakMB: window.stats.peakMB,
  }))
  expect(perf.peakCalls).toBeLessThan(150)
  expect(perf.peakMB).toBeLessThan(500)
  expect(errors).toEqual([])
})
