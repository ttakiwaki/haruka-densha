import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three/webgpu'
import route from '../../public/route/stations.json'
import data from '../../public/route/platforms.json'
import { Builder } from '../../src/world/batch'
import { buildEnvironment } from '../../src/world/environment'
import { Lanes, height, bullet } from '../../src/world/lanes'
import { sample, type Chunk, type Platforms } from '../../src/world/route'
import { stations } from '../../src/world/stations'
import { track } from '../../src/world/track'

const platforms = data as Platforms

// Project each static box onto the local right/up/forward axes of the vehicle
// envelope at sub-metre intervals. Include the entire body, not just the camera.
test('no scenery fouls the swept track envelopes in all 70 chunks', () => {
  let sections = 0
  for (let id = 0; id < 70; id++) {
    const chunk: Chunk = JSON.parse(
      readFileSync('public/route/chunks/chunk_' + String(id).padStart(2, '0') + '.json', 'utf8'),
    )
    const b = new Builder(chunk, 1)
    const lanes = new Lanes(chunk, route.stations, platforms, 1)
    track(b, route.stations, lanes, platforms)
    stations(b, route.stations, platforms)
    buildEnvironment(b, lanes, route.stations, platforms, [])
    const grid = new Map<number, number[][]>()
    function key(x: number, z: number) {
      return Math.floor(x / 10) * 1000 + Math.floor(z / 10)
    }
    for (const batch of [
      b.structure,
      b.metal,
      b.roof,
      b.platform,
      b.lamps,
      b.facade,
      b.neon,
      b.brick,
      b.domes,
      b.membrane,
    ]) {
      const { transforms } = batch.pack([])
      for (let i = 0; i < transforms.length; i += 16) {
        const a = Array.from(transforms.subarray(i, i + 16))
        if (!a.every(Number.isFinite)) throw Error('Nonfinite scenery in ' + id)
        // A fold draws only PlaneGeometry indices 2,3,0. Its unused
        // fourth corner can fall several metres below the membrane.
        if (batch === b.membrane) {
          const bottom = a[13] - (a[1] + a[5]) / 2
          a.push(Math.min(bottom, bottom + a[1], bottom + a[5]))
        }
        const radius = 2 + Math.hypot(a[0], a[2], a[4], a[6], a[8], a[10]) / 2
        for (let x = a[12] - radius; x <= a[12] + radius + 10; x += 10)
          for (let z = a[14] - radius; z <= a[14] + radius + 10; z += 10) {
            const k = key(x, z)
            if (!grid.has(k)) grid.set(k, [])
            grid.get(k)!.push(a)
          }
      }
    }
    const center = new Vector3(),
      tangent = new Vector3()
    for (let j = 0; j <= 500; j++) {
      const k = j / 5
      sample(chunk, k + 0.05, tangent).sub(sample(chunk, k - 0.05, center))
      tangent.y = 0
      tangent.normalize()
      sample(chunk, k, center).sub(b.origin)
      const u = -tangent.z,
        v = tangent.x
      for (let lane = 0; lane < lanes.count; lane++) {
        if (!lanes.has(lane)) continue
        const offset = lanes.x(lane, k)
        const x = center.x + offset * u,
          y = center.y + height[lane],
          z = center.z + offset * v
        sections++
        for (const a of grid.get(key(x, z)) ?? []) {
          const h = (Math.abs(a[1]) + Math.abs(a[5]) + Math.abs(a[9])) / 2
          if (a[13] + h < y + 0.16 || (a[16] ?? a[13] - h) > y + 4.23) continue
          const dx = a[12] - x,
            dz = a[14] - z
          const d =
            Math.abs(dx * v - dz * u) -
            (Math.abs(a[0] * v - a[2] * u) + Math.abs(a[4] * v - a[6] * u) + Math.abs(a[8] * v - a[10] * u)) /
              2
          if (d > 0.5) continue
          const w =
            Math.abs(dx * u + dz * v) -
            (Math.abs(a[0] * u + a[2] * v) + Math.abs(a[4] * u + a[6] * v) + Math.abs(a[8] * u + a[10] * v)) /
              2
          if (w < (lane === bullet ? 1.69 : 1.47)) throw Error(JSON.stringify({ id, k, lane, w, a }))
        }
      }
    }
  }
  expect(sections).toBeGreaterThan(100000)
}, 15000)
