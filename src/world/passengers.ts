import {
  Color,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertNodeMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu'
import { mix, positionGeometry, smoothstep, vec3 } from 'three/tsl'
import { chunkAt, sample, span, wrap, type Platforms, type Stop } from './route'
import type { Stream } from './stream'
import type { Service } from '../sim/service'
import {
  buildSlots,
  makeBagGeometry,
  makeHeadGeometry,
  makeLegGeometry,
  makeTorsoGeometry,
  makeUmbrellaGeometry,
  TOTAL_COMMUTERS,
} from './passengerMesh'
import { platformLayout, resolvePassengerState, type PassengerPhase } from './passengerState'

const PLATFORM_TOP_Y = 1.135

/**
 * Lightweight instanced animated Tokyo commuter system (4 draw calls dry, 5 in rain).
 * Anchored dynamically to the active station platform for both Sotomawari and Uchimawari
 * with zero per-frame allocations.
 */
export class Passengers {
  readonly root = new Group()
  private readonly slots = buildSlots()
  private readonly heads: InstancedMesh
  private readonly torsos: InstancedMesh
  private readonly legs: InstancedMesh
  private readonly bags: InstancedMesh
  private readonly umbrellas: InstancedMesh
  private readonly stopByCode = new Map<string, Stop>()
  private readonly maxCount = TOTAL_COMMUTERS

  // Pre-allocated scratch objects for zero-allocation animation loop
  private readonly p = new Vector3()
  private readonly fwd = new Vector3()
  private readonly prev = new Vector3()
  private readonly pos = new Vector3()
  private readonly scale = new Vector3()
  private readonly euler = new Euler()
  private readonly quat = new Quaternion()
  private readonly swingQuat = new Quaternion()
  private readonly legQuat = new Quaternion()
  private readonly xAxis = new Vector3(1, 0, 0)
  private readonly mtx = new Matrix4()
  private readonly hipOffset = new Vector3()
  private readonly bagOffset = new Vector3()
  private readonly hidden = new Matrix4().makeScale(0, 0, 0)
  private clock = 0
  private dwellTimer = 0
  private lastWaiting = false
  private lastStopCode = ''
  private heroPin: { code: string; mode: 'outer-left' | 'outer-right' | 'inner-right'; rain: number } | null = null

  constructor(
    stops: Stop[],
    private platforms: Platforms,
    private isUchimawari: boolean,
    private isSlice = false,
  ) {
    for (const s of stops) this.stopByCode.set(s.code, s)

    // Head+hair uses a TSL split so dark hair caps stay crisp without tinting skin.
    const headMat = new MeshLambertNodeMaterial()
    const hairMask = smoothstep(1.55, 1.58, positionGeometry.y).max(
      smoothstep(0.01, 0.04, positionGeometry.z.negate()).mul(smoothstep(1.41, 1.445, positionGeometry.y)),
    )
    headMat.colorNode = mix(vec3(0.79, 0.60, 0.46), vec3(0.07, 0.06, 0.065), hairMask)
    const coatMat = new MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0.04 })
    const legMat = new MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0.02 })
    const bagMat = new MeshStandardNodeMaterial({ roughness: 0.64, metalness: 0.12 })
    // DoubleSide ensures umbrellas render clearly when viewed from below inside the cab
    const umbMat = new MeshStandardNodeMaterial({
      roughness: 0.34,
      metalness: 0.18,
      side: DoubleSide,
    })

    this.heads = new InstancedMesh(makeHeadGeometry(), headMat, this.maxCount)
    this.torsos = new InstancedMesh(makeTorsoGeometry(), coatMat, this.maxCount)
    // Combine left & right legs into a single InstancedMesh (2xN) to keep total draw calls <= 4 dry / 5 rain.
    this.legs = new InstancedMesh(makeLegGeometry(), legMat, this.maxCount * 2)
    this.bags = new InstancedMesh(makeBagGeometry(), bagMat, this.maxCount)
    this.umbrellas = new InstancedMesh(makeUmbrellaGeometry(), umbMat, this.maxCount)

    const meshes = [this.heads, this.torsos, this.legs, this.bags, this.umbrellas]
    const tint = new Color()
    for (const m of meshes) {
      m.frustumCulled = false
      m.castShadow = false
      m.receiveShadow = true
    }
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]
      this.torsos.setColorAt(i, tint.setHex(slot.coatHex))
      this.legs.setColorAt(i * 2, tint.setHex(slot.trouserHex))
      this.legs.setColorAt(i * 2 + 1, tint.setHex(slot.trouserHex))
      this.bags.setColorAt(i, tint.setHex(slot.bagHex))
      this.umbrellas.setColorAt(i, tint.setHex(slot.umbrellaHex))
      this.heads.setMatrixAt(i, this.hidden)
      this.torsos.setMatrixAt(i, this.hidden)
      this.legs.setMatrixAt(i * 2, this.hidden)
      this.legs.setMatrixAt(i * 2 + 1, this.hidden)
      this.bags.setMatrixAt(i, this.hidden)
      this.umbrellas.setMatrixAt(i, this.hidden)
    }
    this.umbrellas.visible = false
    this.root.add(...meshes)
    this.root.visible = false
  }

  pinForHero(code: string, mode: 'outer-left' | 'outer-right' | 'inner-right', rain = 0) {
    this.heroPin = { code, mode, rain }
  }

  clearHeroPin() {
    this.heroPin = null
  }

  get debugPhase(): PassengerPhase {
    return this.currentPhase
  }
  private currentPhase: PassengerPhase = 'waiting'

  update(world: Stream, service: Service, rainAmount: number, dt: number) {
    this.clock += Math.min(0.1, Math.max(0, dt))

    let activeCode: string
    let distToStop: number
    let mode: 'outer-left' | 'outer-right' | 'inner-right'
    let rain = rainAmount
    let stateWaiting = service.waiting
    let doorsOpen = service.doorsOpen
    let depPhase = service.departure.phase
    let depElapsed = service.departure.elapsed

    if (this.heroPin) {
      activeCode = this.heroPin.code
      mode = this.heroPin.mode
      distToStop = 0
      rain = this.heroPin.rain
      stateWaiting = false
      doorsOpen = false
      depPhase = 'ready'
      depElapsed = 0
    } else {
      const nextStop = service.next
      const nextDist = nextStop.s - service.train.s
      const prevIdx = Math.max(0, service.index - 1)
      const prevStop = service.stops[prevIdx]
      const prevDist = prevStop ? prevStop.s - service.train.s : Infinity
      // Stick to the platform we just departed until >260 m away so waiting commuters stay visible.
      if (!service.waiting && prevStop && Math.abs(prevDist) < 260 && Math.abs(nextDist) > 300) {
        activeCode = prevStop.code
        distToStop = prevDist
      } else {
        activeCode = nextStop.code
        distToStop = nextDist
      }
      const spec = this.platforms[activeCode]
      if (this.isUchimawari) {
        mode = 'inner-right'
      } else if (this.isSlice) {
        // Reverse slice travels along outer track (-dir) with platforms always on the left (+x)
        mode = 'outer-right'
      } else {
        mode = spec?.right ? 'outer-right' : 'outer-left'
      }
    }

    if (stateWaiting && (!this.lastWaiting || this.lastStopCode !== activeCode)) {
      this.dwellTimer = 0
    }
    if (stateWaiting) this.dwellTimer += dt
    this.lastWaiting = stateWaiting
    this.lastStopCode = activeCode

    const snap = resolvePassengerState(
      stateWaiting,
      doorsOpen,
      depPhase,
      this.dwellTimer,
      depElapsed,
      service.departure.boardingDuration,
      service.departure.chorusDuration,
      distToStop,
      service.train.v,
    )
    this.currentPhase = snap.phase
    if (!snap.atPlatform && !this.heroPin) {
      this.root.visible = false
      return
    }

    const stop = this.stopByCode.get(activeCode)
    if (!stop) {
      this.root.visible = false
      return
    }
    this.root.visible = true
    const showUmbrellas = rain > 0.08
    this.umbrellas.visible = showUmbrellas
    const layout = platformLayout(mode)
    const anchor = world.origin.anchor
    const isUchiPlatform = mode === 'inner-right'
    const baseStopS = isUchiPlatform ? stop.s - 210 : stop.s

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]
      // Compute platform-local offset along the track (cw metres from stop.s)
      const dirSign = isUchiPlatform ? -1 : 1
      let along = baseStopS + slot.bayOffset * dirSign
      let lat = layout.queue1X
      let yaw = layout.faceYaw
      let strideAmp = 0
      let visible = true

      if (slot.kind === 'stroll') {
        const patrol = Math.sin(this.clock * slot.strollSpeed * 0.09 * Math.PI * 2 + slot.phaseSeed)
        along = baseStopS + (slot.bayOffset + patrol * slot.strollSpan) * dirSign
        lat = layout.strollX
        const velSign = Math.cos(this.clock * slot.strollSpeed * 0.09 * Math.PI * 2 + slot.phaseSeed) >= 0 ? 1 : -1
        yaw = velSign * dirSign > 0 ? Math.PI : 0
        strideAmp = 0.34
      } else if (slot.kind === 'alight') {
        if (snap.phase === 'alighting') {
          const p = snap.progress
          if (p < 0.38) {
            // Walk straight out of open doorway gap onto platform
            const t = p / 0.38
            lat = layout.doorInsideX + (layout.strollX - layout.doorInsideX) * t
            yaw = layout.faceYaw + Math.PI
            strideAmp = 0.42
          } else {
            // Turn along concourse and walk away toward stairs/exits
            const t = (p - 0.38) / 0.62
            lat = layout.strollX
            along += slot.strollDir * t * slot.strollSpan * dirSign
            yaw = slot.strollDir * dirSign > 0 ? Math.PI : 0
            strideAmp = 0.4
          }
        } else {
          visible = false
        }
      } else {
        // Queued commuters standing in neat two-file lines behind yellow tactile strip
        const queueX = slot.file === 0 ? layout.queue1X : layout.queue2X
        lat = queueX
        yaw = layout.faceYaw
        if (snap.phase === 'boarding') {
          // Stagger boarding wave cleanly across commuters so they stream in smoothly
          const delay = slot.file * 0.28 + (i % 5) * 0.09
          const t = Math.max(0, Math.min(1, (snap.progress - delay) / 0.48))
          if (t >= 0.96) {
            visible = false
          } else if (t > 0) {
            lat = queueX + (layout.doorInsideX - queueX) * t
            strideAmp = 0.36
            if (Math.abs(lat - layout.doorInsideX) < Math.abs(layout.screenDoorX - layout.doorInsideX)) {
              visible = false
            }
          }
        } else if (snap.phase === 'closing') {
          // Boarding halts: anyone remaining stays safely behind the yellow line
          lat = queueX
          yaw = layout.faceYaw
          strideAmp = 0
        }
      }

      if (!visible) {
        this.heads.setMatrixAt(i, this.hidden)
        this.torsos.setMatrixAt(i, this.hidden)
        this.legs.setMatrixAt(i * 2, this.hidden)
        this.legs.setMatrixAt(i * 2 + 1, this.hidden)
        this.bags.setMatrixAt(i, this.hidden)
        if (showUmbrellas) this.umbrellas.setMatrixAt(i, this.hidden)
        continue
      }

      const cwS = wrap(along)
      const chunkId = chunkAt(cwS)
      const node = world.mounted.get(chunkId)
      if (!node) {
        this.heads.setMatrixAt(i, this.hidden)
        this.torsos.setMatrixAt(i, this.hidden)
        this.legs.setMatrixAt(i * 2, this.hidden)
        this.legs.setMatrixAt(i * 2 + 1, this.hidden)
        this.bags.setMatrixAt(i, this.hidden)
        if (showUmbrellas) this.umbrellas.setMatrixAt(i, this.hidden)
        continue
      }

      const k = (cwS / span - chunkId) * 100
      sample(node.chunk, k + 0.05, this.fwd).sub(sample(node.chunk, k - 0.05, this.prev))
      const len = Math.hypot(this.fwd.x, this.fwd.z) || 1
      const tx = this.fwd.x / len
      const tz = this.fwd.z / len
      sample(node.chunk, k, this.p).sub(anchor)

      // Match platform coordinate frame: +lat is CW-right (-tz, +tx)
      const latOffset = lat + (slot.kind === 'stroll' ? 0 : slot.sideJitter * 0.14)
      const alongShift = slot.kind === 'stroll' ? 0 : slot.sideJitter
      const bob = strideAmp > 0 ? Math.abs(Math.sin(this.clock * 6.4 + slot.phaseSeed)) * 0.032 : 0
      const s = slot.heightScale
      this.pos.set(
        this.p.x - tz * latOffset + tx * alongShift,
        this.p.y + PLATFORM_TOP_Y + bob,
        this.p.z + tx * latOffset + tz * alongShift,
      )
      const trackYaw = Math.atan2(-tx, -tz)
      this.euler.set(0, trackYaw + yaw, 0)
      this.quat.setFromEuler(this.euler)
      this.scale.set(s, s, s)
      this.mtx.compose(this.pos, this.quat, this.scale)
      this.heads.setMatrixAt(i, this.mtx)
      this.torsos.setMatrixAt(i, this.mtx)
      if (showUmbrellas) {
        this.umbrellas.setMatrixAt(i, this.mtx)
      }

      if (slot.hasBag) {
        this.bagOffset.set(0.24 * s, 0, 0).applyQuaternion(this.quat).add(this.pos)
        this.mtx.compose(this.bagOffset, this.quat, this.scale)
        this.bags.setMatrixAt(i, this.mtx)
      } else {
        this.bags.setMatrixAt(i, this.hidden)
      }

      const swing = strideAmp > 0 ? Math.sin(this.clock * 6.4 + slot.phaseSeed) * strideAmp : 0
      // Left leg
      this.hipOffset.set(-0.088 * s, 0.77 * s, 0).applyQuaternion(this.quat).add(this.pos)
      this.swingQuat.setFromAxisAngle(this.xAxis, swing)
      this.legQuat.multiplyQuaternions(this.quat, this.swingQuat)
      this.mtx.compose(this.hipOffset, this.legQuat, this.scale)
      this.legs.setMatrixAt(i * 2, this.mtx)
      // Right leg (opposite phase)
      this.hipOffset.set(0.088 * s, 0.77 * s, 0).applyQuaternion(this.quat).add(this.pos)
      this.swingQuat.setFromAxisAngle(this.xAxis, -swing)
      this.legQuat.multiplyQuaternions(this.quat, this.swingQuat)
      this.mtx.compose(this.hipOffset, this.legQuat, this.scale)
      this.legs.setMatrixAt(i * 2 + 1, this.mtx)
    }

    this.heads.instanceMatrix.needsUpdate = true
    this.torsos.instanceMatrix.needsUpdate = true
    this.legs.instanceMatrix.needsUpdate = true
    this.bags.instanceMatrix.needsUpdate = true
    if (showUmbrellas) this.umbrellas.instanceMatrix.needsUpdate = true
  }
}
