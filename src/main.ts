import { Landmarks } from './world/landmarks'
import { cabLook } from './cab/look'
import { Traffic } from './traffic'
import { installAudio } from './audio'
import { launcher } from './ui/launcher'
import { drive } from './ui/drive'
import { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu'
import { atmosphere } from './shaders/sky'
import { pipeline } from './shaders/pipeline'
import { conditions } from './ui/conditions'
import { FrameMeter } from './ui/meter'
import { Stream } from './world/stream'
import { materials } from './world/materials'
import { cab } from './cab/cab'

if (!location.search) await launcher()
else await run()

async function run() {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
  const backend = document.getElementById('backend')!
  const settings = conditions()
  const renderer = new WebGPURenderer({ canvas, antialias: !settings.high })
  const [ride, m] = await Promise.all([drive(), materials(), renderer.init()])
  renderer.initTexture(m.neon.map!)
  const { service, input } = ride
  const scene = new Scene()
  const camera = new PerspectiveCamera(61, 1, 0.25, 6800)
  if (!('isWebGPUBackend' in renderer.backend)) {
    const quality = document.querySelector<HTMLSelectElement>('#quality')!
    quality.value = 'medium'
    quality.disabled = true
    quality.title = 'High requires WebGPU'
    settings.high = false
  }
  const high = settings.high
  const sky = atmosphere(scene, camera, high)
  const world = new Stream(
    ride.start,
    ride.dir,
    m,
    ride.stops,
    ride.platforms,
    ride.excluded,
    ride.roofLimits,
    high ? 1350 : 1000,
  )
  await world.sync(0)
  installAudio(ride, world, settings.clock)
  const traffic = ride.dir > 0 ? new Traffic(world, ride.stops) : undefined
  if (traffic) scene.add(traffic.root)
  const landmarks = new Landmarks(ride.landmarks)
  scene.add(camera, world.root, landmarks.root)
  const { instruments, wipe, redraw, interior } = cab(camera, service)
  interior.add(sky.beam, sky.beam.target)
  const look = cabLook(camera, interior)
  instruments(input.notch)
  const render = pipeline(renderer, scene, camera, sky.sun, high)

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2100000 / (width * height))))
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
  backend.textContent = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL2'
  backend.className = 'ready'
  let displayTick = service.ticks
  let previousNotch = input.notch
  ride.onDisplay = (notch) => {
    if (displayTick === service.ticks && notch === previousNotch) return
    displayTick = service.ticks
    previousNotch = notch
    instruments(notch)
  }
  setInterval(() => {
    void world.sync(service.train.s)
  }, 100)

  const stats = { time: 0, frames: 0, peakCalls: 0, peakMB: 0 }
  if (import.meta.env.DEV) Object.assign(window, { ride, world, stats, settings, traffic, info, camera, landmarks })
  await renderer.setAnimationLoop((now) => {
    const dt = Math.max(0, Math.min(0.25, (now - stats.time) * 0.001))
    const before = service.time
    ride.advance(now)
    const delta = service.time - before || dt
    settings.clock.advance(dt, delta)
    wipe(settings.clock.sweep)
    look.restore()
    world.follow(service.train.s, camera)
    look.apply(dt)
    landmarks.update(world.origin.anchor, camera.position)
    traffic?.update(service.position, delta)
    info.reset()
    sky.update(settings.clock)
    render.render()
    redraw.value = 0
    stats.time = now
    stats.frames++
    stats.peakCalls = Math.max(stats.peakCalls, info.render.drawCalls)
    stats.peakMB = Math.max(stats.peakMB, info.memory.total / 1e6)
    meter.tick(now)
  })
  // Keep DOM writes and number formatting off the animation loop.
  const hud = document.getElementById('hud')!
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
