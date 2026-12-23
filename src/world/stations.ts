import { hero } from './heroes'
import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from 'three/webgpu'
import { Batch, type Builder } from './batch'
import type { Platforms, Stop } from './route'

export function board(
  stop: Pick<Stop, 'code' | 'name' | 'nameEn'>,
  next: Pick<Stop, 'code' | 'name' | 'nameEn'>,
  kana: string,
  platform: string,
) {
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

// High-visibility JR East 11-car stopping position marker (停止位置目標).
// Rendered unlit via MeshBasicMaterial so it stays sharp in Golden Hour & Rainy Night.
export function marker() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  // Outer dark rim & high-vis safety orange frame
  g.fillStyle = '#141a22'
  g.fillRect(0, 0, 512, 512)
  g.fillStyle = '#ff9212'
  g.fillRect(14, 14, 484, 484)
  // Crisp inner black border around reflective white plate
  g.fillStyle = '#101820'
  g.fillRect(46, 46, 420, 420)
  g.fillStyle = '#f8fafc'
  g.fillRect(62, 62, 388, 388)
  // Subtle diamond chevron corners for authentic JR East sightline contrast
  g.fillStyle = '#ff9212'
  for (const [cx, cy] of [
    [62, 62],
    [450, 62],
    [62, 450],
    [450, 450],
  ]) {
    g.beginPath()
    g.moveTo(cx, cy)
    g.lineTo(cx + (cx < 256 ? 48 : -48), cy)
    g.lineTo(cx, cy + (cy < 256 ? 48 : -48))
    g.closePath()
    g.fill()
  }
  // Bold 11 numeral + crisp 停止位置 band
  g.fillStyle = '#101820'
  g.font = 'bold 286px Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('11', 256, 224)
  g.fillStyle = '#101820'
  g.fillRect(62, 372, 388, 78)
  g.fillStyle = '#ffcf5c'
  g.font = 'bold 46px "Hiragino Sans", sans-serif'
  g.fillText('停止位置', 256, 412)
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return new MeshBasicMaterial({ map })
}

// Places the 3D 停止位置目標 plate + bracket + pole + painted stop-line bars
// at the exact stop coordinate for either track. All plate faces share one
// Batch per chunk and one cached material for minimal draw calls.
function stopBoard(
  b: Builder,
  face: Batch,
  trackX: number,
  postX: number,
  edgeX: number,
  flip = false,
) {
  const dir = flip ? -1 : 1
  const plateY = 2.86
  // Vertical post clear of screen-door frame + horizontal mounting bracket
  b.box(b.metal, postX, 1.98, -0.055 * dir, 0.08, 1.72, 0.08, 0x3b4248)
  b.box(b.metal, (postX + edgeX) / 2, 2.44, -0.055 * dir, Math.abs(postX - edgeX) + 0.14, 0.075, 0.09, 0x454e56)
  // Dark steel backing plate + subtle reflective amber rim for night readability
  b.box(b.metal, postX, plateY, 0, 0.66, 0.66, 0.055, 0x20262c)
  b.box(b.lamps, postX, plateY, 0.014 * dir, 0.7, 0.7, 0.022, 0xffd278)
  // Front high-DPI 11 停止位置 plate facing approaching trains
  b.box(face, postX, plateY, 0.045 * dir, 0.62, 0.62, 1, 0xffffff, 0, flip ? Math.PI : 0)
  // Painted stop-line bar across the trackbed + flush platform coping bar (zero overhang)
  b.box(b.lamps, trackX, -0.008, 0, 2.6, 0.028, 0.24, 0xfff8dc)
  b.box(b.lamps, edgeX, 1.168, 0, 0.24, 0.018, 0.22, 0xfff4bd)
}

