import {
  DirectionalLight, HemisphereLight, OrthographicCamera, RenderPipeline, Scene, WebGPURenderer,
} from 'three/webgpu'
import { pass } from 'three/tsl'
import { FrameMeter } from './ui/meter'
import { createTrack } from './world/track'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const backend = document.getElementById('backend')!
const renderer = new WebGPURenderer({ canvas, alpha: true, antialias: true })
await renderer.init()
backend.textContent = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL2'
backend.className = 'ready'

const scene = new Scene()
const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 50)
camera.position.set(6, 6, 9)
camera.lookAt(0, 0, 0)
const sun = new DirectionalLight(0xfff6ed, 2.4)
sun.position.set(-3, 7, 4)
const track = createTrack()
scene.add(track, sun, new HemisphereLight(0xe0efff, 0x8da2be, 1.65))
const pipeline = new RenderPipeline(renderer, pass(scene, camera).getTextureNode())

function resize() {
  const { clientWidth: width, clientHeight: height } = canvas
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.setSize(width, height, false)
  camera.left = -width / height
  camera.right = width / height
  camera.zoom = Math.min(width / height / 5.4, 1 / 4.5)
  camera.updateProjectionMatrix()
}
resize()
window.addEventListener('resize', resize)

const meter = new FrameMeter()
const { info } = renderer
info.autoReset = false
await renderer.setAnimationLoop((now) => {
  track.rotation.y = Math.sin(now * 0.00045) * 0.095
  info.reset()
  pipeline.render()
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
