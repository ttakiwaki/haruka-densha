import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  Vector3,
} from 'three/webgpu'

// Bake local metres, linear paint, emission and window flags into one indexed
// buffer per site. No scene nodes or material groups for individual struts.
const box = new BoxGeometry()
const up = new Vector3(0, 1, 0)
export class Parts {
  private xyz: number[] = []
  private rgb: number[] = []
  private effects: number[] = []
  private indices: number[] = []
  private tint = new Color()
  private point = new Vector3()
  private matrix = new Matrix4()
  private size = new Vector3()

  private bake(g: BufferGeometry, paint: number, light: number, windows = false) {
    const base = this.xyz.length / 3
    this.tint.setHex(paint)
    const pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      this.point.fromBufferAttribute(pos, i).applyMatrix4(this.matrix).toArray(this.xyz, this.xyz.length)
      this.tint.toArray(this.rgb, this.rgb.length)
      this.effects.push(light, +windows)
    }
    const index = g.getIndex()!
    for (let i = 0; i < index.count; i++) this.indices.push(base + index.getX(i))
  }

  block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    paint: number,
    light = 0,
    windows = false,
    yaw = 0,
  ) {
    this.matrix
      .makeRotationY(yaw)
      .scale(this.size.set(w, h, d))
      .setPosition(x, y, z)
    this.bake(box, paint, light, windows)
  }

  rod(a: Vector3, b: Vector3, width: number, paint: number, light = 0) {
    this.matrix
      .identity()
      .lookAt(a, b, up)
      .scale(this.size.set(width, width, a.distanceTo(b)))
      .setPosition(this.point.lerpVectors(a, b, 0.5))
    this.bake(box, paint, light)
  }

  drum(y: number, h: number, bottom: number, top: number, paint: number, light = 0) {
    this.matrix.makeTranslation(0, y + h / 2, 0)
    this.bake(new CylinderGeometry(top, bottom, h, 16, 1), paint, light)
  }

  clock(y: number, depth: number, side: number) {
    const face = new CylinderGeometry(8, 8, 0.9, 36)
    this.matrix.makeRotationX(Math.PI / 2).setPosition(0, y, side * depth)
    this.bake(face, 0xffefc0, 1.85)
    const dial = (t: number, r: number) =>
      new Vector3(side * r * Math.sin(t), y + r * Math.cos(t), side * (depth + 0.58))
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      this.rod(dial(a, 6.1), dial(a, 7.6), 0.53, 0x22293a)
    }
    this.rod(dial(0, 0), dial(1.05, 6), 0.75, 0x15182a)
    this.rod(dial(0, 0), dial(-1, 4.6), 1, 0x15182a)
  }

  beacon(x: number, y: number, z: number, size = 2.1) {
    this.block(x, y - size / 2, z, size, size, size, 0xff1607, -1)
  }

  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('paint', new Float32BufferAttribute(this.rgb, 3))
    g.setAttribute('effects', new Float32BufferAttribute(this.effects, 2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}