function innerPlatformBay(
  b: Builder,
  i: number,
  extendIsland: boolean,
  heroSkip: boolean,
  isHall: boolean,
  signs: Batch,
  innerSigns: Batch,
) {
  const { structure, metal } = b
  if (extendIsland) {
    // Extend existing right-side island [+1.525, +7.915] out to +8.975
    // so both Track 0 (0) and Track 1 (10.5) share symmetric 1.525 m gaps.
    b.box(structure, 8.32, 0.18, 0, 1.12, 1.75, 5.17, 0xd6d2cc)
    b.box(b.platform, 8.445, 1.07, 0, 1.06, 0.12, 5.16, 0xede7d8)
    if (!heroSkip) b.box(b.roof, 7.9, 5.22, 0, 1.8, 0.21, 5.1, 0xbfcbd2)
  } else {
    // Dedicated inner-track platform [+3.2, +8.975] serving Uchimawari's right
    // side while leaving Track 0 (0) and Sotomawari's left platform untouched.
    if (i % 4 === 0) b.box(structure, 5.8, -5.28, 0, 1.3, 9.4, 1.5, 0xaaabb0)
    b.box(structure, 6.08, 0.18, 0, 5.52, 1.75, 5.17, 0xd6d2cc)
    b.box(b.platform, 6.0875, 1.07, 0, 5.775, 0.12, 5.16, 0xede7d8)
    b.box(metal, 3.28, 1.65, 0, 0.12, 1.08, 5.06, 0x667479)
    b.box(metal, 3.28, 2.22, 0, 0.16, 0.08, 5.08, 0x424949)
    // Skip duplicate thin metal column when hall() draws its wider structural pier at x=6.2.
    if (!isHall) {
      b.box(metal, 6.0, 2.86, 0, 0.28, 3.54, 0.34, 0xdddcd2)
      b.box(metal, 6.0, 2.51, 0, 0.31, 0.3, 0.37, 0x88c135)
    }
    if (!heroSkip) {
      b.box(b.roof, 6.0, 5.22, 0, 5.8, 0.21, 5.1, 0xbfcbd2)
      for (const s of [-1, 1])
        b.box(metal, 6.0 + s * 1.25, 4.79, 0, 2.65, 0.16, 0.2, 0xabc9bc, s * 0.25)
    }
    // Platform life: vending machines (alternating red/blue JR style) and waiting benches.
    if (i % 6 === 0 && i >= 2 && i < 42) {
      b.box(metal, 4.35, 2.02, 0.8, 0.88, 1.82, 1.9, i % 12 === 0 ? 0xc43c32 : 0x2d6aa3)
      b.box(b.lamps, 4.81, 2.22, 0.8, 0.05, 1.08, 1.64, 0xeef6ff)
      b.box(metal, 4.35, 2.96, 0.8, 0.94, 0.07, 1.96, 0x3b4348)
    } else if (i % 6 === 3 && i >= 3 && i < 42) {
      b.box(metal, 4.85, 1.56, -0.9, 0.56, 0.07, 2.35, 0x8e6b46)
      b.box(metal, 4.62, 1.86, -0.9, 0.07, 0.52, 2.35, 0x7c5c3a)
      for (const lz of [-1.8, 0]) b.box(metal, 4.85, 1.34, lz, 0.44, 0.42, 0.09, 0x383e42)
    }
    // Overhead LED next-train sign box (発車標) clear of pillar & sightlines.
    if (i % 12 === 6 && i < 42) {
      b.box(metal, 6.8, 3.68, 0, 1.85, 0.52, 0.16, 0x1c2226)
      b.box(b.lamps, 6.8, 3.68, -0.09, 1.68, 0.36, 0.03, 0xffaa36)
      b.box(b.lamps, 6.8, 3.68, 0.09, 1.68, 0.36, 0.03, 0xffaa36)
    }
    // Double-sided station signboard shifted to z=0.48 to clear hall() piers and columns.
    if (i % 6 === 3) {
      b.box(metal, 6.6, 3.59, 0.48, 3.62, 1.16, 0.14, 0x252b2b)
      for (const x of [5.48, 7.72]) b.box(metal, x, 4.37, 0.48, 0.044, 0.56, 0.044, 0x313736)
      b.box(signs, 6.6, 3.59, 0.57, 3.52, 1.1, 1, 0xffffff)
      b.box(innerSigns, 6.6, 3.59, 0.39, 3.52, 1.1, 1, 0xffffff, 0, Math.PI)
    }
  }
  // Inner-track white coping, segmented yellow tactile paving blocks, screen doors & edge lights.
  b.box(metal, 8.85, 1.14, 0, 0.22, 0.04, 5.07, 0xf1ede6)
  b.box(metal, 8.08, 1.143, 0, 0.41, 0.035, 5.07, 0xffc124)
  b.box(metal, 8.08, 1.162, 0, 0.044, 0.012, 5.07, 0xac762e)
  for (let t = -2; t <= 2; t += 1) {
    b.box(metal, 8.08, 1.165, t, 0.33, 0.012, 0.34, 0xe8a317)
  }
  if (i >= 2) {
    b.box(metal, 8.67, 1.78, 0, 0.23, 1.31, 2.92, 0xe1e1d9)
    b.box(metal, 8.67, 1.66, 0, 0.13, 1.06, 5.06, 0x667479)
    b.box(metal, 8.67, 2.16, 0, 0.252, 0.19, 5.04, 0x8cbf30)
    b.box(metal, 8.67, 2.44, 0, 0.25, 0.08, 2.93, 0x424949)
    b.box(metal, 8.67, 1.68, -2.45, 0.16, 1.08, 0.06, 0x242f37)
  }
  b.box(metal, 8.89, 4.83, 0, 0.16, 0.35, 5.04, 0x536065)
  b.box(b.lamps, 8.22, 4.49, 0, 0.29, 0.09, 4.34, 0xfffff9)
  b.box(metal, 8.22, 4.79, 0, 0.06, 0.59, 0.06, 0x5b666b)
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
  for (const x of [-4.7, 6.2]) {
    b.box(b.roof, x, 7.94, 0, x < 0 ? 10 : 7.6, 0.28, 5.18, 0xc4c8c3)
    b.box(b.metal, x, 7.61, 0, x < 0 ? 10 : 7.6, 0.4, 0.28, 0x5c686d)
    b.box(b.metal, x, 5.97, 0, 0.31, 3.28, 0.31, 0x656d6e)
    if (x > 0 && i % 2 === 0) b.box(b.structure, x, -2.55, 0, 0.65, 14, 0.65, 0xbfc2c1)
    for (const sign of [-1, 1]) b.box(b.metal, x + sign * 1.23, 6.35, 0, 0.2, 3.42, 0.25, 0x798687, sign)
  }
  b.box(b.metal, 1.0, 7.89, 0, 3.49, 0.09, 0.18, 0x535e62)
  if (i % 3 === 0) b.box(b.metal, 1.0, 8.06, 0, 3.5, 0.08, 5, 0xd7eef0)
  b.box(b.metal, -4.7, 4.65, 0, 6, 0.19, 0.27, 0x78888a)
}
const crossing: Module = (b, i) => {
  island(b, i)
  if (i >= 16 && i < 25) {
    b.box(b.structure, 2, 8.58, 0, 27, 2.1, 5.25, 0x938e86)
    b.box(b.facade, 2, 12.85, 0, 27, 6.45, 5.04, 0xf6f1dc)
    b.box(b.metal, 2, 10.16, 0, 27.2, 0.55, 5.15, 0xf9c338)
    for (const x of [-8, 13]) b.box(b.structure, x, -0.8, 0, 0.98, 17.6, 1.2, 0xbcbfbe)
  }
}
const styles = { island, hall, gable, crossing }

