import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import route from '../../public/route/stations.json'
import profile from '../../public/route/profile.json'
import innerRoute from '../../public/route/uchimawari.json'
import lines from '../../data/announcements.json'
import voiceManifest from '../../public/audio/voices/manifest.json'
import { installTestDriver } from '../sim/driver'
import { Service } from '../../src/sim/service'
import { tokyoSlice, uchimawari } from '../../src/sim/slice'
import { parseUchimawariRoute } from '../../src/route/uchimawari'
import { Cues } from '../../src/audio/cues'
import { Inverter, effortAt, electricalHz, environment, flange, joints } from '../../src/audio/model'
import { DEFAULT_MELODIES, fallbackScoreFor, melodyFor, melodyUrl, scores } from '../../src/audio/melodies'

test('four axle crossings per joint, invariant to step boundaries', () => {
  const hits: number[] = []
  for (let i = 0; i < 50; i++) joints(i, i+1, f => hits.push(i+f))
  expect(hits).toEqual([2,4.1,15.8,17.9,27,29.1,40.8,42.9])
})

test('speed, signed slip, low speed regen fade and bounded PWM output', () => {
  expect(effortAt(0, 0, 1)).toBe(0)
  expect(effortAt(12, 0, 1)).toBeLessThan(0)
  expect(electricalHz(10, 1)).toBeGreaterThan(electricalHz(10, -1))
  expect(electricalHz(20, 0)).toBeCloseTo(2 * electricalHz(10, 0))
  const samples = new Float32Array(24000)
  function rms(speed: number, load: number) {
    new Inverter().render(samples, 48000, speed, load)
    expect(samples.every(v => Math.abs(v) < 0.4)).toBe(true)
    return Math.sqrt(samples.reduce((sum,x) => sum + x*x, 0) / samples.length)
  }
  expect(rms(0,1)).toBe(0)
  expect(rms(20,1)).toBeGreaterThan(10 * rms(20,0))
  expect(rms(12,-1)).toBeGreaterThan(0.02)
})

test('acoustic classification and flange thresholds', () => {
  expect(environment({bridge:'viaduct'})).toBe('viaduct')
  expect(environment({bridge:'yes'})).toBe('bridge')
  expect(environment({covered:'yes'})).toBe('wall')
  expect(environment({tunnel:'building_passage'})).toBe('tunnel')
  expect(environment({cutting:'yes'})).toBe('tunnel')
  expect(flange(0, 0.01)).toBe(0)
  expect(flange(20, 0.001)).toBe(0)
  expect(flange(12, 0.005)).toBe(1)
})

test('Japanese speech, side consistency and direction-scoped JRE-IKST-010 Opus manifest across all 30 stations', () => {
  expect(Object.keys(lines)).toHaveLength(30)
  // Phase 8H: all 30 Sotomawari stops resolve to JRE-IKST-010-02.opus and all
  // 30 Uchimawari stops resolve to JRE-IKST-010-01.opus. Uncompressed WAVs removed.
  expect(existsSync('public/audio/melodies/JRE-IKST-010-01.opus')).toBe(true)
  expect(existsSync('public/audio/melodies/JRE-IKST-010-02.opus')).toBe(true)
  expect(existsSync('public/audio/melodies/JRE-IKST-010-01.wav')).toBe(false)
  expect(existsSync('public/audio/melodies/JRE-IKST-010-02.wav')).toBe(false)
  for (const {code,name} of route.stations) {
    const row = lines[code as keyof typeof lines]
    expect(row.next).toContain('次は、'+name)
    expect(row.arrival).toContain('まもなく、'+name)
    expect(row.next).toContain(row.arrival.slice(-9))
    for (const text of Object.values(row)) expect(text).not.toMatch(/[a-z0-9]/i)
    expect(melodyFor(code, 'sotomawari')).toBe('JRE-IKST-010-02')
    expect(melodyUrl(code, 'sotomawari')).toBe('/audio/melodies/JRE-IKST-010-02.opus')
    expect(melodyFor(code, 'uchimawari')).toBe('JRE-IKST-010-01')
    expect(melodyUrl(code, 'uchimawari')).toBe('/audio/melodies/JRE-IKST-010-01.opus')
    expect(scores[fallbackScoreFor(code)]).toBeDefined()
  }
  expect(DEFAULT_MELODIES.uchimawari.src).toBe('/audio/melodies/JRE-IKST-010-01.opus')
  expect(DEFAULT_MELODIES.sotomawari.src).toBe('/audio/melodies/JRE-IKST-010-02.opus')
  expect(new Set(route.stations.map(s => melodyFor(s.code, 'sotomawari')))).toEqual(new Set(['JRE-IKST-010-02']))
  expect(new Set(route.stations.map(s => melodyFor(s.code, 'uchimawari')))).toEqual(new Set(['JRE-IKST-010-01']))

  // 1-line optional per-station + per-direction overrides take precedence.
  const custom = {
    JY26: {
      sotomawari: '/audio/melodies/JY26-outer.opus',
      uchimawari: '/audio/melodies/JY26-inner.opus',
    },
  }
  expect(melodyFor('JY26', 'sotomawari', custom)).toBe('JY26-outer')
  expect(melodyUrl('JY26', 'sotomawari', custom)).toBe('/audio/melodies/JY26-outer.opus')
  expect(melodyFor('JY26', 'uchimawari', custom)).toBe('JY26-inner')
  expect(melodyUrl('JY26', 'uchimawari', custom)).toBe('/audio/melodies/JY26-inner.opus')
  expect(melodyUrl('JY25', 'sotomawari', custom)).toBe('/audio/melodies/JRE-IKST-010-02.opus')
  expect(melodyUrl('JY25', 'uchimawari', custom)).toBe('/audio/melodies/JRE-IKST-010-01.opus')
})

