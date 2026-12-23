import { Batch, Builder } from './batch'
import { Lanes, gauge, height, opposing, keihin, bullet, pitch as step } from './lanes'
import { span, wrap, type Platforms, type Stop } from './route'

export function track(b: Builder, stops: Stop[], lanes: Lanes, platforms?: Platforms) {
  const { metal, structure, gravel } = b
  const ties = new Batch()
  const plates = new Batch()
  const phase = (j: number) => 6.12 - 0.54 * Math.sin((Math.PI * (j % 10)) / 10)
  for (let i = 0; i < 100; i++) {
    const inner = lanes.x(opposing, i + 0.5)
    for (let lane = 0; lane < lanes.count; lane++) {
      if (!lanes.has(lane)) continue
      const a = lanes.x(lane, i),
        c = lanes.x(lane, i + 1),
        y = height[lane]
      b.beam(i, a, y + 5.15, y + 5.15, 0.026, 0.026, 0x2d3133, c)
      b.beam(i, a, y + phase(i), y + phase(i + 1), 0.03, 0.03, 0x343536, c)
      for (const dx of [-gauge[lane], gauge[lane]]) {
        b.beam(i, a + dx, y - 0.152, y - 0.152, 0.15, 0.034, 0x533c32, c + dx)
        b.beam(i, a + dx, y - 0.088, y - 0.088, 0.052, 0.11, 0x895e49, c + dx)
        b.beam(i, a + dx, y - 0.023, y - 0.023, 0.073, 0.046, 0xd7d7cd, c + dx)
      }
      b.beam(i, a, y - 0.433, y - 0.433, 4.26, 0.26, 0xeee8e0, c, gravel)
      b.at(i + 0.5)
      const axis = (a + c) / 2
      const drop = (phase(i) + phase(i + 1)) / 2 - 5.15
      b.box(metal, axis, y + 5.15 + drop / 2, 0, 0.018, drop, 0.018, 0x292c2e)
      if (lane < 2) continue
      b.beam(i, a, y - 1.06, y - 1.06, 4.85, 1.02, 0xa7a6a2, c, structure)
      b.at(i + 0.5)
      if (i % 5 === 0) b.box(structure, axis, y / 2 - 6, 0, 1.9, 9.5 + y, 1.9, 0xbcbec0)
      if (i % 10 === 0) {
        b.box(metal, axis + 2.09, y + 3, 0, 0.2, 7.2, 0.2, 0x747779)
        b.box(metal, axis + 0.81, y + 6.37, 0, 2.7, 0.16, 0.15, 0x55585a)
        b.box(metal, axis, y + 5.84, 0, 0.044, 1.34, 0.055, 0x464443)
      }
    }
    b.at(i + 0.5)
    b.box(structure, inner / 2, -1.06, 0, inner + 6.5, 1.02, step + 0.38, 0xa7a6a2)
    for (const x of [-2.93, inner + 2.93]) {
      b.box(structure, x, -0.19, 0, 0.46, 1.25, step + 0.38, 0xbebdb4)
      b.box(metal, x, 0.47, 0, 0.52, 0.08, step + 0.38, 0x71787a)
      for (const h of [0.78, 1.13]) b.box(metal, x, h, 0, 0.06, 0.06, step + 0.38, 0x576167)
      b.box(metal, x, 0.81, 0, 0.07, 0.74, 0.07, 0x687276)
    }
    if (i % 5 === 0) {
      b.box(structure, inner / 2, -2, 0, inner + 6, 0.95, 2.2, 0x96948f)
      for (const x of [-1.5, inner + 1.5]) b.box(structure, x, -6.68, 0, 1.65, 8.62, 1.65, 0xb9b4af)
    }
    if (i % 10 === 0) {
      b.box(b.road, 0, -10.3, 0, 760, 2.1, 108, 0x919697)
      const s = b.chunk.id * span + (i + 0.5) * step
      // Understorey and retaining wall along the Meiji forest.
      if (s > 6400 && s < 7680) {
        b.box(b.road, -182*b.dir,-9,0,334,2.8,56,0x567044)
        b.box(structure,-15*b.dir,-6.9,0,0.61,4.8,56,0xa39c86)
      }
      const leftPlatform = stops.some(
        (stop) => !platforms?.[stop.code]?.right && wrap((stop.s - s) * b.dir + 14) < 238,
      )
      const left = leftPlatform ? -7.25 : -2.35
      const right = inner + 2.35
      for (const x of [left, right]) {
        for (const offset of [-0.115, 0.115]) b.box(metal, x + offset, 3.34, 0, 0.065, 7.65, 0.25, 0x656965)
        for (let j = 0; j < 10; j++)
          b.box(metal, x, j * 0.755, 0, 0.05, 0.81, 0.075, 0x464d50, j % 2 ? 0.3 : -0.3)
        b.box(structure, x, 0.08, 0, 0.49, 1.02, 0.55, 0xc1c1ba)
        b.box(metal, x, 3.1, 0, 0.34, 0.39, 0.26, 0xf4b332)
      }
      for (const y of [6.48, 7.1])
        b.box(metal, (left + right) / 2, y, 0, right + 0.5 - left, 0.105, 0.23, 0x4f5859)
      for (let j = 0; j < (right - left) / 0.55; j++)
        b.box(metal, right - 0.1 - j * 0.55, 6.79, 0, 0.052, 0.84, 0.06, 0x444d50, j % 2 ? 0.74 : -0.74)
      for (const axis of [0, inner]) {
        b.box(metal, axis, 5.84, 0, 0.044, 1.34, 0.055, 0x464443)
        for (let j = 0; j < 5; j++) b.box(metal, axis, 6.11 + j * 0.066, 0, 0.215, 0.035, 0.215, 0xe7ecde)
        b.box(metal, axis - 0.58, 5.34, 0, 1.23, 0.05, 0.05, 0x404447, -0.27)
        b.box(metal, axis - 0.78, 5.99, 0, 0.04, 1.19, 0.045, 0x404447, -0.69)
      }
    }
    for (let j = 0; j < 8; j++) {
      b.at(i + (j + 0.5) / 8)
      for (let lane = 0; lane < lanes.count; lane++) {
        if (!lanes.has(lane)) continue
        const axis = lanes.x(lane, i + (j + 0.5) / 8)
        b.box(ties, axis, height[lane] - 0.246, 0, 2.25, 0.15, 0.245, j % 3 === 1 ? 0x81766a : 0x938878)
        for (const side of [-gauge[lane], gauge[lane]])
          b.box(plates, axis + side, height[lane] - 0.15, 0, 0.39, 0.058, 0.157, 0x453933)
      }
    }
  }
  // Hide the one-car clipping zone at each limit of the mapped corridor
  // inside a covered way. Keep piers and cladding outside the vehicle gauge.
  if (b.dir > 0)
    for (const portal of b.chunk.portals ?? []) {
      const lane = portal.line === 'local' ? keihin : bullet
      const x = lanes.x(lane, 0),
        y = height[lane]
      for (let j = 0; j < 13; j++) {
        const i = portal.edge < 0 ? j : 99 - j
        b.beam(i, x, y + 6.8, y + 6.8, 4.82, 0.35, 0xaaaeb2, x, structure)
        for (const side of [-1, 1]) {
          const edge = x + side * 2.26
          b.beam(i, edge, y + 3.05, y + 3.05, 0.3, 7.22, 0x949997, edge, structure)
          b.beam(i, edge + side * 0.16, y + 5.9, y + 5.9, 0.06, 0.45, 0x576878)
        }
      }
    }
  return { ties, plates }
}
