import { Vector3 } from 'three/webgpu'
import type { Station } from '../sim/service'

export type { RouteDirection } from '../sim/service'

export interface Stop extends Station {
  name: string
  ll: number[]
  platform?: string
}
export type Platforms = Record<
  string,
  {
    kana: string
    inner?: string
    outer?: string
    right?: boolean
    style: 'hall' | 'gable' | 'crossing' | 'island'
  }
>
export interface Knot {
  s?: number
  x: number
  y: number
  z: number
}
export interface ChunkEnv {
  green?: { k: string; r: [number, number][] }[]
  treeRows?: [number, number][][]
  water?: { r: [number, number][] }[]
  rivers?: { k: 'river' | 'canal'; w: number; p: [number, number][] }[]
  roads?: { k: string; b: boolean; l: number; w: number; p: [number, number][] }[]
  yards?: { r: [number, number][] }[]
  crossings?: [number, number][]
  walls?: { k: 'retaining' | 'cliff' | 'embankment'; p: [number, number][] }[]
}
export interface Chunk {
  portals?: { line: 'express' | 'local'; edge: -1 | 1 }[]
  rails: { tags: { name?: string } }[]
  structures: { start: number; end: number; tags: Record<string, string> }[]
  id: number
  before: Knot
  after: Knot
  track: Knot[]
  buildings: { id: string; outer: [number, number][][]; tags: Record<string, string> }[]
  env?: ChunkEnv
}
export const length = 34500
export const span = length / 70
export const wrap = (s: number) => ((s % length) + length) % length
export const chunkAt = (s: number) => Math.min(69, Math.floor(wrap(s) / span))

export function windowAt(s: number, direction: number) {
  const first = Math.floor((s - (direction > 0 ? 300 : 1500)) / span)
  const last = Math.floor((s + (direction > 0 ? 1500 : 300)) / span)
  return Array.from({ length: last - first + 1 }, (_, i) => (((first + i) % 70) + 70) % 70)
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

// Parameter in knot intervals. Ghost knots give adjacent chunks identical tangents.
export function sample(chunk: Chunk, k: number, out: Vector3) {
  const p = chunk.track
  const i = Math.min(99, Math.max(0, Math.floor(k)))
  const t = k - i
  const a = p[i - 1] ?? chunk.before,
    b = p[i],
    c = p[i + 1],
    d = p[i + 2] ?? chunk.after
  return out.set(cubic(a.x, b.x, c.x, d.x, t), cubic(a.y, b.y, c.y, d.y, t), cubic(a.z, b.z, c.z, d.z, t))
}

export class Origin {
  readonly anchor = new Vector3()
  private cell = -1
  update(distance: number, position: Vector3) {
    const next = Math.floor(distance / 500)
    if (next === this.cell) return false
    this.cell = next
    this.anchor.copy(position)
    return true
  }
}