test.each([false,true])('strictly sequenced cues with zero melody/PA overlap, inner=%s', inner => {
  const run = inner ? tokyoSlice(route, profile).service : new Service(route,profile)
  installTestDriver(run)
  const events: string[] = []
  const cues = new Cues(inner, (code,kind) => {
    // Platform closing PA must NEVER fire while Chorus 1 or Chorus 2 is playing.
    if (kind === 'platform' || kind === 'inner' || kind === 'uchimawari-platform') {
      expect(run.departure.phase).not.toBe('chorus1')
      expect(run.departure.phase).not.toBe('chorus2')
    }
    events.push(code+'-'+kind)
  })
  cues.update(run,0)
  cues.update(run,11)
  for (let i = 0; i < 650000; i++) {
    run.step(5)
    if (i % 4 === 0) cues.update(run,11+run.time)
    if (run.waiting && run.index === run.stops.length-1) break
  }
  expect(events).toEqual(run.stops.flatMap(({code}, i) => {
    const prev = run.route.stations[i].code
    // 1-chorus stops play solo closing PA after Chorus 1; 2-chorus stops skip closing PA.
    const isOneChorus = i === 0 || (Number.parseInt(prev.replace(/\D/g, ''), 10) % 2 !== 0)
    return isOneChorus
      ? [prev+'-melody',prev+(inner?'-inner':'-platform'),code+'-next',code+'-arrival']
      : [prev+'-melody',code+'-next',code+'-arrival']
  }))
})

test('all 30 Uchimawari stations have Japanese-only scripts, verified door sides and cached voice clips', () => {
  const parsed = parseUchimawariRoute(innerRoute)
  const manifest = voiceManifest as Record<string, string>
  for (const station of parsed.stations) {
    const row = lines[station.code as keyof typeof lines] as Record<string, string>
    const expectedSide = station.platformSide === 'right' ? '右側' : '左側'
    expect(row['uchimawari-next']).toContain('次は、' + station.name)
    expect(row['uchimawari-next']).toContain('お出口は' + expectedSide + 'です。')
    expect(row['uchimawari-arrival']).toContain('まもなく、' + station.name)
    expect(row['uchimawari-arrival']).toContain('お出口は' + expectedSide + 'です。')
    expect(row['uchimawari-platform']).toContain('番線、ドアが閉まります。ご注意ください。')
    for (const kind of ['uchimawari-next', 'uchimawari-arrival', 'uchimawari-platform'] as const) {
      expect(row[kind]).not.toMatch(/[a-z0-9]/i)
      const key = station.code + '-' + kind
      expect(manifest[key], key).toMatch(/^[0-9a-f]{64}$/)
      expect(existsSync('public/audio/voices/' + key + '.opus'), key).toBe(true)
    }
  }
  // Existing Sotomawari + slice inner clips remain intact.
  expect(Object.keys(manifest)).toHaveLength(183)
})

test('Cues routes Uchimawari mode to uchimawari-* keys with zero overlap on 1-chorus stop', () => {
  const { service } = uchimawari(parseUchimawariRoute(innerRoute), 'JY24')
  // JY25 is a 1-chorus stop (25 % 2 === 1): Chorus 1 finishes -> solo closing PA -> unlock.
  const events: string[] = []
  const cues = new Cues(false, (code, kind) => {
    if (kind === 'uchimawari-platform' && code !== 'JY24') {
      expect(service.departure.phase).toBe('closing')
    }
    events.push(code + ':' + kind)
  }, true)
  cues.update(service, 0)
  cues.update(service, 11)
  service.train.s = 30
  cues.update(service, 15)
  service.train.s = service.next.s - 200
  cues.update(service, 40)
  service.train.s = service.next.s
  service.train.v = 0
  service.ticks = Math.round(service.next.arrival / 0.01)
  service.step(-7)
  // Advance until Chorus 1 starts, verify PA does NOT fire during Chorus 1.
  while (service.waiting && service.departure.phase !== 'chorus1') service.step(0)
  cues.update(service, service.time)
  expect(events).toEqual([
    'JY24:melody',
    'JY24:uchimawari-platform',
    'JY25:uchimawari-next',
    'JY25:uchimawari-arrival',
    'JY25:melody',
  ])
  // Advance until Chorus 1 completes and transitions into 'closing'.
  while (service.waiting && service.departure.phase !== 'closing') service.step(0)
  cues.update(service, service.time)
  expect(events).toEqual([
    'JY24:melody',
    'JY24:uchimawari-platform',
    'JY25:uchimawari-next',
    'JY25:uchimawari-arrival',
    'JY25:melody',
    'JY25:uchimawari-platform',
  ])
})