export function stations(b: Builder, stops: Stop[], platforms: Platforms) {
  const stopFaces = new Batch()
  let hasStopFace = false
  for (let j = 0; j < stops.length; j++) {
    const stop = stops[j],
      spec = platforms[stop.code]
    if (!spec) continue
    b.side = spec.right && b.dir > 0 ? -1 : 1
    // Exact Sotomawari / slice stop coordinate `stop.s`
    if (b.stationOffset(stop.s, 0)) {
      stopBoard(b, stopFaces, 0, -1.96, -1.65, false)
      hasStopFace = true
    }
    // Exact Uchimawari stop coordinate (`cw = stop.s - 210`) facing approaching CCW trains
    if (b.dir > 0 && b.stationOffset(stop.s, -210)) {
      b.side = 1
      stopBoard(b, stopFaces, 10.5, 8.54, 8.85, true)
      hasStopFace = true
      b.side = spec.right ? -1 : 1
    }
    const signs = new Batch()
    const innerSigns = new Batch()
    let hasSign = false
    let hasInnerSign = false
    for (let i = 0; i < 46; i++) {
      if (!b.stationOffset(stop.s, -217.5 + 5 * i)) continue
      const { structure, metal } = b
      if (i % 4 === 0) b.box(structure, -6, -5.28, 0, 1.3, 9.4, 1.5, 0xaaabb0)
      b.box(structure, -4.72, 0.18, 0, 6.1, 1.75, 5.17, 0xd6d2cc)
      b.box(b.platform, -4.72, 1.07, 0, 6.39, 0.12, 5.16, 0xede7d8)
      b.box(metal, -1.65, 1.14, 0, 0.22, 0.04, 5.07, 0xf1ede6)
      b.box(metal, -2.42, 1.143, 0, 0.41, 0.035, 5.07, 0xffc124)
      b.box(metal, -2.42, 1.162, 0, 0.044, 0.012, 5.07, 0xac762e)
      for (let t = -2; t <= 2; t += 1) {
        b.box(metal, -2.42, 1.165, t, 0.33, 0.012, 0.34, 0xe8a317)
      }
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
      if (i % 6 === 0 && i >= 2 && i < 42) {
        // Vending machine with lit front panel, set back from tactile strip.
        b.box(metal, -5.52, 2.02, 0.8, 0.88, 1.82, 1.9, i % 12 === 0 ? 0xc43c32 : 0x2d6aa3)
        b.box(b.lamps, -5.06, 2.22, 0.8, 0.05, 1.08, 1.64, 0xeef6ff)
        b.box(metal, -5.52, 2.96, 0.8, 0.94, 0.07, 1.96, 0x3b4348)
      } else if (i % 6 === 3 && i >= 3 && i < 42) {
        // Waiting bench facing track.
        b.box(metal, -5.42, 1.56, -0.9, 0.56, 0.07, 2.35, 0x8e6b46)
        b.box(metal, -5.66, 1.86, -0.9, 0.07, 0.52, 2.35, 0x7c5c3a)
        for (const lz of [-1.8, 0]) b.box(metal, -5.42, 1.34, lz, 0.44, 0.42, 0.09, 0x383e42)
      }
      if (i % 12 === 6 && i < 42) {
        // Overhead LED next-train sign box (発車標).
        b.box(metal, -3.55, 3.68, 0, 1.85, 0.52, 0.16, 0x1c2226)
        b.box(b.lamps, -3.55, 3.68, 0.09, 1.68, 0.36, 0.03, 0xffaa36)
        b.box(b.lamps, -3.55, 3.68, -0.09, 1.68, 0.36, 0.03, 0xffaa36)
      }
      const isHero = hero(b, stop.code, i)
      const isHall = !isHero && stop.code !== 'JY03' && spec.style === 'hall'
      if (!isHero) styles[stop.code === 'JY03' ? 'island' : spec.style](b, i)
      if (i % 6 === 3) {
        hasSign = true
        b.box(metal, -3.85, 3.59, 0.24, 3.62, 1.16, 0.14, 0x252b2b)
        for (const x of [-4.97, -2.72]) b.box(metal, x, 4.37, 0.24, 0.044, 0.56, 0.044, 0x313736)
        b.box(signs, -3.85, 3.59, 0.33, 3.52, 1.1, 1, 0xffffff)
        if (b.dir > 0 && spec.right) {
          hasInnerSign = true
          b.box(innerSigns, -3.85, 3.59, 0.15, 3.52, 1.1, 1, 0xffffff, 0, Math.PI)
        }
      }
      if (b.dir > 0) {
        b.side = 1
        if (i % 6 === 3 && !spec.right) {
          hasSign = true
          hasInnerSign = true
        }
        innerPlatformBay(b, i, !!spec.right, isHero, isHall, signs, innerSigns)
        b.side = spec.right ? -1 : 1
      }
    }
    b.side = 1
    if (hasSign) b.signs.push({ batch: signs, station: j })
    if (hasInnerSign) b.signs.push({ batch: innerSigns, station: j, inner: true })
  }
  if (hasStopFace) b.signs.push({ batch: stopFaces, station: -1 })
}
