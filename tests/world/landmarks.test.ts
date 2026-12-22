import { expect, test } from 'vitest'
import { InstancedMesh, Mesh, Vector3 } from 'three/webgpu'
import route from '../../public/route/stations.json'
import { Landmarks } from '../../src/world/landmarks'

test('merged sites retain their heights, origin and six-kilometre cutoff', () => {
  const layer = new Landmarks(route.landmarks)
  expect(layer.root.children).toHaveLength(10)
  expect(layer.root.children.length).toBeLessThanOrEqual(12)
  const anchor = new Vector3(500, 20, -800)
  const eye = new Vector3()
  for (const site of route.landmarks) {
    const mesh = layer.root.getObjectByName(site.id) as Mesh
    expect(mesh).toBeInstanceOf(Mesh)
    expect(mesh.castShadow).toBe(false)
    expect(mesh.children).toHaveLength(0)
    expect(mesh.geometry.groups).toHaveLength(0)
    expect(Array.isArray(mesh.material)).toBe(false)
    const base = new Vector3(site.x, site.y, site.z)
    eye.subVectors(base, anchor)
    layer.update(anchor, eye)
    expect(mesh.visible).toBe(true)
    expect(mesh.position.clone().add(anchor).distanceTo(base)).toBeLessThan(1e-8)
    if (mesh instanceof InstancedMesh) {
      expect(site.id).toBe('meiji')
      expect(mesh.count).toBeGreaterThan(1500)
      expect(mesh.instanceMatrix.count).toBe(mesh.count)
      expect(mesh.boundingSphere!.radius).toBeLessThan(900)
    } else {
      mesh.geometry.computeBoundingBox()
      const bounds = mesh.geometry.boundingBox!
      if (site.id !== 'nishi') expect(bounds.max.y).toBeCloseTo(site.height, 2)
      expect(bounds.min.y).toBeLessThanOrEqual(0.01)
      expect(bounds.min.y).toBeGreaterThan(-2)
      const fx = mesh.geometry.getAttribute('effects')
      expect(Array.from(fx.array).includes(-1)).toBe(true)
    }
    anchor.x += 500
    eye.subVectors(base, anchor)
    eye.x += 5999
    layer.update(anchor, eye)
    expect(mesh.visible).toBe(true)
    expect(mesh.position.clone().add(anchor).distanceTo(base)).toBeLessThan(1e-8)
    if (mesh instanceof InstancedMesh) {
      expect(mesh.count).toBeLessThan(mesh.instanceMatrix.count)
      expect(mesh.geometry.drawRange.count).toBe(60)
    }
    eye.x += 2
    layer.update(anchor, eye)
    expect(mesh.visible).toBe(false)
  }
})
