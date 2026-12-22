import { CanvasTexture, SRGBColorSpace } from 'three/webgpu'

// Atlas of the two local cab faces. Their lamps, couplers and skirts are 3D.
export function panels() {
  const sheet = document.createElement('canvas')
  sheet.width = 1024
  sheet.height = 2048
  const g = sheet.getContext('2d')!
  function panel(x: number, y: number, w: number, h: number, radius: number, color: string | CanvasGradient) {
    g.fillStyle = color
    g.beginPath()
    g.roundRect(x, y, w, h, radius)
    g.fill()
  }
  for (let i = 0; i < 2; i++) {
    const trim = i ? '#03ace5' : '#9ac934'
    g.fillStyle = '#bcc5ca'
    g.fillRect(0, 0, 1024, 1024)
    const enamel = g.createLinearGradient(0, 620, 0, 1024)
    enamel.addColorStop(0, trim)
    enamel.addColorStop(1, i ? '#106694' : '#74a731')
    panel(0, 0, 1024, 1024, 64, enamel)
    panel(34, 14, 956, 640, 54, '#141a20')
    panel(47, 26, 930, 612, 48, '#080e12')
    const glass = g.createLinearGradient(463, 145, 505, 575)
    glass.addColorStop(0, '#102432')
    glass.addColorStop(0.5, '#415660')
    glass.addColorStop(0.54, '#364e5b')
    glass.addColorStop(1, '#142632')
    panel(67, 156, 890, 417, 31, glass)
    panel(70, 488, 880, 78, 11, '#101a23aa')
    for (const x of [238, 692]) {
      g.strokeStyle = '#0a1013'
      g.lineWidth = 10
      g.beginPath()
      g.moveTo(x + 67, 591)
      g.lineTo(x - 44, 397)
      g.moveTo(x - 106, 481)
      g.lineTo(x + 90, 269)
      g.stroke()
    }
    g.textAlign = 'center'
    g.fillStyle = '#f6fff0'
    g.font = 'bold 76px "Hiragino Sans", sans-serif'
    g.fillText(i ? '京浜東北線' : '山手線', 512, 117)
    g.font = 'bold 39px monospace'
    g.fillStyle = '#ffb751'
    g.fillText(i ? '1027B' : '1042G', 175, 548)
    g.fillStyle = '#f4fcff'
    g.fillText(i ? '128' : '35', 876, 550)
    if (!i) {
      for (let y = 0; y < 11; y++)
        for (let x = 0; x < 39; x++) {
          const side = 3 + (y % 4) + ((x * 37 + y * 19) % 11)
          panel(19 + 25.4 * x, 681 + y * 30, side, side, 1, '#ffffff34')
        }
    }
    panel(34, 974, 956, 11, 4, '#333e46')
    g.translate(0, 1024)
  }
  const map = new CanvasTexture(sheet)
  map.colorSpace = SRGBColorSpace
  return map
}
