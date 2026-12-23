import { expect, test } from '@playwright/test'
import type { announcements } from '../../src/audio'
import type { sound } from '../../src/audio/sound'

declare global {
  interface Window {
    audio: AudioContext
    master: GainNode
    trigger: ReturnType<typeof announcements>
    engine: Awaited<ReturnType<typeof sound>>
  }
}

test('live worklet, hold horns, mute, 30 station scores and Japanese PA', async ({page}) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
  await page.goto('/?start=JY24')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.keyboard.down('h')
  await page.waitForFunction(() => window.audio?.state === 'running' && !!window.engine.motor)
  await page.evaluate(() => {
    window.engine.motor!.onprocessorerror = () => console.error('motor processor error')
  })
  await page.keyboard.up('h')
  await page.keyboard.press('m')
  await expect(page.locator('#mute')).toHaveText('M Unmute')
  await page.waitForFunction(() => window.master.gain.value < 0.001)
  await page.keyboard.press('m')
  await page.keyboard.down('j')
  await page.waitForTimeout(180)
  await page.keyboard.up('j')
  await page.keyboard.press('w')
  await page.waitForFunction(() => window.ride.service.train.v > 0.12)
  const peak = await page.evaluate(async () => {
    const analyser = window.audio.createAnalyser()
    window.engine.motor!.connect(analyser)
    await new Promise(resolve => setTimeout(resolve, 180))
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    window.engine.motor!.disconnect(analyser)
    return Math.max(...data)
  })
  expect(peak).toBeGreaterThan(0.0001)
  await page.keyboard.press('Space')
  await page.screenshot({path:'artifacts/phase-5-audio.png'})
  const durations = await page.evaluate(async () => {
    const results = []
    for (const {code} of window.ride.stops) {
      for (const kind of ['next','arrival','melody','platform'] as const) {
        results.push(await window.trigger(code, kind))
      }
      if (['JY01','JY02','JY03'].includes(code)) results.push(await window.trigger(code,'inner'))
    }
    return results
  })
  expect(durations).toHaveLength(123)
  expect(durations.every(d => d && d > 1 && d < 30)).toBe(true)
  // Sotomawari melody uses compressed JRE-IKST-010-02.opus (~8.89 s).
  const sotoMelody = await page.evaluate(() => window.trigger('JY24', 'melody'))
  expect(sotoMelody).toBeGreaterThan(8.5)
  expect(sotoMelody).toBeLessThan(9.3)
  expect(errors).toEqual([])
})

