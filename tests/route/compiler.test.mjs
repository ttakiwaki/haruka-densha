import { expect, test } from 'vitest'
import { readFileSync, readdirSync, mkdtempSync, symlinkSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { validate } from '../../scripts/validate.mjs'
import { loadSource } from '../../scripts/source.mjs'
import { corridor, project, distance } from '../../scripts/geo.mjs'
import { ordered } from '../../scripts/loop.mjs'

const root = 'public/route'
const files = readdirSync(root + '/chunks')
  .filter((f) => f.endsWith('.json'))
  .sort()
const chunks = files.map((f) => JSON.parse(readFileSync(root + '/chunks/' + f)))
const meta = JSON.parse(readFileSync(root + '/stations.json'))
const source = await loadSource({ offline: true })
const tracks = new Map(source.tracks.map((w) => [w.id, w]))
const path = chunks.flatMap((c) => c.track.slice(0, -1).map((p) => [p.x, -p.z]))
const nearest = corridor([...path, path[0]], 310)

test('70 contiguous chunks close with matching tangents, finite grades and bounded curvature', () => {
  expect(files).toEqual(
    Array.from({ length: 70 }, (_, i) => 'chunk_' + String(i).padStart(2, '0') + '.json'),
  )
  const report = validate(meta, chunks)
  expect(Math.abs(report.splineLength - 34500)).toBeLessThan(0.1)
  expect(report.maxTurn).toBeLessThan(2.5)
  expect(report.maxGrade).toBeLessThan(40)
})

test('both OSM rings connect, all source stops match and the spline follows mapped nodes', () => {
  expect(meta.relations).toEqual([1972920, 1972960])
  for (const [i, line] of source.lines.entries()) {
    const ring = ordered(line, tracks)
    expect(line.stops).toHaveLength(30)
    for (const stop of line.stops) {
      expect(ring.some((p) => p.id === stop.id)).toBe(true)
      const station = meta.stations.find((s) => s.code === stop.tags.ref)
      expect(station[i ? 'innerNode' : 'node']).toBe(stop.id)
      expect(station[i ? 'innerLL' : 'll']).toEqual(stop.ll)
    }
    if (!i) {
      const raw = ring.reduce((s, p, j) => s + distance(p.xy, ring.at(j - 1).xy), 0)
      expect(raw).toBeCloseTo(meta.rawLength, 5)
      expect(
        Math.max(
          ...ring.map((p) => nearest(p.xy.map((v, k) => (v - meta.origin[k]) * meta.scale)).distance),
        ),
      ).toBeLessThan(3)
    }
  }
  expect(meta.stations[0].name).toBe('大崎')
  expect(meta.stations.find((s) => s.code === 'JY01').name).toBe('東京')
  expect(meta.stations.find((s) => s.code === 'JY26').name).toBe('高輪ゲートウェイ')
})

test('parallel tracks retain OSM tags, opposing line, structures and 300 m limit', () => {
  const rails = chunks.flatMap((c) => c.rails)
  expect(new Set(rails.filter((r) => r.inner).map((r) => r.id))).toEqual(new Set(source.lines[1].ways))
  for (const name of ['京浜東北線', '東海道新幹線', '東北新幹線'])
    expect(rails.some((r) => r.tags.name === name)).toBe(true)
  for (const key of ['bridge', 'tunnel', 'layer', 'embankment', 'cutting'])
    expect(chunks.some((c) => c.structures.some((w) => w.tags[key]))).toBe(true)
  expect(rails.some((r) => r.tags.incline)).toBe(true)
  for (const r of rails) {
    if (r.points.some(([x, z]) => nearest([x, -z]).distance > 300.01))
      throw Error('Rail outside buffer ' + r.id)
  }
})

test('building rings match OSM vertices and intersect the corridor, including multipolygons', () => {
  const buildings = chunks.flatMap((c) => c.buildings)
  const originals = new Map(source.buildings.map((b) => [b.id, b]))
  expect(buildings.length).toBeGreaterThan(30000)
  expect(buildings.some((b) => b.inner.length)).toBe(true)
  for (const b of buildings) {
    const original = originals.get(b.id)
    let min = Infinity
    for (const [i, ring] of b.outer.entries())
      for (const [j, [x, z]] of ring.entries()) {
        const p = project(original.outer[i][j]).map((v, k) => (v - meta.origin[k]) * meta.scale)
        if (distance([x, -z], p) > 0.001) throw Error('Moved vertex ' + b.id)
        min = Math.min(min, nearest([x, -z]).distance)
      }
    // Check long edge crossings when no corner is inside.
    if (min > 300)
      for (const ring of b.outer)
        for (let i = 1; i < ring.length; i++) {
          const [x, z] = ring[i - 1],
            [u, v] = ring[i]
          const n = Math.ceil(distance(ring[i - 1], ring[i]) * 100)
          for (let j = 1; j < n && min > 300.01; j++)
            min = Math.min(min, nearest([x + ((u - x) * j) / n, -z - ((v - z) * j) / n]).distance)
        }
    if (min > 300.01) throw Error('Building outside buffer ' + b.id)
  }
})

test('rejects disconnected ways, broken wrap, NaNs and sharp turns', () => {
  const line = source.lines[0]
  expect(() => ordered({ ...line, ways: line.ways.slice(1) }, tracks)).toThrow(/Open/)
  const copy = chunks.slice()
  copy[0] = structuredClone(chunks[0])
  const p = copy[0].track[45]
  const x = p.x
  p.x = NaN
  expect(() => validate(meta, copy)).toThrow()
  p.x = x + 20
  expect(() => validate(meta, copy)).toThrow(/kink/i)
  p.x = x
  copy[0].before.x += 1
  expect(() => validate(meta, copy)).toThrow(/Seam/)
})

test('offline snapshot alone reproduces every output byte without downloading', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'yamanote-'))
  try {
    symlinkSync(resolve('data'), join(cwd, 'data'), 'dir')
    execFileSync(process.execPath, [resolve('scripts/compile-route.mjs'), '--offline'], {
      cwd,
      env: { ...process.env, PATH: '' },
    })
    for (const file of ['stations.json', 'profile.json', 'uchimawari.json', ...files.map((f) => 'chunks/' + f)]) {
      const path = join(root, file)
      expect(readFileSync(path).equals(readFileSync(join(cwd, path))), file).toBe(true)
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}, 20000)

test('landmarks use the rail projection and have exclusive ground footprints', () => {
  const excluded = new Set(meta.spanningBuildings)
  const sites = meta.landmarks.filter(s => s.radius)
  expect(sites.length).toBe(8)
  for (const site of sites) {
    const [east,north] = project(site.ll)
    expect(site.x).toBeCloseTo((east - meta.origin[0]) * meta.scale, 3)
    expect(site.z).toBeCloseTo(-(north - meta.origin[1]) * meta.scale, 3)
    expect(Math.min(...path.map(([x,n])=>Math.hypot(site.x-x,site.z+n)))).toBeGreaterThan(site.radius+25)
  }
  let collisions = 0
  for (const {buildings} of chunks) for (const building of buildings) for (const ring of building.outer) {
    const xs = ring.map(p=>p[0]), zs = ring.map(p=>p[1])
    const left = Math.min(...xs), right = Math.max(...xs), front = Math.min(...zs), back = Math.max(...zs)
    for (const {x,z,radius} of sites) {
      if (Math.hypot(Math.max(0,left-x,x-right),Math.max(0,front-z,z-back)) >= radius) continue
      collisions++
      expect(excluded.has(building.id),building.id).toBe(true)
    }
  }
  expect(collisions).toBeGreaterThan(0)
})
