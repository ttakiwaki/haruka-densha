import {
  MeshStandardNodeMaterial,
  type Texture,
  CanvasTexture,
  DoubleSide,
  MeshBasicNodeMaterial,
  SRGBColorSpace,
} from 'three/webgpu'
import {
  attribute,
  smoothstep,
  mix,
  normalWorldGeometry,
  positionLocal,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { night } from '../shaders/sky'

export function brick(stone: Texture) {
  const m = new MeshStandardNodeMaterial()
  const n = normalWorldGeometry,
    p = positionLocal
  const t = vec2(p.x.mul(n.z).sub(p.z.mul(n.x)), p.y)
  const row = p.y.mul(4.5)
  const cell = vec2(t.x.mul(2.1).add(row.floor().mod(2).mul(0.5)), row)
  const edge = cell.fract().sub(0.5).abs()
  const mortar = smoothstep(0.405, 0.5, edge.x.max(edge.y))
  const grit = texture(stone, t.div(5)).rgb.mul(0.58).add(0.68)
  const color = grit.add(mortar.mul(0.26))
  m.colorNode = color
  m.emissiveNode = color.mul(vec3(0.22, 0.039, 0.013)).mul(night)
  return m
}

export function membrane() {
  const m = new MeshBasicNodeMaterial()
  m.side = DoubleSide
  // Diffuse transmission through fabric, including light from below at night.
  const crease = normalWorldGeometry.z.abs().mul(0.76).add(0.52)
  const weave = positionLocal.x.mul(4).sin().mul(0.03).add(1)
  m.colorNode = mix(vec3(1.32, 1.14, 0.91), vec3(0.94, 0.77, 0.55), night)
    .mul(crease)
    .mul(weave)
  return m
}

export function neon() {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 1024
  const g = c.getContext('2d')!
  const labels = ['電気街', '無線機', '電子部品', '秋葉原', '音響館', 'パソコン', '電器館', '家電市場']
  const colors = ['#ff1958', '#00daff', '#ffb000', '#9d65ff', '#00ecaa', '#178bff', '#ff401e', '#ff4bc8']
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (let i = 0; i < labels.length; i++) {
    const x = i * 256
    g.fillStyle = colors[i]
    g.fillRect(x, 0, 256, 1024)
    g.fillStyle = i % 2 ? '#0c153b' : '#720024'
    g.fillRect(x + 9, 10, 238, 1004)
    g.fillStyle = colors[i]
    g.fillRect(x + 16, 16, 224, 101)
    g.font = '900 59px sans-serif'
    g.fillStyle = '#ffffff'
    g.fillText(['AKIBA', 'RADIO', 'PARTS', 'AKIBA', 'Hi-Fi', 'PC', 'DIGI', 'SALE'][i], x + 128, 73, 202)
    g.font = '900 187px "Hiragino Sans", sans-serif'
    g.fillStyle = i % 2 ? colors[i] : '#fff7e3'
    g.shadowBlur = 18
    g.shadowColor = colors[i]
    for (let j = 0; j < labels[i].length; j++)
      g.fillText(labels[i][j], x + 128, 140 + ((j + 0.5) * 845) / labels[i].length)
    g.shadowBlur = 0
  }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const m = new MeshBasicNodeMaterial()
  m.map = map
  const slot = attribute('bays', 'vec3').x
  const coord = vec2(uv().x.mul(0.974).add(0.013).add(slot).div(8), uv().y)
  m.colorNode = texture(map, coord).rgb.mul(night.mul(0.89).add(1.52))
  return m
}