test('Uchimawari voices, JRE-IKST-010 Opus assets, and departure chorus gating', async ({ page }) => {
  const errors: string[] = []
  const audioStatus: Record<string, number> = {}
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', r => {
    const url = r.url()
    if (url.endsWith('.opus')) audioStatus[new URL(url).pathname] = r.status()
    if (r.status() >= 400) errors.push(`${r.status()} ${url}`)
  })
  await page.goto('/?direction=uchimawari&start=JY24')
  await expect(page.locator('#backend')).toHaveText('WebGPU')
  await page.keyboard.press('h')
  await page.waitForFunction(() => window.audio?.state === 'running' && !!window.engine.motor)
  await page.keyboard.up('h')

  // Verify both compressed Opus melody files serve with HTTP 200.
  const opusChecks = await page.evaluate(async () => {
    const [r1, r2] = await Promise.all([
      fetch('/audio/melodies/JRE-IKST-010-01.opus'),
      fetch('/audio/melodies/JRE-IKST-010-02.opus'),
    ])
    return {
      m01: r1.status,
      m01Bytes: (await r1.arrayBuffer()).byteLength,
      m02: r2.status,
      m02Bytes: (await r2.arrayBuffer()).byteLength,
    }
  })
  expect(opusChecks.m01).toBe(200)
  expect(opusChecks.m02).toBe(200)
  expect(opusChecks.m01Bytes).toBeGreaterThan(50000)
  expect(opusChecks.m01Bytes).toBeLessThan(250000)
  expect(opusChecks.m02Bytes).toBeGreaterThan(50000)
  expect(opusChecks.m02Bytes).toBeLessThan(250000)

  // Trigger all 30 stations x 4 Uchimawari cues (90 Opus voices + 30 melodies = 120).
  const durations = await page.evaluate(async () => {
    const results: number[] = []
    for (const { code } of window.ride.stops) {
      for (const kind of ['uchimawari-next', 'uchimawari-arrival', 'melody', 'uchimawari-platform'] as const) {
        results.push((await window.trigger(code, kind)) ?? 0)
      }
    }
    return results
  })
  expect(durations).toHaveLength(120)
  expect(durations.every(d => d > 1 && d < 30)).toBe(true)

  // Uchimawari melody uses compressed JRE-IKST-010-01.opus (~7.77 s).
  const uchiMelody = await page.evaluate(() => window.trigger('JY24', 'melody'))
  expect(uchiMelody).toBeGreaterThan(7.4)
  expect(uchiMelody).toBeLessThan(8.2)
  await page.evaluate(() => window.trigger.stopMelody(0.02))

  // Verify Conductor 2-chorus flow: chorus1 -> chorus2 -> closing PA -> doorclose -> ready
  const gateState = await page.evaluate(() => {
    const { departure } = window.ride.service
    const eventsBefore = departure.chorusEvents
    const closingBefore = departure.closingEvents
    const doorCloseBefore = departure.doorCloseEvents
    departure.operationMode = 'conductor'
    departure.beginStop('JY26', 1, 100)
    const duringBoarding = { locked: departure.locked, doorsOpen: departure.doorsOpen, pilotLamp: departure.pilotLamp }
    const start1 = departure.step(0.01, departure.chorusStartAt, 0, 0)
    const duringC1 = { phase: departure.phase, locked: departure.locked, chorus: departure.chorus }
    const step2 = departure.step(departure.chorusDuration, departure.chorusStartAt + departure.chorusDuration, 0, 0)
    const duringC2 = { phase: departure.phase, locked: departure.locked, pilotLamp: departure.pilotLamp, chorus: departure.chorus }
    const cannotOverride = departure.requestClose()
    const stepClose = departure.step(departure.chorusDuration, departure.chorusStartAt + 2 * departure.chorusDuration, 0, 0)
    const duringClosing = { phase: departure.phase, locked: departure.locked, pilotLamp: departure.pilotLamp }
    const stepDoorClose = departure.step(departure.closingDuration, 150, 0, 0)
    const stepUnlock = departure.step(departure.doorCloseDuration, 160, 0, 0)
    return {
      duringBoarding,
      start1,
      duringC1,
      step2,
      duringC2,
      cannotOverride,
      stepClose,
      duringClosing,
      stepDoorClose,
      stepUnlock,
      phaseAfter: departure.phase,
      pilotLampAfter: departure.pilotLamp,
      chorusEventsDelta: departure.chorusEvents - eventsBefore,
      closingEventsDelta: departure.closingEvents - closingBefore,
      doorCloseEventsDelta: departure.doorCloseEvents - doorCloseBefore,
    }
  })
  expect(gateState.duringBoarding).toEqual({ locked: true, doorsOpen: true, pilotLamp: false })
  expect(gateState.start1.startedChorus1).toBe(true)
  expect(gateState.duringC1).toMatchObject({ phase: 'chorus1', locked: true, chorus: 1 })
  expect(gateState.step2.startedChorus2).toBe(true)
  expect(gateState.duringC2).toMatchObject({ phase: 'chorus2', locked: true, pilotLamp: false, chorus: 2 })
  expect(gateState.cannotOverride).toBe(false)
  expect(gateState.stepClose.startedClosing).toBe(true)
  expect(gateState.duringClosing).toMatchObject({ phase: 'closing', locked: true, pilotLamp: false })
  expect(gateState.stepDoorClose.startedDoorClose).toBe(true)
  expect(gateState.stepUnlock.unlocked).toBe(true)
  expect(gateState.phaseAfter).toBe('ready')
  expect(gateState.pilotLampAfter).toBe(true)
  expect(gateState.chorusEventsDelta).toBe(2)
  expect(gateState.closingEventsDelta).toBe(1)
  expect(gateState.doorCloseEventsDelta).toBe(1)

  expect(Object.values(audioStatus).every(s => s === 200)).toBe(true)
  expect(Object.keys(audioStatus).length).toBeGreaterThanOrEqual(92)
  expect(errors).toEqual([])
})
