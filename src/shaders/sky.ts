import {
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  SpotLight,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three/webgpu'
import { dot, mix, positionWorldDirection, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import { smooth, type WeatherClock } from './weather'
import type { QualityConfig } from '../ui/quality'

export const aspect = uniform(1)
export const wiperPhase = uniform(0)
export const wet = uniform(0)
export const night = uniform(0)
export const rain = uniform(0)
export const elapsed = uniform(0)
export const shaftTint = uniform(new Color())
const solar = uniform(new Vector3())
const lunar = uniform(new Vector3())
export const lookAngle = uniform(0)
export const horizon = uniform(new Color())
const zenith = uniform(new Color())
const sunColor = uniform(new Color())

function sky() {
  const dir = positionWorldDirection
  const altitude = dir.y.max(0)
  const mu = dot(dir, solar).clamp(-1, 1)
  // Single-scattering approximation. Long horizon paths, Rayleigh phase
  // and a forward Henyey–Greenstein lobe for aerosols around the sun.
  const path = altitude.mul(-5.8).exp()
  const rayleigh = mu.mul(mu).mul(0.32).add(0.88)
  const mie = mu.mul(-1.64).add(1.6724).pow(-1.5).mul(0.0065)
  const sky = mix(zenith.mul(rayleigh), horizon, path)
  const sun = sunColor.mul(mie.add(smoothstep(0.99979, 0.9999, mu).mul(8)))
  const moonDot = dot(dir, lunar)
  const moon = vec3(0.64, 0.78, 1).mul(
    smoothstep(0.99972, 0.99986, moonDot).mul(2).add(moonDot.max(0).pow(180).mul(0.11)),
  )
  const grid = dir.xz.div(altitude.add(1)).mul(430)
  const seed = dot(grid.floor(), vec2(41.17, 77.35)).sin().mul(1137.3).fract()
  const stars = smoothstep(0.992, 1, seed)
    .mul(smoothstep(0, 0.4, grid.fract().sub(0.5).length()).oneMinus())
    .mul(smoothstep(0.08, 0.36, altitude))
  return sky.add(sun).add(moon.add(stars).mul(night).mul(rain.oneMinus()))
}

export function atmosphere(scene: Scene, camera: PerspectiveCamera, quality: QualityConfig | boolean) {
  const shadows = typeof quality === 'boolean' ? quality : quality.shadows
  const shadowSize = typeof quality === 'boolean' ? 1536 : quality.shadowMapSize
  const baseFogDensity = typeof quality === 'boolean' ? (quality ? 0.00222 : 0.00282) : quality.fogDensity
  const sun = new DirectionalLight()
  const ambient = new HemisphereLight()
  const beam = new SpotLight(0xfff1d7, 0, 110, 0.39, 0.85, 1.65)
  beam.position.set(0, -0.75, -1.55)
  beam.target.position.set(0, -0.25, -25)
  camera.add(beam, beam.target)
  scene.add(sun, sun.target, ambient)
  scene.backgroundNode = sky()
  const fog = new FogExp2(0xffffff)
  scene.fog = fog
  if (shadows && shadowSize > 0) {
    sun.castShadow = true
    sun.shadow.mapSize.set(shadowSize, shadowSize)
    Object.assign(sun.shadow.camera, { left: -91, right: 91, top: 91, bottom: -91, near: 1, far: 420 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = 0.08
    sun.shadow.bias = -0.00018
  }
  const ahead = new Vector3()
  const warm = new Color(0xff8426),
    noon = new Color(0xfff2da)
  const daySky = new Color(0x448dd0),
    duskSky = new Color(0x654c79),
    nightSky = new Color(0x07122e)
  const dayHaze = new Color(0xd6e1e9),
    duskHaze = new Color(0xff9126),
    cityGlow = new Color(0x594665)
  const storm = new Color(0x71818e),
    stormNight = new Color(0x2c384c)
  const skyLight = new Color(0xd9ebff),
    twilight = new Color(0xffcab4),
    navy = new Color(0x809acf)
  const ground = new Color(0x8b93a1),
    dark = new Color(0x485179)
  function update(clock: WeatherClock) {
    const a = ((clock.hour - 12) * Math.PI) / 12
    const y = Math.cos(a)
    const day = smooth(-0.135, 0.105, y)
    const gold = 1 - smooth(0.14, 0.47, y)
    const clear = 1 - clock.rain
    const light = smooth(-0.04, 0.12, y) * clear
    aspect.value = camera.aspect
    wiperPhase.value = clock.phase
    elapsed.value = clock.elapsed
    wet.value = clock.wet
    rain.value = clock.rain
    night.value = 1 - smooth(-0.1, 0.19, y)
    solar.value.set(-Math.sin(a) * 0.64, y * 0.91, -1.1 + y * 1.09).normalize()
    lunar.value.set(Math.sin(a + 0.54), -y * 0.44, -0.8).normalize()
    sun.color.copy(noon).lerp(warm, gold)
    sunColor.value.copy(sun.color).multiplyScalar(light * 1.65)
    shaftTint.value.copy(sun.color).multiplyScalar(light * (0.08 + gold * 0.65))
    sun.intensity = light * (2.1 + gold * 0.85)
    camera.getWorldDirection(ahead)
    sun.target.position.copy(camera.position).addScaledVector(ahead, 63)
    sun.position.copy(sun.target.position).addScaledVector(solar.value, 230)
    ambient.color
      .copy(skyLight)
      .lerp(twilight, gold * 0.66)
      .lerp(navy, 1 - day)
    ambient.groundColor.copy(ground).lerp(dark, 1 - day)
    ambient.intensity = 0.57 + day * (1.22 - 0.53 * gold - 0.33 * clock.rain)
    beam.intensity = 132 * night.value + 36 * clock.rain
    horizon.value
      .copy(dayHaze)
      .lerp(duskHaze, gold)
      .lerp(cityGlow, 1 - day)
      .lerp(storm, clock.rain * day)
      .lerp(stormNight, clock.rain * (1 - day))
    zenith.value
      .copy(daySky)
      .lerp(duskSky, gold)
      .lerp(nightSky, 1 - day)
      .lerp(storm, clock.rain * day * 0.86)
      .lerp(stormNight, clock.rain * (1 - day) * 0.55)
    fog.color.copy(horizon.value).multiplyScalar(0.82)
    // Dissolve the farthest active chunk edge smoothly into Tokyo haze / night sky
    // well before the stream visibility cutoff (~1350-1450 m ahead).
    fog.density = baseFogDensity + clock.rain * 0.0026
  }
  return { sun, update, beam }
}
