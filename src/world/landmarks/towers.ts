import { Vector3 } from 'three/webgpu'
import { Parts } from './parts'

const white = 0xfff4dc,
  orange = 0xf6480b,
  glass = 0x324761,
  ice = 0xaff4ff

function tokyoTower(b: Parts) {
  // Four parabolic legs with open arches below the first tension ring.
  const half = (y: number) => 6 + 42 * (1 - y / 255) ** 3.2
  const leg = (i: number, y: number) =>
    new Vector3(i % 4 < 2 ? -half(y) : half(y), y, (i + 1) % 4 < 2 ? -half(y) : half(y))
  for (let k = 0; k < 18; k++) {
    const y = k * 14,
      next = y + 14
    const tint = k === 10 || k === 13 || k === 14 || k === 17 ? white : orange
    const w = 1.8 + 3 * (1 - y / 252) ** 2
    for (let i = 0; i < 4; i++) {
      const a = leg(i, y),
        c = leg(i, next),
        d = leg(i + 1, next)
      b.rod(a, c, w, tint, 2.7)
      if (k < 3) {
        const toe = leg(i + 1, next)
        b.rod(a, c.clone().lerp(toe, (k + 1) / 10), 1.8, orange, 2)
        b.rod(leg(i + 1, y), toe.lerp(c, (k + 1) / 10), 1.8, orange, 2)
      } else {
        b.rod(a, d, 1.35, tint, 1.8)
        b.rod(leg(i + 1, y), c, 1.35, tint, 1.8)
      }
      if (k >= 2) b.rod(c, d, 1.5, tint, 1.8)
    }
  }
  b.drum(0, 148, 3.2, 2.3, orange, 1.2)
  for (const [y, r] of [
    [142, 20],
    [244, 11],
  ]) {
    b.block(0, y + 4, 0, r * 2, 8, r * 2, glass, 0.5, true)
    for (const dy of [0, 5, 9]) b.block(0, y + dy, 0, r * 2.12, 1.6, r * 2.12, dy === 5 ? white : orange, 2.6)
    for (const x of [-r, r]) b.beacon(x, y + 11, x)
  }
  for (let i = 0; i < 8; i++)
    b.drum(252 + 10 * i, 10, 5 - i * 0.52, 4.48 - i * 0.52, i % 2 ? orange : white, 2.4)
  b.beacon(0, 333, 0, 3)
}

function skytree(b: Parts) {
  const shell = (i: number, y: number) => {
    const a = (i * Math.PI) / 6
    const r = 8 + 22 * (1 - y / 510) ** 2
    return new Vector3(r * Math.cos(a), y, r * Math.sin(a))
  }
  b.drum(0, 510, 10, 6, 0x687d96, 0.32)
  for (let k = 0; k < 17; k++) {
    for (let i = 0; i < 12; i++) {
      const a = shell(i, k * 30),
        c = shell(i, 30 * k + 30)
      b.rod(a, c, 2.65, i % 3 ? 0xc6e3ee : ice, i % 3 ? 0.31 : 1.4)
      b.rod(a, shell(i + (k % 2 ? 1 : -1), k * 30 + 30), 1.45, 0x9bc3e5, 0.48)
    }
  }
  for (const [y, r] of [
    [322, 34],
    [437, 22],
  ]) {
    b.drum(y, 17, r * 0.56, r, 0x92bcdd, 0.6)
    b.drum(y + 17, 12, r, r * 0.92, glass, 0.8)
    for (const h of [17, 23, 29]) b.drum(y + h, 2, r + 0.5, r + 0.5, ice, 2.4)
    b.beacon(r, y + 32, 0, 4)
  }
  b.drum(492, 14, 14, 13, 0xad86ff, 2.5)
  b.drum(506, 80, 6, 5, ice, 1.6)
  b.drum(586, 46, 4, 2, 0xdaebff, 2.5)
  b.beacon(0, 634, 0, 5)
}

function docomo(b: Parts) {
  for (const [y, w, h] of [
    [0, 55, 61],
    [61, 45, 59],
    [120, 34, 36],
    [156, 26, 20],
    [176, 20, 15],
    [191, 12, 11],
  ]) {
    b.block(0, y + h / 2, 0, w, h, w * 0.8, 0xb4a99e, 0, true)
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - 2.2)
      for (const z of [-1, 1]) b.block(x, y + h / 2, z * w * 0.4, 3.3, h + 1, 3, 0xebcfad, 0.21)
    }
    b.block(0, y + h - 1, 0, w + 1.5, 2, w * 0.8 + 1.5, 0xefcc89, 0.58)
  }
  for (const side of [-1, 1]) b.clock(141, 13.9, side)
  b.drum(202, 13, 6, 3, white, 1.3)
  b.drum(215, 24, 2, 0.8, 0xb2efff, 2.5)
  b.beacon(0, 240, 0)
}

