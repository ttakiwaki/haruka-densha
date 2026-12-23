import type { Batch, Builder } from './batch'
import type { MeshAcc } from './envGeometry'
import { Lanes, opposing, pitch as step } from './lanes'
import { span, wrap, type Chunk, type Stop } from './route'

// Famous Yamanote recessed cutting / bluff corridors (chunk IDs).
// Note: elevated viaducts (Gotanda/Tokyo/Kanda/Akihabara/Yūrakuchō/Shimbashi/
// Okachimachi/Ebisu/Shibuya) carry OSM `embankment=yes, layer=1` or viaduct piers
// and must NEVER be treated as sunken cuttings with raised side slabs.
export const CUT_CHUNKS = new Set([31, 32, 33, 34, 39, 40, 41, 42, 43, 44])
const HERO_SKIP = new Set(['JY01', 'JY17', 'JY26'])
const EMBANKMENT_HEX = 0x456333

function hasElevatedDeck(chunk: Chunk) {
  return chunk.structures.some(
    (s) => s.tags.bridge || s.tags.viaduct || (s.tags.embankment && Number(s.tags.layer) >= 1),
  )
}

function isViaductAt(chunk: Chunk, s: number) {
  return chunk.structures.some(
    (st) =>
      (st.tags.bridge || st.tags.viaduct || (st.tags.embankment && Number(st.tags.layer) >= 1)) &&
      s >= st.start &&
      s < st.end,
  )
}

function addQuadSkirt(
  ground: MeshAcc,
  x0: number, y0Top: number, z0: number, y0Bot: number,
  x1: number, y1Top: number, z1: number, y1Bot: number,
  flip: boolean,
) {
  if (flip) {
    ground.tri(x0, y0Top, z0, x0, y0Bot, z0, x1, y1Bot, z1, EMBANKMENT_HEX)
    ground.tri(x0, y0Top, z0, x1, y1Bot, z1, x1, y1Top, z1, EMBANKMENT_HEX)
  } else {
    ground.tri(x0, y0Top, z0, x1, y1Bot, z1, x0, y0Bot, z0, EMBANKMENT_HEX)
    ground.tri(x0, y0Top, z0, x1, y1Top, z1, x1, y1Bot, z1, EMBANKMENT_HEX)
  }
}

