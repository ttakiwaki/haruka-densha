import { Landmarks } from './world/landmarks'
import { Passengers } from './world/passengers'
import { cabLook } from './cab/look'
import { Traffic } from './traffic'
import { installAudio } from './audio'
import { launcher } from './ui/launcher'
import { drive } from './ui/drive'
import { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu'
import { atmosphere } from './shaders/sky'
import { pipeline } from './shaders/pipeline'
import { conditions } from './ui/conditions'
import { installDrivingShortcuts } from './ui/pause'
import { getQualityConfig } from './ui/quality'
import { createStopFeedback } from './ui/scorecard'
import { applyThemeCssVars } from './ui/theme'
import { FrameMeter } from './ui/meter'
import { Stream } from './world/stream'
import { materials } from './world/materials'
import { cab } from './cab/cab'

if (!location.search) await launcher()
else await run()

async function run() {
  applyThemeCssVars()
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
  const backend = document.getElementById('backend')!
  const qualityReadout = document.getElementById('hud-quality')
  const settings = conditions()
  const initialConfig = getQualityConfig(settings.quality, true)
  const renderer = new WebGPURenderer({ canvas, antialias: initialConfig.antialias })
  const [ride, m] = await Promise.all([drive(), materials(), renderer.init()])
  renderer.initTexture(m.neon.map!)
  const { service, input } = ride
  const scene = new Scene()
  const camera = new PerspectiveCamera(61, 1, 0.25, 6800)
  const isWebGPU = 'isWebGPUBackend' in renderer.backend
  const qCfg = getQualityConfig(settings.quality, isWebGPU)
  settings.high = qCfg.effectivePreset === 'high'
  const sky = atmosphere(scene, camera, qCfg)
  const world = new Stream(
    ride.start,
    ride.dir,
    m,
    ride.stops,
    ride.platforms,
    ride.excluded,
    ride.roofLimits,
    qCfg.range,
    ride.inner,
  )
  await world.sync(0)
  const audioCtrl = installAudio(ride, world, settings.clock)
  const traffic = ride.mode !== 'slice' ? new Traffic(world, ride.stops, ride.mode === 'uchimawari') : undefined
  if (traffic) scene.add(traffic.root)
  const passengers = new Passengers(
    ride.stops,
    ride.platforms,
    ride.mode === 'uchimawari',
    ride.mode === 'slice',
  )
  const landmarks = new Landmarks(ride.landmarks)
  scene.add(camera, world.root, landmarks.root, passengers.root)
  const { instruments, wipe, redraw, interior } = cab(camera, service)
  interior.add(sky.beam, sky.beam.target)
  const look = cabLook(camera, interior)
  instruments(input.notch)
  const render = pipeline(renderer, scene, camera, sky.sun, qCfg)

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas
    const pixelRatio = Math.min(devicePixelRatio, qCfg.maxDpr, Math.sqrt(qCfg.maxPixels / (width * height)))
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  world.follow(0, camera)
  const meter = new FrameMeter()
  const { info } = renderer
  info.autoReset = false
  const backendName = isWebGPU ? 'WebGPU' : 'WebGL2'
  backend.textContent = backendName
  backend.className = 'ready'
  if (qualityReadout) {
    qualityReadout.textContent = qCfg.downgradedForWebGL2
      ? `${qCfg.effectivePreset} (${backendName})`
      : qCfg.effectivePreset
  }
  let displayTick = service.ticks
  let previousNotch = input.notch
  let previousGate = service.departure.stateKey
  ride.onDisplay = (notch) => {
    const gate = service.departure.stateKey
    if (displayTick === service.ticks && notch === previousNotch && gate === previousGate) return
    displayTick = service.ticks
    previousNotch = notch
    previousGate = gate
    instruments(notch)
  }
  setInterval(() => {
    void world.sync(service.train.s)
  }, 100)

  const stats = {
    time: 0,
    frames: 0,
    peakCalls: 0,
    peakMB: 0,
    backend: backendName,
    quality: qCfg.effectivePreset,
    requestedQuality: qCfg.preset,
    downgradedForWebGL2: qCfg.downgradedForWebGL2,
    range: qCfg.range,
    shadows: qCfg.shadows,
    shadowMapSize: qCfg.shadowMapSize,
    postFx: qCfg.postFx,
    maxDpr: qCfg.maxDpr,
    pixelRatio: renderer.getPixelRatio(),
  }
  let lastOverrunTeleports = service.overrunTeleports
  let heroOverride:
    | {
        active: boolean
        followS: number
        apply: (cam: PerspectiveCamera) => void
      }
    | undefined
  const dirLabel = ride.mode === 'slice' ? 'Tokyo → Akihabara' : ride.mode === 'uchimawari' ? '内回り · Uchimawari' : '外回り · Sotomawari'
  const feedback = createStopFeedback(service, dirLabel)
  if (import.meta.env.DEV) {
    Object.assign(window, { ride, world, stats, settings, traffic, info, camera, landmarks, passengers, feedback })
    if (new URLSearchParams(location.search).get('heroShot') === '1') {
      document.body.classList.add('hero-shot')
      interior.visible = false
      const [{ InstancedMesh, Matrix4, Vector3 }, { chunkAt, sample, span, wrap }, lanes, cars] =
        await Promise.all([
          import('three/webgpu'),
          import('./world/route'),
          import('./world/lanes'),
          import('./traffic/car'),
        ])
      const mat = cars.paint()
      const meshes = [0, 1, -1].map((end) => {
        const mesh = new InstancedMesh(cars.car(lanes.opposing, end), mat, end ? 1 : 12)
        mesh.frustumCulled = false
        mesh.count = 0
        scene.add(mesh)
        return mesh
      })
      const up = new Vector3(0, 1, 0)
      const pt = (cwS: number, lane: number, out: InstanceType<typeof Vector3>) => {
        const w = wrap(cwS)
        const id = chunkAt(w)
        const node = world.mounted.get(id)
        if (!node) return false
        const k = (w / span - id) * 100
        const t = new Vector3()
        sample(node.chunk, k + 0.05, t).sub(sample(node.chunk, k - 0.05, out))
        const x = node.lanes.x(lane, k) / Math.hypot(t.x, t.z)
        sample(node.chunk, k, out).sub(world.origin.anchor)
        out.x -= t.z * x
        out.z += t.x * x
        out.y += lanes.height[lane]
        return true
      }
      const railPt = (cwS: number, lateral: number, yOff: number, out: InstanceType<typeof Vector3>) => {
        const w = wrap(cwS)
        const id = chunkAt(w)
        const node = world.mounted.get(id)
        if (!node) return false
        const k = (w / span - id) * 100
        const t = new Vector3()
        sample(node.chunk, k + 0.05, t).sub(sample(node.chunk, k - 0.05, out))
        const len = Math.hypot(t.x, t.z) || 1
        sample(node.chunk, k, out).sub(world.origin.anchor)
        out.x -= (t.z * lateral) / len
        out.z += (t.x * lateral) / len
        out.y += yOff
        return true
      }
      let cfg = {
        lane: 0,
        headCwS: 0,
        cars: 11,
        dir: 1,
        camCwS: 0,
        camLat: -4,
        camY: 2.2,
        targetCwS: 0,
        targetLat: 0,
        targetY: 2.1,
        fov: 42,
      }
      heroOverride = {
        active: false,
        followS: 0,
        apply(cam: PerspectiveCamera) {
          const front = new Vector3()
          const back = new Vector3()
          const scale = new Vector3(1, 1, 1)
          const mtx = new Matrix4()
          for (const msh of meshes) msh.count = 0
          const size = 20
          for (let j = 0; j < cfg.cars; j++) {
            const a = cfg.headCwS - cfg.dir * j * size
            if (!pt(a, cfg.lane, front) || !pt(a - cfg.dir * size, cfg.lane, back)) continue
            const tail = j === cfg.cars - 1
            const msh = meshes[j === 0 ? 1 : tail ? 2 : 0]
            scale.z = front.distanceTo(back) / size
            mtx.identity()
            if (tail) mtx.lookAt(front, back, up)
            else mtx.lookAt(back, front, up)
            mtx.scale(scale).setPosition(front.lerp(back, 0.5))
            msh.setMatrixAt(msh.count++, mtx)
          }
          for (const msh of meshes) if (msh.count) msh.instanceMatrix.needsUpdate = true
          const p = new Vector3()
          const tgt = new Vector3()
          railPt(cfg.camCwS, cfg.camLat, cfg.camY, p)
          railPt(cfg.targetCwS, cfg.targetLat, cfg.targetY, tgt)
          cam.position.copy(p)
          cam.lookAt(tgt)
          if (cam.fov !== cfg.fov) {
            cam.fov = cfg.fov
            cam.updateProjectionMatrix()
          }
        },
      }
      Object.assign(window, {
        __hero: {
          set: async (next: Partial<typeof cfg> & { hour?: number; weather?: 'clear' | 'rain'; hideTraffic?: boolean; commuters?: { code: string; mode: 'outer-left' | 'outer-right' | 'inner-right'; rain?: number } }) => {
            if (next.hour !== undefined) settings.clock.hour = next.hour
            if (next.weather !== undefined) {
              settings.clock.mode = next.weather
              settings.clock.rain = settings.clock.wet = next.weather === 'rain' ? 1 : 0
            }
            if (next.hideTraffic && traffic) traffic.root.visible = false
            if (next.commuters) passengers.pinForHero(next.commuters.code, next.commuters.mode, next.commuters.rain ?? 0)
            cfg = { ...cfg, ...next }
            const followDist = ride.dir * (cfg.headCwS - ride.start)
            heroOverride!.followS = wrap(followDist)
            await world.sync(heroOverride!.followS)
            heroOverride!.active = true
          },
          getLaneX: (cwS: number, lane: number) => {
            const w = wrap(cwS)
            const id = chunkAt(w)
            return world.mounted.get(id)?.lanes.x(lane, (w / span - id) * 100) ?? 0
          },
        },
      })
    }
  }
  await renderer.setAnimationLoop((now) => {
    const paused = ride.paused
    const dt = paused ? 0 : Math.max(0, Math.min(0.25, (now - stats.time) * 0.001))
    const before = service.time
    ride.advance(now)
    if (!paused && service.overrunTeleports !== lastOverrunTeleports) {
      lastOverrunTeleports = service.overrunTeleports
      input.set(0)
      ride.showOverrunToast(service.lastOverrunCode)
      world.resync(service.train.s, camera)
      previousGate = -1
    }
    if (!paused) ride.onAudioSync()
    if (previousGate !== service.departure.stateKey) {
      displayTick = service.ticks
      previousNotch = input.notch
      previousGate = service.departure.stateKey
      instruments(input.notch)
    }
    const delta = paused ? 0 : service.time - before || dt
    if (!paused) {
      settings.clock.advance(dt, delta)
      wipe(settings.clock.sweep)
    }
    if (heroOverride?.active) {
      world.follow(heroOverride.followS, camera)
      heroOverride.apply(camera)
    } else if (!paused) {
      look.restore()
      world.follow(service.train.s, camera)
      look.apply(dt)
    }
    landmarks.update(world.origin.anchor, camera.position)
    if (!paused && !heroOverride?.active) traffic?.update(world.cw, delta)
    if (!paused) passengers.update(world, service, settings.clock.rain, dt)
    feedback.sync()
    info.reset()
    sky.update(settings.clock)
    render.render()
    redraw.value = 0
    stats.time = now
    stats.frames++
    stats.pixelRatio = renderer.getPixelRatio()
    stats.peakCalls = Math.max(stats.peakCalls, info.render.drawCalls)
    stats.peakMB = Math.max(stats.peakMB, info.memory.total / 1e6)
    if (!paused) meter.tick(now)
  })
  installDrivingShortcuts(
    (paused) => {
      ride.setPaused(paused)
      audioCtrl.setPaused(paused)
    },
    () => feedback.showScorecard(),
  )
  // Keep DOM writes and number formatting off the animation loop.
  const hud = document.getElementById('hud')!
  hud.dataset.quality = qCfg.effectivePreset
  hud.dataset.backend = backendName
  setInterval(() => {
    if (!meter.samples) return
    document.getElementById('fps')!.textContent = meter.fps.toFixed(0)
    document.getElementById('ms')!.textContent = meter.ms.toFixed(2)
    document.getElementById('calls')!.textContent = String(info.render.drawCalls)
    document.getElementById('triangles')!.textContent = String(info.render.triangles)
    document.getElementById('memory')!.textContent = (info.memory.total / 1e6).toFixed(2)
    hud.dataset.samples = String(meter.samples)
  }, 500)
}
