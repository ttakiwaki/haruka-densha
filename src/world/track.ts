import { Color, Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial } from 'three/webgpu'
import { color, hash, positionLocal } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export function createTrack() {
  const track = new Group()
  const transform = new Matrix4()

  // One batch per cross-section, including both rails and all 48 fasteners.
  function batch(length: number, height: number, width: number, y: number,
                 tint: number, count = 1, offsets = [0]) {
    const geometry = new RoundedBoxGeometry(length, height, width, 1, 0.025)
    const material = new MeshStandardNodeMaterial({ color: tint })
    const mesh = new InstancedMesh(geometry, material, count * offsets.length)
    let i = 0
    for (let n = 0; n < count; n++) {
      for (const z of offsets) {
        const x = (n - (count - 1) / 2) * 0.65
        mesh.setMatrixAt(i++, transform.makeTranslation(x, y, z))
      }
    }
    track.add(mesh)
    return material
  }

  batch(7.9, 0.36, 2.95, -0.54, 0x263449)
  const stripe = batch(7.9, 0.07, 2.95, -0.325, 0x9acd32)
  stripe.emissive = new Color(0x668f16)
  const bed = batch(7.9, 0.34, 2.95, -0.12, 0x465161)
  const cell = positionLocal.mul(50).floor()
  const grain = hash(cell.x.add(cell.z.mul(907)).add(cell.y.mul(104729)))
  bed.colorNode = color(0x465161).mul(grain.mul(0.9).add(0.55))
  batch(0.28, 0.15, 2.42, 0.12, 0x98a2af, 12)
  const rails = [-0.57, 0.57]
  batch(0.32, 0.05, 0.4, 0.22, 0x24303b, 12, rails)
  batch(0.1, 0.1, 0.08, 0.27, 0xe5ab59, 12, [-0.7,-0.44,0.44,0.7])
  batch(7.9, 0.06, 0.2, 0.27, 0x697581, 1, rails)
  batch(7.9, 0.16, 0.07, 0.38, 0x838f9a, 1, rails)
  batch(7.9, 0.09, 0.13, 0.49, 0xe9f1fb, 1, rails)
  return track
}
