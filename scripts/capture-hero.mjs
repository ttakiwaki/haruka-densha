// Captures an in-game 1920x1080 Golden Hour 3/4 front-angle hero shot of the
// simulator's actual Yamanote E235-0 train mesh -> public/images/hero/yamanote.jpg
// Usage:
//   node scripts/capture-hero.mjs candidates   (renders multiple scenic options to artifacts/phase8e/candidates/)
//   node scripts/capture-hero.mjs [preset]     (renders final hero JPEG to public/images/hero/yamanote.jpg)
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT_PATH = resolve('public/images/hero/yamanote.jpg')
const CAND_DIR = resolve('artifacts/phase8e/candidates')
const MODE = process.argv[2] ?? 'final'
const PORT = 5183

const PRESETS = {
  // 1. Takanawa Gateway southbound (lane 1, opposite face), framed close with origami canopy behind
  'takanawa-south': {
    start: 'JY26',
    lane: 1,
    dir: -1,
    headOffset: -30,
    camDeltaS: -14.5,
    camLatDelta: -4.2,
    camY: 1.95,
    targetDeltaS: 10,
    targetLatDelta: 1.65,
    targetY: 2.15,
    fov: 38,
    hour: 17.35,
  },
  // 2. Takanawa Gateway northbound (lane 0), close heroic 3/4 from inside right so left has towers & canopy behind
  'takanawa-north': {
    start: 'JY26',
    lane: 0,
    dir: 1,
    headOffset: 45,
    camDeltaS: 14.5,
    camLatDelta: 4.1,
    camY: 1.95,
    targetDeltaS: -8,
    targetLatDelta: -1.7,
    targetY: 2.15,
    fov: 38,
    hour: 17.2,
  },
  // 3. Tokyo Station approach looking toward Marunouchi skyline canyon + waiting commuters
  'tokyo-north': {
    start: 'JY01',
    lane: 0,
    dir: 1,
    headOffset: -45,
    camDeltaS: 14.5,
    camLatDelta: 3.9,
    camY: 1.95,
    targetDeltaS: -10,
    targetLatDelta: -1.65,
    targetY: 2.15,
    fov: 38,
    hour: 17.15,
    commuters: { code: 'JY01', mode: 'outer-left' },
  },
  // 4. Harajuku / Meiji forest greenery + waiting commuters behind yellow strip + E235 nose on left
  'harajuku-green': {
    start: 'JY19',
    lane: 0,
    dir: 1,
    headOffset: -14,
    camDeltaS: 17.5,
    camLatDelta: 3.6,
    camY: 2.35,
    targetDeltaS: -14,
    targetLatDelta: -1.65,
    targetY: 2.05,
    fov: 39,
    hour: 17.22,
    commuters: { code: 'JY19', mode: 'outer-left' },
  },
  // 5. Shinjuku hero framing (high-rise canyon + golden concourse + DoCoMo clock tower)
  'shinjuku': {
    start: 'JY17',
    lane: 0,
    dir: 1,
    headOffset: 35,
    camDeltaS: 15.8,
    camLatDelta: 3.9,
    camY: 1.98,
    targetDeltaS: -10,
    targetLatDelta: -1.75,
    targetY: 2.32,
    fov: 38,
    hour: 17.36,
    commuters: { code: 'JY17', mode: 'outer-left' },
  },
  // 6. Takanawa Gateway: open viaduct side looking past E235 nose toward origami canopy, greenery & waiting commuters
  'takanawa-north': {
    start: 'JY26',
    lane: 0,
    dir: 1,
    headOffset: 10,
    camDeltaS: 13.8,
    camLatDelta: -3.25,
    camY: 2.1,
    targetDeltaS: -18,
    targetLatDelta: 0.35,
    targetY: 2.22,
    fov: 41,
    hour: 17.22,
    commuters: { code: 'JY26', mode: 'outer-right' },
  },
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

async function capturePreset(page, name, outPath) {
  const p = PRESETS[name]
  if (!p) throw new Error(`Unknown preset: ${name}`)
  const url = `http://127.0.0.1:${PORT}/?start=${p.start}&heroShot=1&hour=${p.hour}&weather=clear&quality=high`
  await page.goto(url)
  await page.waitForFunction(() => Boolean(window.__hero && window.stats?.frames > 5), {
    timeout: 60000,
  })
  await page.addStyleTag({
    content: `
      header, #conditions, #controls, #hud, #overrun-toast, footer, #drive-hud, #station-banner {
        display: none !important;
      }
      canvas#scene {
        position: fixed !important;
        inset: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
      }
    `,
  })
  await page.evaluate(async (cfg) => {
    const stop = window.ride.stops.find((s) => s.code === cfg.start)
    const head = stop.s + cfg.headOffset
    const camCwS = head + cfg.camDeltaS
    const targetCwS = head + cfg.targetDeltaS
    await window.__hero.set({
      lane: cfg.lane,
      headCwS: head,
      cars: 11,
      dir: cfg.dir,
      camCwS,
      camLat: 0,
      camY: cfg.camY,
      targetCwS,
      targetLat: 0,
      targetY: cfg.targetY,
      fov: cfg.fov,
      hour: cfg.hour,
      weather: 'clear',
      hideTraffic: true,
      commuters: cfg.commuters,
    })
    const camLaneX = window.__hero.getLaneX(camCwS, cfg.lane)
    const tgtLaneX = window.__hero.getLaneX(targetCwS, cfg.lane)
    await window.__hero.set({
      camLat: camLaneX + cfg.camLatDelta,
      targetLat: tgtLaneX + cfg.targetLatDelta,
    })
    window.ride.rate = 0
    for (let i = 0; i < 45; i++) await new Promise(requestAnimationFrame)
  }, p)
  await page.screenshot({ path: outPath, type: 'jpeg', quality: 90 })
}

const server = spawn(
  'npx',
  ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--bypass-lock'],
  { stdio: 'pipe' },
)

try {
  await waitForServer(`http://127.0.0.1:${PORT}/`)
  const browser = await chromium.launch({ channel: 'chromium' })
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })

  if (MODE === 'candidates') {
    mkdirSync(CAND_DIR, { recursive: true })
    for (const name of Object.keys(PRESETS)) {
      const target = resolve(CAND_DIR, `${name}.jpg`)
      await capturePreset(page, name, target)
      console.log(`Captured candidate: ${target}`)
    }
  } else {
    const presetName = MODE === 'final' ? 'takanawa-north' : MODE
    mkdirSync(resolve('public/images/hero'), { recursive: true })
    await capturePreset(page, presetName, OUT_PATH)
    console.log(`Captured final hero: ${OUT_PATH} (preset=${presetName})`)
  }
  await browser.close()
  if (errors.length) console.warn('Browser errors:', errors)
} finally {
  server.kill('SIGTERM')
}