function tocho(b: Parts) {
  // Split above the shared podium. Octagonal setbacks and vertical stone fins.
  b.block(0, 73, 0, 62, 146, 118, 0x9998a5, 0, true)
  for (const side of [-1, 1]) {
    const z = side * 38
    for (const [y, h, w] of [
      [146, 56, 48],
      [202, 29, 42],
      [231, 9, 34],
    ]) {
      b.block(0, y + h / 2, z, w, h, w, 0x9599a3, 0, true)
      b.block(0, y + h / 2, z, w * 0.93, h, w * 0.93, 0xb2b6be, 0, true, Math.PI / 4)
      b.block(0, y + h - 1, z, w + 1, 2, w + 1, 0xffcc93, 0.85)
    }
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        b.block(i * 24, 103, z + j * 21, 5, 206, 6, 0xc8c2b3, 0.12)
        b.block(i * 18, 212, z + j * 18, 4, 58, 4, 0xbebcc3, 0.22)
        b.beacon(i * 18, 243, z + j * 18)
      }
    for (let i = -2; i <= 2; i++)
      for (const j of [-1, 1]) b.block(j * 31, 73, z + i * 6, 1.7, 146, 1.3, 0xb3b6c3)
  }
}

function office(b: Parts, id: string, height: number) {
  const link = id.startsWith('link'),
    ribbed = id === 'sunshine'
  const w = link ? 60 : ribbed ? 78 : 48,
    d = link ? 78 : ribbed ? 35 : 64
  const h = height - 5
  b.block(0, h / 2, 0, w, h, d, link ? 0x77a6b3 : ribbed ? 0xa4a5a9 : 0x4887ab, 0, true)
  for (const s of [-1, 1]) {
    for (let i = -w / 2; i <= w / 2; i += ribbed ? 3 : 6)
      b.block(i, h / 2, s * (d / 2 + 0.28), ribbed ? 1.18 : 0.48, h, 0.8, 0xc3ccd1, 0.09)
    for (let i = -d / 2; i < d / 2; i += ribbed ? 3 : 6)
      b.block(s * (w / 2 + 0.27), h / 2, i, 0.8, h, 0.56, 0xd3d9e1, 0.09)
    for (const z of [-1, 1]) b.beacon((s * w) / 2, height, (z * d) / 2)
  }
  if (link) {
    for (let y = 12; y < h; y += 4) b.block(0, y, 0, w + 2.4, 0.63, d + 2.4, 0xe1deda, 0.1)
    for (let i = 0; i < 4; i++)
      b.block(0, 4 + i * 5, 0, w + 15 - i * 3, 4.8, d + 19 - i * 3, 0xc5ab81, 0, true)
  }
  b.block(0, h + 1, 0, w + 2, 3, d + 2, ribbed ? white : ice, 1.3)
  b.block(0, h + 3, 0, w - 7, 3, d - 7, glass)
  if (id === 'scramble')
    for (let i = 0; i < 6; i++) b.block(0, h - 3 - i * 2, 0, w + 2, 0.55, d + 2, ice, 1.35)
}

export function building(id: string, height: number) {
  const b = new Parts()
  switch (id) {
    case 'tower':
      tokyoTower(b)
      break
    case 'skytree':
      skytree(b)
      break
    case 'docomo':
      docomo(b)
      break
    case 'tocho':
      tocho(b)
      break
    case 'nishi':
      for (let i = 0; i < 10; i++) {
        const x = 46 * (i - 5),
          z = -105 * (i % 3),
          h = height - ((i * 53) % 102)
        b.block(x, h / 2, z, 62, h, 67, i % 2 ? 0x7690aa : 0xaca9a5, 0, true)
        b.block(x, h + 3, z, 43, 6, 49, glass)
        b.block(x, h - 2, z, 63, 1, 68, white, 0.74)
        b.beacon(x, h + 8, z, 3)
      }
      break
    default:
      office(b, id, height)
  }
  return b.geometry()
}
