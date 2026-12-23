import { Vector3 } from 'three/webgpu'
import type { Builder } from './batch'

const iron = 0x44525b,
  rail = 0xc6c5b9,
  timber = 0xc5894e
const point = (x: number, y: number, z: number) => new Vector3(x, y, z)

// The two terminals share ancillary island platforms. Outer bays follow
// the curve independently of the passenger platform and the live AI lanes.
function island(b: Builder, i: number, x: number, y: number, band: number) {
  b.box(b.structure, x, y - 0.65, 0, 7, 3.36, 5.16, 0xc6c0af)
  b.box(b.roof, x, y + 6.45, 0, 9.1, 0.27, 5.21, 0xa8b6bf)
  b.box(b.metal, x, y + 6.19, 0, 9.2, 0.32, 0.24, iron)
  b.box(b.metal, x, y + 3.57, 0, 0.35, 5.1, 0.45, rail)
  for (const s of [-1, 1]) {
    b.box(b.metal, x + s * 3.1, y + 1.05, 0, 0.36, 0.045, 5.16, 0xf1c140)
    b.box(b.metal, x + s * 4.51, y + 6.31, 0, 0.14, 0.44, 5.22, band)
    b.box(b.lamps, x + s * 3, y + 5.98, 0, 0.16, 0.085, 4.35, 0xfff9eb)
    if (i % 2 === 0) b.box(b.metal, x + s * 1.25, y + 5.28, 0, 3.1, 0.18, 0.2, iron, s * 0.56)
  }
  if (i % 4 === 0) b.box(b.structure, x, y / 2 - 6, 0, 2, 10 + y, 2, 0xaba8a1)
}

function auxiliary(b: Builder, x: number, y = 0) {
  b.box(b.structure, x, y - 0.84, 0, 4.9, 1.3, 5.22, 0x74716b)
  for (const s of [-1, 1]) b.box(b.metal, x + s * 0.68, y - 0.09, 0, 0.12, 0.18, 5.22, rail)
}

function terminal(b: Builder, i: number, tokyo: boolean) {
  const band = tokyo ? 0x338057 : 0xe57228
  const far = b.dir > 0 ? -1 : 1
  for (let j = 0; j < (tokyo ? 2 : 4); j++) {
    const x = far * (16.5 + 12 * j)
    island(b, i, x, 0, j % 2 ? 0x2771ae : band)
    auxiliary(b, x - far * 6)
  }
  if (tokyo) {
    const x = 26.7 * b.dir
    island(b, i, x, 2.5, 0x2865a5)
    auxiliary(b, 32.7 * b.dir, 2.5)
    island(b, i, 38.7 * b.dir, 2.5, 0x398369)
  } else {
    for (const x of [17, 29, 41, 53]) {
      island(b, i, x, 0, x === 29 ? 0x369566 : 0xbe3344)
      if (x > 17) auxiliary(b, x - 6)
    }
  }
  if (i % 2 === 0) {
    b.box(b.structure, 6.0, -2.6, 0, 0.47, 14.3, 0.47, 0xaca69e)
    for (const x of [-4.7, 6.0]) {
      b.box(b.metal, x, 5.8, 0, 0.29, 2.95, 0.34, iron)
      for (const s of [-1, 1]) b.box(b.metal, x + s * 1.66, 6.35, 0, 3.96, 0.18, 0.22, iron, s * 0.51)
    }
    b.box(b.metal, 0.7, 7.52, 0, 20.0, 0.33, 0.3, iron)
    for (let j = -8; j <= 8; j++) b.box(b.metal, j, 7.99, 0, 0.088, 1.29, 0.1, iron, j % 2 ? 0.85 : -0.85)
  }
  for (const x of [-4.7, 6.0]) {
    b.box(b.roof, x, 7.49, 0, x < 0 ? 9.86 : 7.6, 0.2, 5.15, 0xe2e2d9)
    b.box(b.metal, x, 7.1, 0, 0.29, 0.64, 5.15, iron)
    b.box(b.lamps, x + (x < 0 ? 2 : 1.5), 7.31, 0, 0.16, 0.06, 4.8, 0xfff3df)
  }
  b.box(b.metal, 2, 8.44, 0, 21, 0.16, 0.3, iron)
  if (i % 4 === 0) b.box(b.roof, 1.9, 8.61, 0, 4.3, 0.14, 5, 0x8eacb8)
  b.box(b.metal, -4.7, 4.67, 0, 6.45, 0.2, 0.21, iron)
}

