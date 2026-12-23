import { span, wrap, type Chunk, type Platforms, type Stop } from './route'

export const pitch = span / 100
export const outer = 0,
  opposing = 1,
  keihin = 2,
  bullet = 3
export const height = [0, 0, 0, 2.5]
export const gauge = [0.57, 0.57, 0.57, 0.754]

// The OSM fragments include crossovers, sidings and disconnected terminal
// tracks. Use them for corridor occupancy, with continuous procedural axes.
export class Lanes {
  readonly count: number
  private offset = new Float64Array(101)
  constructor(chunk: Chunk, stops: Stop[], platforms: Platforms, dir: number) {
    const local = chunk.rails.some((r) => r.tags.name?.endsWith('京浜東北線'))
    const express = chunk.rails.some((r) => r.tags.name?.endsWith('新幹線'))
    this.count = dir < 0 ? 2 : express ? 4 : local ? 3 : 2
    this.local = local && dir > 0
    this.offset.fill(4.4)
    if (dir < 0) return
    for (const stop of stops) {
      if (!platforms[stop.code]) continue
      for (let i = 0; i <= 100; i++) {
        const d = Math.abs(wrap((chunk.id * 100 + i) * pitch - stop.s + 105 + 17250) - 17250)
        // Open out at every station for an inner-track platform on Uchimawari's right
        // (symmetric island for right=true; dedicated inner platform for right=false).
        const t = Math.max(0, Math.min(1, (330 - d) / 200))
        this.offset[i] = Math.max(this.offset[i], 4.4 + 6.1 * t * t * (3 - 2 * t))
      }
    }
  }
  readonly local: boolean
  has(lane: number) {
    return lane === keihin ? this.local : lane < this.count
  }
  x(lane: number, k: number) {
    if (lane === outer) return 0
    if (lane === keihin) return 15.7
    if (lane === bullet) return 20.8
    const i = Math.min(99, Math.max(0, Math.floor(k)))
    return this.offset[i] + (this.offset[i + 1] - this.offset[i]) * (k - i)
  }
}