export function buildCutEmbankments(
  b: Builder,
  lanes: Lanes,
  stops: Stop[],
  ground: MeshAcc,
  nearStation: (s: number, pad?: number) => boolean,
  railClear: (wx: number, wz: number, margin?: number) => boolean,
  addTree: (lx: number, ly: number, lz: number, r: number, h: number, hue?: number) => void,
  rand: () => number,
) {
  const { chunk, origin } = b
  // Never raise cutting slabs on chunks carrying elevated viaducts (`embankment=yes, layer>=1`).
  const isCut =
    !hasElevatedDeck(chunk) &&
    (CUT_CHUNKS.has(chunk.id) || chunk.structures.some((s) => s.tags.cutting === 'yes'))
  if (!isCut) return

  const track = chunk.track
  const env = chunk.env
  const ox = origin.x
  const oz = origin.z
  const activeSeg = new Uint8Array(10)

  for (let seg = 0; seg < 10; seg++) {
    const i = seg * 10
    const s = chunk.id * span + (i + 5) * step
    const inHero = stops.some(
      (st) => HERO_SKIP.has(st.code) && Math.abs(wrap(st.s - s + 17250) - 17250 - 105) < 165,
    )
    if (inHero || isViaductAt(chunk, s)) continue
    const kMid = track[Math.min(track.length - 1, i + 5)]
    const nearRiver = (env?.rivers ?? []).some((rv) =>
      rv.p.some(([rx, rz]) => Math.hypot(rx - kMid.x, rz - kMid.z) < rv.w + 26),
    )
    if (nearRiver) continue
    activeSeg[seg] = 1
  }

  const prevChunkCut = CUT_CHUNKS.has((chunk.id + 69) % 70)
  const nextChunkCut = CUT_CHUNKS.has((chunk.id + 1) % 70)

  for (let seg = 0; seg < 10; seg++) {
    if (!activeSeg[seg]) continue
    const i = seg * 10
    const s = chunk.id * span + (i + 5) * step
    const inStation = nearStation(s, 22)
    const kMid = track[Math.min(track.length - 1, i + 5)]
    const inner = lanes.x(opposing, i + 5)
    b.at(i + 5)
    const rightWall = lanes.count === 4 ? 27.6 : lanes.count === 3 ? 22.4 : inner + 8.6
    const leftWall = -15.6
    const sides: [number, number][] = inStation ? [[rightWall, 1]] : [[leftWall, -1], [rightWall, 1]]
    const next = track[Math.min(track.length - 1, i + 7)]
    const prev = track[Math.max(0, i + 3)]
    const tx = next.x - prev.x, tz = next.z - prev.z, th = Math.hypot(tx, tz) || 1
    const ux = -tz / th, uz = tx / th
    const k0 = track[Math.min(track.length - 1, i)]
    const k1 = track[Math.min(track.length - 1, i + 10)]
    const p0 = track[Math.max(0, i - 1)], n0 = track[Math.min(track.length - 1, i + 1)]
    const t0x = n0.x - p0.x, t0z = n0.z - p0.z, h0 = Math.hypot(t0x, t0z) || 1
    const u0x = -t0z / h0, u0z = t0x / h0
    const p1 = track[Math.max(0, i + 9)], n1 = track[Math.min(track.length - 1, i + 11)]
    const t1x = n1.x - p1.x, t1z = n1.z - p1.z, h1 = Math.hypot(t1x, t1z) || 1
    const u1x = -t1z / h1, u1z = t1x / h1
    const isCutStart = seg === 0 ? !prevChunkCut : !activeSeg[seg - 1]
    const isCutEnd = seg === 9 ? !nextChunkCut : !activeSeg[seg + 1]

    for (const [wx, sgn] of sides) {
      // Solid concrete retaining wall seated to true ground level (-9.3 m).
      b.box(b.structure, wx, -5.0, 0, 1.4, 8.6, step * 10.45, 0x8a8981, sgn * 0.22)
      b.box(b.metal, wx - sgn * 0.85, -0.5, 0, 0.1, 0.82, step * 10.45, 0x525c60)
      const eIn = wx + sgn * 0.6
      const eOut = wx + sgn * 12.5
      const yIn0 = k0.y - origin.y - 0.85
      const yOut0 = k0.y - origin.y + (isCutStart ? -1.4 : 0.55)
      const yIn1 = k1.y - origin.y - 0.85
      const yOut1 = k1.y - origin.y + (isCutEnd ? -1.4 : 0.55)
      const yBot0 = k0.y - origin.y - 9.28
      const yBot1 = k1.y - origin.y - 9.28
      const a0x = k0.x - ox, a0z = k0.z - oz, a1x = k1.x - ox, a1z = k1.z - oz
      const in0x = a0x + u0x * eIn, in0z = a0z + u0z * eIn
      const out0x = a0x + u0x * eOut, out0z = a0z + u0z * eOut
      const in1x = a1x + u1x * eIn, in1z = a1z + u1z * eIn
      const out1x = a1x + u1x * eOut, out1z = a1z + u1z * eOut
      if (sgn > 0) {
        ground.tri(in0x, yIn0, in0z, out1x, yOut1, out1z, in1x, yIn1, in1z, EMBANKMENT_HEX)
        ground.tri(in0x, yIn0, in0z, out0x, yOut0, out0z, out1x, yOut1, out1z, EMBANKMENT_HEX)
        // Outer face normal points +u (away from track) when sgn > 0.
        addQuadSkirt(ground, out0x, yOut0, out0z, yBot0, out1x, yOut1, out1z, yBot1, false)
      } else {
        ground.tri(in0x, yIn0, in0z, in1x, yIn1, in1z, out1x, yOut1, out1z, EMBANKMENT_HEX)
        ground.tri(in0x, yIn0, in0z, out1x, yOut1, out1z, out0x, yOut0, out0z, EMBANKMENT_HEX)
        addQuadSkirt(ground, out0x, yOut0, out0z, yBot0, out1x, yOut1, out1z, yBot1, true)
      }
      // End caps face -tangent at start and +tangent at end (outward toward viewer).
      if (isCutStart) addQuadSkirt(ground, in0x, yIn0, in0z, yBot0, out0x, yOut0, out0z, yBot0, sgn > 0)
      if (isCutEnd) addQuadSkirt(ground, in1x, yIn1, in1z, yBot1, out1x, yOut1, out1z, yBot1, sgn < 0)
      const px = kMid.x + ux * (wx + sgn * 5.8)
      const pz = kMid.z + uz * (wx + sgn * 5.8)
      if (railClear(px, pz, 1)) {
        addTree(px - ox, kMid.y - origin.y - 0.25, pz - oz, 3.6 + rand() * 2.2, 4.2 + rand() * 3.8)
      }
    }
  }
}

// Keep unused Batch import clean check
export type _UnusedBatch = Batch