// Marunouchi wings, stone quoins, octagonal drums and lanterns.
function marunouchi(b: Builder) {
  const x = 64 * b.dir,
    brick = 0xb6492e,
    cream = 0xffdfad,
    slate = 0x3e4f5c
  b.box(b.brick, x, 5, 0, 18, 30, 306, brick)
  b.box(b.roof, x, 20.25, 0, 20, 0.6, 308, slate)
  for (const y of [1, 7, 13, 19]) b.box(b.metal, x, y, 0, 18.5, 0.42, 307, cream)
  for (let z = -150; z <= 150; z += 5) {
    b.box(b.metal, x - b.dir * 9.2, 10, z, 0.58, 19, 0.5, cream)
    for (const y of [4, 10, 16]) {
      b.box(b.metal, x - b.dir * 9.11, y, z + 2.4, 0.36, 3.75, 2.5, cream)
      b.box(b.lamps, x - b.dir * 9.34, y, z + 2.4, 0.15, 3, 1.92, 0xaf7141)
      b.box(b.metal, x - b.dir * 9.44, y, z + 2.4, 0.12, 3.1, 0.13, slate)
    }
  }
  for (const z of [-128, 0, 128]) {
    const r = z ? 16 : 10
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4
      const dx = Math.sin(a),
        dz = Math.cos(a)
      b.box(b.brick, x + dx * (r - 1), 8, z + dz * (r - 1), r * 0.83, 34, 2, brick, 0, a)
      for (const y of [13, 19, 24.8])
        b.box(b.metal, x + dx * r, y, z + dz * r, r * 0.85, 0.55, 0.68, cream, 0, a)
      for (const y of [4, 10, 16, 22])
        for (const t of [-1, 1]) {
          const u = x + dx * r + t * dz * r * 0.2,
            v = z + dz * r - t * dx * r * 0.2
          b.box(b.metal, u, y, v, 2.9, 4, 0.28, cream, 0, a)
          b.box(b.lamps, u + dx * 0.18, y, v + dz * 0.18, 2.2, 3.28, 0.13, 0xb97635, 0, a)
          b.box(b.metal, u + dx * 0.29, y, v + dz * 0.29, 0.13, 3.28, 0.1, slate, 0, a)
          b.box(b.metal, u + dx * 0.29, y + 0.59, v + dz * 0.29, 2.2, 0.16, 0.1, slate, 0, a)
        }
    }
    b.box(b.domes, x, 25, z, 2.13 * r, 1.74 * r, 2.13 * r, slate)
    b.box(b.metal, x, 25 + r * 0.87, z, 3, 3.7, 3, cream)
    b.box(b.domes, x, 26.85 + r * 0.87, z, 4, 4, 4, slate)
    b.box(b.metal, x, 29 + r * 0.87, z, 0.32, 4.1, 0.32, cream)
  }
}

function concourse(b: Builder) {
  b.box(b.structure, 0, 9.42, 0, 127, 1.18, 35, 0x9a968b)
  b.box(b.facade, 0, 13.77, 0, 125, 7.53, 34, 0x7a96a3)
  b.box(b.roof, 0, 17.84, 0, 133, 0.66, 41, 0x98aab4)
  for (let i = -14; i <= 14; i++) {
    b.box(b.metal, i * 4.4, 13.61, 17.2, 0.27, 7.8, 0.38, rail)
    b.box(b.metal, i * 4.4, 13.74, 17.46, 0.22, 8.79, 0.21, rail, i % 2 ? 0.52 : -0.52)
    b.box(b.lamps, i * 4.4, 16.9, 17.56, 4.22, 0.16, 0.11, 0xffebbb)
  }
  for (const x of [-52, -28, -4.7, 15.5, 35]) {
    for (const z of [-13, 13]) b.box(b.structure, x, 0, z, 1.65, 18.2, 1.86, 0xbabab5)
  }
}

