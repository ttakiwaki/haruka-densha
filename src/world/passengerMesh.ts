import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Realistic Tokyo commuter palettes (muted wool coats, navy/charcoal suits, beige trenches, crisp shirts)
const COAT_PALETTE = [
  0x2c333c, 0x1d2b45, 0x3f4650, 0xbba68a, 0x9c805d,
  0x36424e, 0xd8e1ea, 0x8ea9c4, 0x465143, 0x25282e,
  0x59323b, 0x676b70, 0x24344c, 0xcabaa4, 0x49403c,
]
const TROUSER_PALETTE = [0x1e2127, 0x252b36, 0x2e2e32, 0x191d24, 0x36322f]
const BAG_PALETTE = [0x1e1a18, 0x3a2a20, 0x262c34, 0x4a3b2c, 0x1a1e24]
const UMBRELLA_PALETTE = [0x384354, 0x454f5e, 0x566270, 0x493c4d, 0x9aa9b8]

export interface CommuterSlot {
  kind: 'queue' | 'alight' | 'stroll'
  bayOffset: number // offset in metres relative to stop.s (aligned with open doorway gaps!)
  file: 0 | 1 // 0 = front file, 1 = second file
  sideJitter: number // lateral stagger within doorway width (<= 0.56 m so zero clipping)
  heightScale: number
  phaseSeed: number
  strollSpeed: number
  strollDir: 1 | -1
  strollSpan: number
  hasBag: boolean
  coatHex: number
  trouserHex: number
  bagHex: number
  umbrellaHex: number
}

export const TOTAL_COMMUTERS = 72

export function makeHeadGeometry() {
  const neck = new CylinderGeometry(0.045, 0.056, 0.09, 7).translate(0, 1.385, 0)
  const head = new SphereGeometry(0.106, 12, 10).scale(0.90, 1.10, 0.96).translate(0, 1.52, 0)
  return mergeGeometries([neck, head])!
}

export function makeTorsoGeometry() {
  // Seamless sculpted coat/suit torso with rounded shoulder joints, tapered arms, and hands
  const coat = new CylinderGeometry(0.155, 0.148, 0.52, 12).scale(1.12, 1, 0.66).translate(0, 1.07, 0)
  const shoulders = new SphereGeometry(0.165, 12, 7).scale(1.22, 0.42, 0.68).translate(0, 1.30, 0)
  const hem = new CylinderGeometry(0.148, 0.164, 0.14, 12).scale(1.12, 1, 0.68).translate(0, 0.77, 0)
  const shL = new SphereGeometry(0.052, 8, 6).translate(-0.18, 1.27, 0)
  const shR = new SphereGeometry(0.052, 8, 6).translate(0.18, 1.27, 0)
  const armL = new CylinderGeometry(0.045, 0.036, 0.46, 8).rotateZ(0.04).translate(-0.19, 1.04, 0)
  const armR = new CylinderGeometry(0.045, 0.036, 0.46, 8).rotateZ(-0.04).translate(0.19, 1.04, 0)
  const handL = new SphereGeometry(0.032, 7, 5).translate(-0.20, 0.80, 0.01)
  const handR = new SphereGeometry(0.032, 7, 5).translate(0.20, 0.80, 0.01)
  return mergeGeometries([coat, shoulders, hem, shL, shR, armL, armR, handL, handR])!
}

export function makeLegGeometry() {
  // Pivot at hip (y = 0) with tapered trouser legs and low-profile rounded shoes
  const thigh = new CylinderGeometry(0.064, 0.048, 0.72, 8).scale(1.0, 1.0, 1.06).translate(0, -0.36, 0)
  const shoe = new SphereGeometry(0.062, 8, 5).scale(0.92, 0.52, 1.58).translate(0, -0.735, 0.042)
  return mergeGeometries([thigh, shoe])!
}

export function makeBagGeometry() {
  // Compact slim commuter briefcase / tote carried naturally at hand height
  return new BoxGeometry(0.065, 0.22, 0.27).translate(0, 0.73, 0.04)
}

export function makeUmbrellaGeometry() {
  const shaft = new CylinderGeometry(0.012, 0.012, 0.78, 5).translate(0, 1.56, 0)
  // Double-sided dome seated cleanly above the head so undersides stay visible from cab height
  const dome = new SphereGeometry(0.52, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.48)
    .scale(1, 0.44, 1)
    .translate(0, 1.90, 0)
  return mergeGeometries([shaft, dome])!
}

export function buildSlots(): CommuterSlot[] {
  let seed = 20261222
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)]
  const slots: CommuterSlot[] = []

  // Open screen-door gaps are centered at stop.s - 215 + 5 * k (k = 0..42), each 2.08 m wide.
  const queueBays = [1, 2, 3, 5, 6, 8, 10, 12, 14, 17, 19, 22, 25, 28, 31, 34, 37, 39, 41, 42]
  for (let i = 0; i < 44; i++) {
    const bayIdx = queueBays[i % queueBays.length]
    const file = (i >= queueBays.length ? 1 : 0) as 0 | 1
    const bayOffset = -215 + bayIdx * 5
    const jitter = (i % 2 === 0 ? -0.38 : 0.38) + (rand() - 0.5) * 0.14
    slots.push({
      kind: 'queue',
      bayOffset,
      file,
      sideJitter: Math.max(-0.56, Math.min(0.56, jitter)),
      heightScale: 0.94 + rand() * 0.11,
      phaseSeed: rand() * Math.PI * 2,
      strollSpeed: 0,
      strollDir: 1,
      strollSpan: 0,
      hasBag: rand() < 0.72,
      coatHex: pick(COAT_PALETTE),
      trouserHex: pick(TROUSER_PALETTE),
      bagHex: pick(BAG_PALETTE),
      umbrellaHex: pick(UMBRELLA_PALETTE),
    })
  }

  // Alighting commuters who step out of open doors when the train stops & walk toward exits
  const alightBays = [2, 6, 11, 15, 19, 24, 28, 32, 36, 38, 40, 41, 42, 37, 30, 21]
  for (let i = 0; i < 16; i++) {
    const bayOffset = -215 + alightBays[i] * 5
    slots.push({
      kind: 'alight',
      bayOffset,
      file: 0,
      sideJitter: (rand() - 0.5) * 0.44,
      heightScale: 0.93 + rand() * 0.12,
      phaseSeed: rand() * Math.PI * 2,
      strollSpeed: 1.2 + rand() * 0.4,
      strollDir: i % 2 === 0 ? -1 : 1,
      strollSpan: 12 + rand() * 14,
      hasBag: rand() < 0.78,
      coatHex: pick(COAT_PALETTE),
      trouserHex: pick(TROUSER_PALETTE),
      bagHex: pick(BAG_PALETTE),
      umbrellaHex: pick(UMBRELLA_PALETTE),
    })
  }

  // Leisurely concourse strollers walking safely behind queues
  for (let i = 0; i < 12; i++) {
    const bayOffset = -200 + i * 17
    slots.push({
      kind: 'stroll',
      bayOffset,
      file: 0,
      sideJitter: 0,
      heightScale: 0.95 + rand() * 0.1,
      phaseSeed: rand() * Math.PI * 2,
      strollSpeed: 0.75 + rand() * 0.4,
      strollDir: i % 2 === 0 ? 1 : -1,
      strollSpan: 18 + rand() * 16,
      hasBag: rand() < 0.65,
      coatHex: pick(COAT_PALETTE),
      trouserHex: pick(TROUSER_PALETTE),
      bagHex: pick(BAG_PALETTE),
      umbrellaHex: pick(UMBRELLA_PALETTE),
    })
  }
  return slots
}
