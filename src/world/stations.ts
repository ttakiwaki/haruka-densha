import { hero } from './heroes'
import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from 'three/webgpu'
import { Batch, type Builder } from './batch'
import type { Platforms, Stop } from './route'

export function board(stop: Stop, next: Stop, kana: string, platform: string) {
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = 480
  const g = c.getContext('2d')!
  const ink = '#142029',
    green = '#008343'
  function rect(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function label(text: string, x: number, y: number, size: number, color = ink, width = 1500) {
    g.fillStyle = color
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = 'bold ' + size + 'px "Hiragino Sans",sans-serif'
    g.fillText(text, x, y, width)
  }
  rect(0, 0, 1536, 480, '#fffffa')
  rect(0, 277, 1536, 96, green)
  rect(0, 277, 95, 96, '#91ca35')
  rect(1330, 277, 206, 96, '#91ca35')
  g.fillStyle = green
  g.beginPath()
  g.moveTo(1330, 277)
  g.lineTo(1420, 325)
  g.lineTo(1330, 373)
  g.fill()
  label(stop.name.split('').join(' '), 765, 110, 152, ink, 978)
  label(kana, 755, 229, 62)
  label(stop.nameEn, 538, 433, 82, ink, 930)
  label(next.name, 1110, 329, 64, 'white', 425)
  label(next.nameEn, 1265, 424, 42, ink, 468)
  rect(50, 25, 207, 221, '#88bf36')
  rect(68, 43, 171, 185, 'white')
  label('JY', 154, 93, 66)
  label(stop.code.slice(-2), 154, 174, 100)
  rect(1280, 0, 256, 260, ink)
  label(platform, 1408, 140, 195, 'white', 228)
  label('山手線', 233, 327, 64, 'white')
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return new MeshBasicMaterial({ map })
}

// Sight board a few metres beyond the cab reference, visible at rest.
export function marker() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#19202a'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#ff971e'
  g.fillRect(7, 7, 242, 242)
  g.fillStyle = 'white'
  g.fillRect(28, 28, 200, 200)
  g.fillStyle = '#152032'
  g.font = 'bold 175px Arial'
  g.textAlign = 'center'
  g.fillText('11', 128, 190)
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  return new MeshBasicMaterial({ map })
}

function stopBoard(b: Builder) {
  const face = new Batch()
  b.box(b.metal, -1.85, 1.76, -0.052, 0.065, 1.28, 0.065, 0x505051)
  b.box(b.metal, -1.85, 2.39, 0, 0.41, 0.41, 0.045, 0x313233)
  b.box(face, -1.85, 2.39, 0.04, 0.41, 0.41, 1, 0xffffff)
  b.signs.push({ batch: face, station: -1 })
}

type Module = (b: Builder, i: number) => void

const island: Module = (b) => {
  b.box(b.roof, -4.52, 5.22, 0, 6.3, 0.21, 5.1, 0xbfcbd2)
  for (const sign of [-1, 1])
    b.box(b.metal, -4.7 + sign * 1.32, 4.79, 0, 2.89, 0.16, 0.2, 0xabc9bc, sign * 0.25)
}
const gable: Module = (b) => {
  for (const sign of [-1, 1]) {
    b.box(b.roof, -4.7 + 1.62 * sign, 5.33, 0, 3.36, 0.16, 5.12, 0x898681, -sign * 0.24)
    b.box(b.metal, -4.7 + sign * 1.5, 5.16, 0, 3.2, 0.15, 0.22, 0x894c3e, -sign * 0.24)
  }
  b.box(b.metal, -4.7, 4.69, 0, 6.3, 0.13, 0.15, 0x844a37)
}
const hall: Module = (b, i) => {
  for (const x of [-4.7, 8.7]) {
    b.box(b.roof, x, 7.94, 0, 10, 0.28, 5.18, 0xc4c8c3)
    b.box(b.metal, x, 7.61, 0, 10, 0.4, 0.28, 0x5c686d)
    b.box(b.metal, x, 5.97, 0, 0.31, 3.28, 0.31, 0x656d6e)
    if (x > 0) b.box(b.structure, x, -2.55, 0, 0.65, 14, 0.65, 0xbfc2c1)
    for (const sign of [-1, 1]) b.box(b.metal, x + sign * 1.23, 6.35, 0, 0.2, 3.42, 0.25, 0x798687, sign)
  }
  b.box(b.metal, 2, 7.89, 0, 3.49, 0.09, 0.18, 0x535e62)
  if (i % 3 === 0) b.box(b.metal, 2, 8.06, 0, 3.5, 0.08, 5, 0xd7eef0)
  b.box(b.metal, -4.7, 4.65, 0, 6, 0.19, 0.27, 0x78888a)
}
const crossing: Module = (b, i) => {
  island(b, i)
  if (i >= 16 && i < 25) {
    b.box(b.structure, 2, 8.58, 0, 27, 2.1, 5.25, 0x938e86)
    b.box(b.facade, 2, 12.85, 0, 27, 6.45, 5.04, 0xf6f1dc)
    b.box(b.metal, 2, 10.16, 0, 27.2, 0.55, 5.15, 0xf9c338)
    for (const x of [-8, 11]) b.box(b.structure, x, -0.8, 0, 0.98, 17.6, 1.2, 0xbcbfbe)
  }
}
const styles = { island, hall, gable, crossing }

