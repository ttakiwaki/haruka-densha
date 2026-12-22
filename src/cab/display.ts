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
    if (limit !== undefined) arc(Math.max(0, limit - 1), limit + 1, r + 15, 23, "#ff4455")
    if (upcoming !== undefined) {
      c.save()
      c.translate(x, y)
      c.rotate(angle(upcoming))
      c.fillStyle = orange
      c.beginPath()
      c.moveTo(r+5,0)
      c.lineTo(r+28,-10)
      c.lineTo(r+28,10)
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
    box(0, 0, 2048, 520, '#09141e')
    box(0, 0, 2048, 71, '#223444')
    box(0, 0, 11, 71, lime)
    text('D-ATC', 101, 39, 39)
    text(atc.stepKmh, 247, 39, 50, orange)
    text('km/h', 347, 39, 31, dim)
    text(atc.emergency ? 'ATC EB' : atc.brake ? 'ATC B7' : atc.warning ? '警告' : '運転', 590, 39, 36, atc.brake ? '#ff4455' : atc.warning ? orange : lime)
    text(atc.pattern ? 'P' : '', 742, 39, 40, orange)
    text('E235', 874, 39, 39)
    dial(230, train.v * 3.6, 120, '速度', 'km/h', lime, atc.limit * 3.6, atc.upcoming < atc.limit ? atc.upcoming * 3.6 : undefined)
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
    text(service.overrun ? 'OVERRUN' : service.waiting ? '停車中' : '次 駅', 1150, 151, 38, dim)
    text(service.next.nameEn, 1450, 151, Math.min(60, 670 / service.next.nameEn.length))
    text(Math.round(service.next.s - train.s) + ' m', 1867, 151, 54, lime)
    box(1074, 218, 931, 2, line)
    for (let i = 0; i < 11; i++) {
      const x = 1076 + i * 85
      box(x, 266, 77, 74, '#b9c9d2')
      box(x, 315, 77, 13, lime)
      text(11 - i, x + 38, 292, 34, '#182832')
      for (let j = 0; j < 4; j++) box(x + j * 20, 357, 15, 20, service.waiting ? orange : lime)
    }
    text(service.waiting ? '戸開' : '戸閉', 1134, 445, 36, service.waiting ? orange : lime)
    text('ATC ' + service.atcInterventions, 1370, 445, 35)
    text('架線電圧', 1640, 445, 34, dim)
    text('1,500 V', 1895, 445, 41)
    texture.needsUpdate = true
  }
  return { texture, update }
}
