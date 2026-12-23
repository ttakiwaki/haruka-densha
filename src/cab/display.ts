import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three/webgpu'
import type { Service } from '../sim/service'
import { labels, SERVICE } from '../sim/train'

const white = '#ecf4f5',
  dim = '#99b5c9',
  line = '#394e5e',
  lime = '#b4ed55',
  orange = '#ffc35a'
export function display(service: Service) {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 520
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  const c = canvas.getContext('2d')!
  function box(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function text(value: string | number, x: number, y: number, size: number, color = white) {
    c.font = '600 ' + size + 'px Arial, "Hiragino Sans", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = color
    c.fillText(String(value), x, y)
  }
  function dial(
    x: number,
    value: number,
    max: number,
    label: string,
    unit: string,
    color: string,
    limit?: number,
    upcoming?: number,
    strict = false,
  ) {
    const y = 295,
      r = 163
    const angle = (v: number) => Math.PI * (0.78 + (1.44 * v) / max)
    function arc(start: number, end: number, rad: number, width: number, stroke: string) {
      c.beginPath()
      c.arc(x, y, rad, angle(start), angle(end))
      c.strokeStyle = stroke
      c.lineWidth = width
      c.stroke()
    }
    arc(0, max, r, 8, line)
    arc(0, value, r, 8, color)
    for (let i = 0; i <= 60; i++) {
      const a = angle((max * i) / 60)
      c.save()
      c.translate(x, y)
      c.rotate(a)
      box(r - 10, -2, i % 5 ? 9 : 19, i % 5 ? 3 : 6, white)
      c.restore()
      if (i % 10 === 0)
        text(Math.round((max * i) / 60), x + 124 * Math.cos(a), y + 124 * Math.sin(a), 26, dim)
    }
    if (limit !== undefined) {
      if (strict) arc(Math.max(0, limit - 1), limit + 1, r + 15, 23, '#ff4455')
      else arc(Math.max(0, limit - 0.8), limit + 0.8, r + 13, 14, '#5fa8c9')
    }
    if (upcoming !== undefined) {
      c.save()
      c.translate(x, y)
      c.rotate(angle(upcoming))
      c.fillStyle = strict ? orange : '#68d4ff'
      c.beginPath()
      c.moveTo(r + 5, 0)
      c.lineTo(r + 28, -10)
      c.lineTo(r + 28, 10)
      c.fill()
      c.restore()
    }
    c.save()
    c.translate(x, y)
    c.rotate(angle(value))
    box(88, -5, 65, 10, color)
    c.restore()
    text(Math.round(value), x, y, 79, white)
    text(unit, x, y + 58, 27, dim)
    text(label, x, y + 147, 31, color)
  }
  const { train, atc } = service
  function update(notch: number) {
    const strict = atc.strict
    const dist = service.next.s - train.s
    const showGuide = !service.waiting && dist <= 200 && dist >= -10
    box(0, 0, 2048, 520, '#09141e')
    box(0, 0, 2048, 71, '#223444')
    box(0, 0, 11, 71, lime)
    text(strict ? 'D-ATC' : 'ADV', 101, 39, 39, strict ? white : '#7fd8ff')
    text(atc.stepKmh, 247, 39, 50, strict ? orange : '#7fd8ff')
    text('km/h', 347, 39, 31, dim)
    text(
      strict
        ? atc.emergency
          ? 'ATC EB'
          : atc.brake
            ? 'ATC B7'
            : atc.warning
              ? '警告'
              : '運転'
        : '通常',
      590,
      39,
      36,
      strict && atc.brake ? '#ff4455' : strict && atc.warning ? orange : lime,
    )
    text(strict && atc.pattern ? 'P' : '', 742, 39, 40, orange)
    text('E235', 874, 39, 39)
    dial(
      230,
      train.v * 3.6,
      120,
      '速度',
      'km/h',
      lime,
      atc.limit * 3.6,
      atc.upcoming < atc.limit ? atc.upcoming * 3.6 : undefined,
      strict,
    )
    dial(645, (train.cylinder / SERVICE) * 440, 600, 'ブレーキ', 'kPa', '#68d4ff')
    text(labels[notch + 8], 920, 150, 68, notch < 0 ? orange : lime)
    for (let i = 0; i < 13; i++) {
      const active = i < 5 ? train.motor / 0.85 > (4 - i) / 5 : train.cylinder / SERVICE > (i - 5) / 7
      box(858, 210 + i * 19, 124, 14, active ? (i < 5 ? lime : orange) : line)
    }
    text('INTEROS', 1165, 39, 39)
    text('山手線', 1485, 39, 35, lime)
    const time = Math.floor(service.time)
    text(
      String(Math.floor(time / 60)).padStart(2, '0') + ':' + String(time % 60).padStart(2, '0'),
      1902,
      39,
      43,
    )
    text(service.overrun ? '過走' : service.waiting ? '停車中' : '次 駅', 1150, 151, 38, service.overrun ? '#ff5566' : dim)
    text(service.next.nameEn, 1450, 151, Math.min(60, 670 / service.next.nameEn.length))
    const distText = showGuide ? dist.toFixed(1) + ' m' : Math.round(dist) + ' m'
    const distColor = showGuide
      ? Math.abs(dist) <= 5
        ? lime
        : dist < -5
          ? '#ff5566'
          : orange
      : lime
    text(distText, 1867, 151, 54, distColor)
    if (showGuide) {
      // Compact stop-zone alignment bar: coarse 0..200 m afar, zoomed -10..+30 m near stop.
      const bx = 1076,
        by = 216,
        bw = 928,
        bh = 26
      const near = dist <= 30
      const maxD = near ? 30 : 200
      const minD = near ? -10 : -10
      const xOf = (d: number) => bx + ((maxD - Math.max(minD, Math.min(maxD, d))) / (maxD - minD)) * bw
      box(bx, by, bw, bh, '#162836')
      const z0 = xOf(5),
        z1 = xOf(-5)
      box(z0, by, z1 - z0, bh, '#1e5c3a')
      box(xOf(0) - 2, by - 4, 4, bh + 8, '#ffffff')
      // Cab position needle
      const px = xOf(dist)
      box(px - 5, by - 5, 10, bh + 10, Math.abs(dist) <= 5 ? lime : dist < -5 ? '#ff5566' : orange)
      text(near ? '30 m' : '200 m', bx + 42, by + bh / 2, 18, dim)
      text('停止 ±5m', xOf(0), by + bh + 16, 16, '#c7f589')
    } else {
      box(1074, 218, 931, 2, line)
    }
    for (let i = 0; i < 11; i++) {
      const x = 1076 + i * 85
      box(x, 286, 77, 64, '#b9c9d2')
      box(x, 329, 77, 11, lime)
      text(11 - i, x + 38, 308, 33, '#182832')
      for (let j = 0; j < 4; j++) box(x + j * 20, 362, 15, 18, service.doorsOpen ? orange : lime)
    }
    const ready = service.pilotLamp
    text(service.doorsOpen ? '戸開' : '戸閉', 1134, 445, 34, service.doorsOpen ? orange : lime)
    c.beginPath()
    c.arc(1218, 445, 13, 0, Math.PI * 2)
    c.fillStyle = ready ? lime : '#2f414d'
    c.fill()
    c.lineWidth = 2.5
    c.strokeStyle = ready ? '#dfffa6' : '#586d7a'
    c.stroke()
    text(ready ? '発車可' : '鎖錠', 1295, 445, 28, ready ? lime : dim)
    const chorus = service.departure.chorus
    if (chorus > 0) text('♪' + chorus, 1408, 445, 30, chorus === 1 ? orange : lime)
    text(strict ? 'ATC ' + service.atcInterventions : '目安', 1538, 445, 31, strict ? white : dim)
    text('架線電圧', 1735, 445, 30, dim)
    text('1,500 V', 1915, 445, 38)
    texture.needsUpdate = true
  }
  return { texture, update }
}
