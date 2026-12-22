import { color, mrt, uniform, vec2 } from 'three/tsl'
import {
  Group,
  MeshPhongNodeMaterial,
  Mesh,
  MeshBasicNodeMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  type PerspectiveCamera,
} from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Service } from '../sim/service'
import { night } from '../shaders/sky'
import { display } from './display'
import { Batch } from '../world/batch'
import { Matrix4, Vector3 } from 'three/webgpu'

export function cab(camera: PerspectiveCamera, service: Service) {
  const { texture, update } = display(service)
  const cab = new Group()
  camera.add(cab)
  const black = 0x141b21,
    grey = 0x4a535b,
    edge = 0x737f88
  function shell(
    root: Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    r = 0.012,
  ) {
    const paint = new MeshPhongNodeMaterial({ color: tint, shininess: 21, specular: 0x1a2025 })
    paint.emissiveNode = color(tint).mul(night).mul(0.26)
    const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 2, r), paint)
    mesh.position.set(x, y, z)
    root.add(mesh)
    return mesh
  }
  shell(cab, 0, -0.47, -1.05, 2.45, 0.56, 0.34, grey, 0.038)
  shell(cab, 0, -0.196, -1.08, 2.45, 0.045, 0.39, black)
  shell(cab, 0, -0.162, -1.25, 2.6, 0.065, 0.07, 0x252b2f)
  const panel = new Group()
  panel.position.set(0, -0.339, -0.893)
  panel.rotation.x = -0.225
  cab.add(panel)
  shell(panel, 0, 0, 0, 1.058, 0.314, 0.08, 0x343d46, 0.019)
  shell(panel, 0, 0, 0.038, 1.025, 0.283, 0.025, black)
  const lcd = new MeshBasicNodeMaterial({ map: texture })
  // Changing Canvas2D glyphs have no physical motion vector. Invalidate
  // their history for one frame after each redraw so numbers never double.
  const redraw = uniform(0)
  lcd.mrtNode = mrt({ velocity: vec2(redraw, 0) })
  const screens = new Mesh(new PlaneGeometry(0.98, 0.25), lcd)
  screens.position.z = 0.052
  panel.add(screens)
  shell(panel, 0, 0, 0.055, 0.026, 0.275, 0.012, 0x33383c, 0.004)
  const parts = new Batch(),
    matrix = new Matrix4(),
    size = new Vector3()
  function part(x: number, y: number, z: number, w: number, h: number, d: number, color: number, angle = 0) {
    matrix
      .makeRotationZ(angle)
      .scale(size.set(w, h, d))
      .setPosition(x, y, z)
    parts.add(matrix, color)
  }
  for (const sign of [-1, 1]) {
    const x = sign * 0.72
    shell(panel, x, 0, 0, 0.36, 0.314, 0.076, 0x444e55)
    for (let i = 0; i < 10; i++) part(x, 0.021 + i * 0.009, 0.042, 0.218, 0.004, 0.005, black)
    for (let i = 0; i < 4; i++) {
      const sx = x - 0.111 + i * 0.074
      part(sx, -0.059, 0.043, 0.061, 0.074, 0.022, black)
      part(sx, -0.052, 0.059, 0.041, 0.048, 0.018, i === 3 ? 0xab392c : 0x929ca0)
      part(sx, -0.118, 0.043, 0.047, 0.01, 0.009, 0xe8e7d8)
    }
    for (const xx of [0.496, 0.552, 0.88])
      for (const y of [-0.131, 0.131]) {
        part(sign * xx, y, 0.052, 0.009, 0.009, 0.004, edge, 0.27)
        part(sign * xx, y, 0.055, 0.008, 0.002, 0.001, black, 0.67)
      }
    shell(cab, sign * 1.27, 0.36, -1.21, 0.19, 1.28, 0.15, grey).rotation.z = sign * 0.086
    shell(cab, sign * 1.168, 0.36, -1.212, 0.052, 1.28, 0.085, black).rotation.z = sign * 0.086
  }
  parts.mount(panel, new MeshPhongMaterial({ shininess: 15 }))
  const pivots: Group[] = []
  for (const s of [-1, 1]) {
    const pivot = new Group()
    pivots.push(pivot)
    pivot.position.set(s * 0.256, -0.157, -1.27)
    cab.add(pivot)
    shell(pivot, s * 0.472, 0.069, -0.01, 0.78, 0.014, 0.014, black).rotation.z = s * 0.08
    shell(pivot, s * 0.234, 0.038, 0, 0.49, 0.018, 0.019, black).rotation.z = s * 0.15
    shell(cab, s * 0.256, -0.157, -1.26, 0.068, 0.05, 0.05, grey)
  }
  const lever = new Group()
  lever.position.set(-0.54, -0.49, -0.68)
  cab.add(lever)
  shell(lever, 0, 0.085, 0, 0.045, 0.17, 0.048, edge)
  shell(lever, 0, 0.176, 0, 0.18, 0.062, 0.076, black, 0.029)
  shell(lever, 0, 0.203, 0, 0.113, 0.012, 0.032, 0xa5a9a2)
  shell(lever, 0.092, 0.176, 0, 0.012, 0.04, 0.04, 0xc8533a)
  function wipe(sweep: number) {
    pivots[0].rotation.z = -sweep * 1.46
    pivots[1].rotation.z = sweep * 1.46
  }
  function instruments(notch: number) {
    lever.rotation.x = -notch * 0.052
    update(notch)
    redraw.value = 3
  }
  const sides = new Batch()
  for (const sign of [-1,1]) {
    for (const [y,h,w,tint] of [[-0.9,1.18,0.11,grey],[-0.307,0.054,0.16,black],
      [-0.271,0.018,0.13,edge],[1,0.24,0.13,grey],[0.87,0.038,0.16,black]]) {
      sides.add(matrix.makeScale(w,h,3.62).setPosition(sign*1.29,y,0.6),tint)
    }
    sides.add(matrix.makeScale(0.12,1.95,0.62).setPosition(sign*1.28,0.15,1.85),grey)
    sides.add(matrix.makeScale(0.04,1.1,0.054).setPosition(sign*1.22,0.2,1.52),black)
  }
  const sideWindows = sides.mount(cab,new MeshPhongMaterial({ shininess: 12 }))!
  sideWindows.rotation.x = 0.105
  return { wipe, instruments, redraw, interior: cab }
}
