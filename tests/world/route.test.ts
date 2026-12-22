import { installTestDriver } from '../sim/driver'
import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { Group, InstancedMesh, MeshBasicMaterial, PlaneGeometry, Texture, Vector3 } from 'three/webgpu'
import { chunkAt, Origin, sample, windowAt, type Chunk } from '../../src/world/route'
import { release } from '../../src/world/stream'
import { tokyoSlice } from '../../src/sim/slice'

function json(file: string) {
  return JSON.parse(readFileSync('public/route/' + file + '.json', 'utf8'))
}

test('streaming windows wrap in both directions and touch only required chunks', () => {
  expect(windowAt(0, 1)).toEqual([69, 0, 1, 2, 3])
  expect(windowAt(34500, -1)).toEqual([66, 67, 68, 69, 0])
  expect(chunkAt(-0.01)).toBe(69)
  expect(chunkAt(34500)).toBe(0)
  for (const dir of [-1, 1]) {
    for (let s = 0; s < 34500; s += 17) {
      const ids = windowAt(s, dir)
      expect(ids.length).toBeLessThanOrEqual(5)
      expect(ids).toContain(chunkAt(s + dir * 1500))
      expect(ids).toContain(chunkAt(s - dir * 300))
    }
  }
})

test('Catmull–Rom positions and tangents agree at all 70 seams', () => {
  const chunks: Chunk[] = Array.from({ length: 70 }, (_, i) =>
    json('chunks/chunk_' + String(i).padStart(2, '0')),
  )
  chunks.forEach((c, i) => {
    const next = chunks[(i + 1) % 70]
    const end = sample(c, 100, new Vector3())
    expect(end.distanceTo(sample(next, 0, new Vector3()))).toBeLessThan(1e-8)
    const a = end
      .clone()
      .sub(sample(c, 99.999, new Vector3()))
      .normalize()
    const b = sample(next, 0.001, new Vector3()).sub(end).normalize()
    expect(a.distanceTo(b)).toBeLessThan(0.0001)
  })
})

test('world-to-eye offsets survive the origin shift at exactly 500 m', () => {
  const origin = new Origin()
  const start = new Vector3(3460, 1, -6932)
  const eye = new Vector3(3600, 2, -7400)
  const post = new Vector3(3602, 7, -7412)
  expect(origin.update(0, start)).toBe(true)
  expect(origin.update(499.99, eye)).toBe(false)
  function offset() {
    return post.clone().sub(origin.anchor).sub(eye.clone().sub(origin.anchor))
  }
  const relative = offset()
  expect(origin.update(500, eye)).toBe(true)
  expect(offset()).toEqual(relative)
  expect(origin.anchor).toEqual(eye)
})

test('unmount frees sign resources and instance buffers', () => {
  const parent = new Group(),
    chunk = new Group(),
    map = new Texture()
  const mesh = new InstancedMesh(new PlaneGeometry(), new MeshBasicMaterial({ map }), 1)
  parent.add(chunk)
  chunk.add(mesh)
  let count = 0
  mesh.addEventListener('dispose', () => count++)
  mesh.geometry.addEventListener('dispose', () => count++)
  mesh.material.addEventListener('dispose', () => count++)
  map.addEventListener('dispose', () => count++)
  release(chunk)
  expect(parent.children.length).toBe(0)
  expect(count).toBe(4)
})

test('reverse slice inverts grades and holds at the second stop', () => {
  const profile = json('profile')
  const { service, start } = tokyoSlice(json('stations'), profile)
  const k = (start * profile.grade.length) / 34500
  const i = Math.floor(k)
  expect(service.profile.grade[0]).toBeCloseTo(
    -(profile.grade[i] * (1 - k + i) + profile.grade[i + 1] * (k - i)),
  )
  expect(service.stops.map((s) => s.nameEn)).toEqual(['Kanda', 'Akihabara'])
  installTestDriver(service)
  for (let i = 0; i < 40000; i++) service.step(5)
  expect(service.index).toBe(1)
  expect(service.waiting).toBe(true)
  expect(start - service.train.s).toBeCloseTo(23706.494, 0)
})
