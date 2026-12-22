import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  MeshStandardNodeMaterial,
} from 'three/webgpu'
import { attribute, mix, texture, vec3, uv } from 'three/tsl'
import { panels } from './panels'
import { night } from '../shaders/sky'
import { opposing, bullet } from '../world/lanes'

export function paint() {
  const m = new MeshStandardNodeMaterial({ vertexColors: true, metalness: 0.28, roughness: 0.36 })
  const sign = texture(panels(), uv())
  const mask = uv().x.greaterThan(0.001).select(1, 0)
  m.colorNode = mix(vec3(1), sign.rgb, mask)
  m.emissiveNode = sign.rgb
    .mul(mask)
    .mul(night.mul(0.35).add(0.13))
    .add(attribute('lamp', 'vec3').add(vec3(0.76, 0.88, 0.83).mul(night).mul(attribute('lit', 'float'))))
  return m
}

// One indexed, vertex-painted prototype per car type. The rings follow the
// chamfered stainless shell or taper around the long high-speed cab.
export function car(lane: number, end: number) {
  const fast = lane === bullet
  const w = fast ? 1.65 : 1.435
  const half = fast ? 12.3 : 9.84
  const start = fast && end ? -2 : -half
  const body = fast ? 0xf3f6fa : 0xbac3c5
  const band = fast ? 0x164890 : lane === opposing ? 0x95ce2e : 0x00ace7
  const dark = 0x19242c,
    glass = 0x213e50
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const lamps: number[] = [],
    lit: number[] = []
  const coords: number[] = []
  const c = new Color()
  function vertex(x: number, y: number, z: number, color: number, glow = 0) {
    positions.push(x, y, z)
    coords.push(0, 0)
    c.setHex(color).toArray(colors, colors.length)
    c.multiplyScalar(glow > 0 ? glow : 0).toArray(lamps, lamps.length)
    lit.push(glow < 0 ? -glow : 0)
  }
  const unit = new BoxGeometry()
  const p = unit.getAttribute('position')
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    h: number,
    d: number,
    color: number,
    glow = 0,
  ) {
    const offset = positions.length / 3
    for (let j = 0; j < p.count; j++)
      vertex(x + width * p.getX(j), y + h * p.getY(j), z + d * p.getZ(j), color, glow)
    for (const index of unit.index!.array) indices.push(offset + index)
  }
  function ring(z: number, width: number, top: number, bottom: number, windshield = false) {
    const offset = positions.length / 3
    const cut = Math.min(0.25, width * 0.3, (top - bottom) / 3)
    const outline = [
      [-width + cut, bottom],
      [width - cut, bottom],
      [width, bottom + cut],
      [width, top - cut],
      [width - cut, top],
      [0, top + cut * 0.38],
      [-width + cut, top],
      [-width, top - cut],
      [-width, bottom + cut],
    ]
    for (let j = 0; j < outline.length; j++) {
      const [x, y] = outline[j]
      vertex(x, y, z, windshield && j >= 4 && j <= 6 ? glass : body)
      if (!offset) continue
      const a = offset + j,
        b = offset + ((j + 1) % outline.length)
      indices.push(a - 9, b, b - 9, a - 9, a, b)
    }
  }
  ring(half, w, 3.82, 0.86)
  ring(start, w, 3.82, 0.86)
  if (fast && end) {
    ring(-3.4, 1.6, 3.7, 0.76, true)
    ring(-5.3, 1.49, 2.72, 0.7, true)
    ring(-6.5, 1.38, 2.12, 0.68)
    ring(-10.8, 0.92, 1.46, 0.65)
    ring(-12, 0.55, 1.2, 0.72)
    ring(-half, 0.12, 1, 0.87)
  }
  const last = positions.length / 3 - 9
  for (let i = 1; i < 8; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i)
  box(0, 0.74, 0, 2.46, 0.35, fast ? 14 : 17.9, 0x515861)
  box(0, 0.47, 0, 2.14, 0.52, 9.8, 0x3a4245)
  box(0, 2.15, half, 2.19, 2.75, 0.36, dark)
  if (!fast) {
    box(0, 4.02, 0, 1.67, 0.29, 4.1, 0x808b91)
    for (let i = -5; i <= 5; i++) box(0, 4.18, i * 0.3, 1.5, 0.04, 0.14, 0x4a5256)
  }
  for (const sign of [-1, 1]) {
    const z = (start + half) / 2,
      d = half - start
    const x = sign * w
    const bogie = sign * (fast ? (end && sign < 0 ? 5 : 8.4) : 6.9)
    box(0, 0.45, bogie, 2.19, 0.61, 3.2, 0x272e33)
    for (const axle of [-1, 1]) box(0, 0.34, bogie + axle, 1.69, 0.68, 0.63, 0x15191b)
    if (fast || lane !== opposing) {
      box(x, 1.79, z, 0.035, 0.28, d, band)
      box(x, 3.33, z, 0.032, 0.085, d, band)
    }
    if (fast) {
      for (let j = start + 1.4; j < half - 1; j += 1.34) box(x, 2.61, j, 0.04, 0.71, 0.81, glass, -0.42)
    } else {
      for (let j = -7.5; j <= 7.5; j += 5) {
        box(x, 2.2, j, 0.055, 2.55, 1.53, dark)
        box(x, 2.2, j, 0.064, 2.49, 1.45, lane === opposing ? band : body)
        box(x, 2.2, j, 0.08, 2.49, 0.036, dark)
        for (const side of [-1, 1]) box(x, 2.59, j + side * 0.36, 0.08, 0.94, 0.48, glass, -0.26)
        if (j < 7) {
          box(x, 2.57, j + 2.5, 0.043, 1.13, 2.88, dark)
          for (const side of [-1, 1]) box(x, 2.57, j + 2.5 + side * 0.7, 0.052, 1.01, 1.33, glass, -0.37)
        }
      }
      if (end) box(x, 2.56, -9.1, 0.046, 1.27, 0.78, dark)
    }
    if (end) {
      const light = end > 0 ? 0xfff8ce : 0xff2211
      if (fast) box(sign * 1.19, 1.95, -6.85, 0.35, 0.18, 0.96, light, 3)
      else box(sign * 1.04, 3.42, -9.98, 0.44, 0.14, 0.055, light, 4)
    }
  }
  if (end && !fast) {
    const base = positions.length / 3
    for (const y of [0, 1])
      for (const x of [0, 1]) {
        vertex((0.5 - x) * 2.77, 0.92 + y * 2.84, -9.94, 0xffffff)
        coords[coords.length - 2] = 0.002 + x * 0.996
        coords[coords.length - 1] = (lane === opposing ? 0.5 : 0) + 0.002 + y * 0.496
      }
    indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
    box(0, 2.34, -9.864, 2.74, 2.79, 0.12, band)
    box(0, 0.91, -9.88, 2.65, 0.064, 0.11, dark)
    for (const x of [-0.88, 0.88]) {
      box(x, 0.65, -9.91, 0.85, 0.43, 0.09, 0x949da3)
      box(x, 0.73, -9.96, 0.49, 0.043, 0.04, 0x353c42)
    }
    box(0, 0.59, -9.65, 2.57, 0.56, 0.51, 0x676e72)
    box(0, 0.65, -9.87, 0.63, 0.43, 0.24, dark)
  }
  unit.dispose()
  const geo = new BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('uv', new Float32BufferAttribute(coords, 2))
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.setAttribute('lamp', new Float32BufferAttribute(lamps, 3))
  geo.setAttribute('lit', new Float32BufferAttribute(lit, 1))
  geo.computeVertexNormals()
  return geo
}