function akiba(b: Builder, i: number) {
  if (i === 18) {
    const green = 0x357370
    b.box(b.structure, 0, 10.32, 0, 103, 0.96, 13.2, 0x777572)
    for (const x of [-38, -12, 27, 45]) {
      b.box(b.structure, x, 0, 0, 1.61, 19.7, 11.8, 0x969892)
      b.box(b.metal, x, 9.63, 0, 5.1, 0.73, 13.23, green)
    }
    for (const s of [-1, 1]) {
      const z = s * 6.6
      for (const y of [9.82, 14.12]) b.box(b.metal, 0, y, z, 103, 0.44, 0.6, green)
      for (let k = -12; k <= 12; k++) {
        b.box(b.metal, k * 4, 12, z, 0.27, 4.21, 0.32, green)
        b.box(b.metal, k * 4 + 2, 12, z, 0.32, 5.62, 0.37, green, k % 2 ? 0.76 : -0.76)
        if (s === 1) b.box(b.metal, k * 4, 9.5, 0, 0.33, 0.58, 13.6, green)
      }
      b.box(b.lamps, 0, 11.16, z + s * 0.36, 103, 0.86, 0.12, 0xffc000)
      for (const t of [-1, 1]) b.box(b.metal, 0, 10.87, s * 3 + t * 0.57, 103, 0.15, 0.12, rail)
    }
  }
  if (i % 4 !== 0) return
  for (const s of [-1, 1]) {
    const row = i / 4
    const h = 25 + ((row * 11 + s * 7 + 23) % 21)
    const x = s * (s === 1 ? 38 : 25)
    const nearBridge = i === 16 || i === 20
    const shift = i === 16 ? 3.6 : i === 20 ? -3.6 : 0
    b.box(b.facade, x, h / 2 - 9, shift, 16, h, nearBridge ? 11 : 19, 0xc4c3c1)
    for (const j of [0, 1]) {
      const px = x - s * 9.9,
        z = shift + (nearBridge ? 3 - j * 6 : 7 - j * 9)
      const y = h - 18 - j * 4
      const yaw = -s * 1.03
      for (const offset of [-5, 5]) b.box(b.metal, px + s, y + offset, z, 2.4, 0.27, 0.24, iron)
      b.neon.slot = (row * 3 + j + (s + 1) * 2) % 8
      b.box(b.metal, px, y, z, 4.43, 16.41, 0.54, iron, 0, yaw)
      b.box(b.neon, px + 0.29 * Math.sin(yaw), y, z + 0.29 * Math.cos(yaw), 4.24, 16.15, 1, 0xffffff, 0, yaw)
    }
  }
}

function origami(b: Builder) {
  // Shared ridge and valley vertices, folded along alternating diagonals.
  // World-right is west here. The platform itself is mirrored by Builder.
  const vertex = (j: number, k: number) =>
    point(-20 + j * 13, 10.6 + ((j + k) % 2) * 5.9 + (j === 4 ? 3 : 0), 112.5 - k * 23)
  for (let k = 0; k <= 10; k++)
    for (let j = 0; j <= 4; j++) {
      const a = vertex(j, k)
      if (j < 4) b.rib(a, vertex(j + 1, k), 0.46, timber)
      if (k < 10) b.rib(a, vertex(j, k + 1), 0.49, timber)
      if (j < 4 && k < 10) {
        const c = vertex(j + 1, k),
          d = vertex(j, k + 1),
          e = vertex(j + 1, k + 1)
        b.fold(a, c, d, 0xfff8e9)
        b.fold(e, d, c, 0xd1e1e4)
        b.rib(c, d, 0.33, timber)
        b.rib(c.clone().add(point(0, -0.28, 0)), d.clone().add(point(0, -0.28, 0)), 0.082, 0xffcd88, b.lamps)
      }
      if (j === 2 || j === 0 || j === 4) {
        const x = j === 2 ? 4.7 : a.x
        const fork = point(x, 6.2, a.z)
        b.rib(point(x, j === 2 ? 1 : -10, a.z), fork, 0.58, timber)
        b.rib(fork, a, 0.38, timber)
        for (const s of [-1, 1]) {
          if (j + s >= 0 && j + s <= 4) b.rib(fork, a.clone().lerp(vertex(j + s, k), 0.53), 0.33, timber)
          if (k + s >= 0 && k + s <= 10) b.rib(fork, a.clone().lerp(vertex(j, k + s), 0.44), 0.31, timber)
        }
      }
    }
  b.box(b.structure, -69, -3, 0, 76, 6, 230, 0xc3baaf)
  for (let z = -100; z <= 100; z += 10) b.box(b.lamps, -38, 0.1, z, 10, 0.15, 0.41, 0xffd592)
}

export function hero(b: Builder, code: string, i: number) {
  if (code === 'JY01' || code === 'JY17') {
    terminal(b, i, code === 'JY01')
    if (code === 'JY01' && i === 22) marunouchi(b)
    if (code === 'JY17' && (i === 8 || i === 33)) concourse(b)
    return true
  }
  if (code === 'JY03') akiba(b, i)
  if (code === 'JY26') {
    if (i === 22) origami(b)
    b.box(b.metal, -4.7, 4.67, 0, 6.37, 0.24, 0.24, timber)
    b.box(b.metal, -4.7, 5.19, 0, 0.26, 1.22, 0.31, timber)
    b.box(b.metal, -4.7, 5.76, 0, 0.26, 0.24, 5.21, timber)
    return true
  }
  return false
}