export function stations(b: Builder, stops: Stop[], platforms: Platforms) {
  for (let j = 0; j < stops.length; j++) {
    const stop = stops[j],
      spec = platforms[stop.code]
    if (!spec) continue
    b.side = spec.right && b.dir > 0 ? -1 : 1
    if (b.stationOffset(stop.s, 5.8)) stopBoard(b)
    const signs = new Batch()
    let hasSign = false
    for (let i = 0; i < 46; i++) {
      if (!b.stationOffset(stop.s, -217.5 + 5 * i)) continue
      const { structure, metal } = b
      if (i % 4 === 0) b.box(structure, -6, -5.28, 0, 1.3, 9.4, 1.5, 0xaaabb0)
      b.box(structure, -4.72, 0.18, 0, 6.1, 1.75, 5.17, 0xd6d2cc)
      b.box(b.platform, -4.72, 1.07, 0, 6.39, 0.12, 5.16, 0xede7d8)
      b.box(metal, -1.65, 1.14, 0, 0.22, 0.04, 5.07, 0xf1ede6)
      b.box(metal, -2.42, 1.143, 0, 0.41, 0.035, 5.07, 0xffc124)
      b.box(metal, -2.42, 1.162, 0, 0.044, 0.012, 5.07, 0xac762e)
      // Sliding gates, fixed housings and Yamanote line band.
      if (i < 44) {
        b.box(metal, -1.83, 1.78, 0, 0.23, 1.31, 2.92, 0xe1e1d9)
        b.box(metal, -1.83, 1.66, 0, 0.13, 1.06, 5.06, 0x667479)
        b.box(metal, -1.83, 2.16, 0, 0.252, 0.19, 5.04, 0x8cbf30)
        b.box(metal, -1.83, 2.44, 0, 0.25, 0.08, 2.93, 0x424949)
        b.box(metal, -1.83, 1.68, 2.45, 0.16, 1.08, 0.06, 0x242f37)
      }
      b.box(metal, -4.7, 2.86, 0, 0.28, 3.54, 0.34, 0xdddcd2)
      b.box(metal, -4.7, 2.51, 0, 0.31, 0.3, 0.37, 0x88c135)
      b.box(metal, -1.61, 4.83, 0, 0.16, 0.35, 5.04, 0x536065)
      b.box(b.lamps, -2.28, 4.49, 0, 0.29, 0.09, 4.34, 0xfffff9)
      b.box(metal, -2.28, 4.79, 0, 0.06, 0.59, 0.06, 0x5b666b)
      if (i % 3 === 0) {
        // Equipment enclosure and louvres, set back from the tactile strip.
        b.box(metal, -5.49, 2.06, 1, 0.86, 1.86, 1.6, 0xa6b1b3)
        b.box(metal, -5.49, 3, 1, 0.94, 0.07, 1.68, 0x535d68)
        for (let j = 0; j < 5; j++) b.box(metal, -5.05, 1.5 + j * 0.065, 1, 0.027, 0.028, 1.27, 0x596771)
      }
      if (!hero(b,stop.code,i)) styles[stop.code==='JY03'?'island':spec.style](b,i)
      if (i % 6 === 3) {
        hasSign = true
        b.box(metal, -3.85, 3.59, 0.24, 3.62, 1.16, 0.14, 0x252b2b)
        for (const x of [-4.97, -2.72]) b.box(metal, x, 4.37, 0.24, 0.044, 0.56, 0.044, 0x313736)
        b.box(signs, -3.85, 3.59, 0.33, 3.52, 1.1, 1, 0xffffff)
      }
    }
    b.side = 1
    if (hasSign) b.signs.push({ batch: signs, station: j })
  }
}
