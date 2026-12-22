import { Quaternion, Vector3, type Group, type PerspectiveCamera } from 'three/webgpu'
import { lookAngle } from '../shaders/sky'

// The desk, pillars and headlight stay on the train axis when the driver
// looks through a side window. Restore the track pose before Stream.follow.
export function cabLook(camera: PerspectiveCamera, cab: Group) {
  const axis = new Vector3(0, 1, 0)
  const level = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.105)
  const pitch = new Quaternion()
  const forward = new Quaternion()
  const turn = new Quaternion()
  let target = 0
  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.type === 'keydown' && event.target instanceof Element && event.target.closest('input, select'))
      return
    const sign = event.code === 'ArrowRight' ? -1 : event.code === 'ArrowLeft' ? 1 : 0
    if (!sign) return
    event.preventDefault()
    if (event.type === 'keydown') target = sign * 1.71
    else if (Math.sign(target) === sign) target = 0
  }
  window.addEventListener('keydown', key)
  window.addEventListener('keyup', key)
  window.addEventListener('blur', () => {
    target = 0
  })
  return {
    restore() {
      if (lookAngle.value) camera.quaternion.copy(forward)
    },
    apply(dt: number) {
      if (!target && !lookAngle.value) return
      const d = target - lookAngle.value
      lookAngle.value += Math.max(-dt * 5, Math.min(dt * 5, d))
      forward.copy(camera.quaternion)
      const tilt = Math.min(1, Math.abs(lookAngle.value))
      pitch.setFromAxisAngle(axis.set(1, 0, 0), -0.105 + tilt * 0.17)
      turn
        .setFromAxisAngle(axis.set(0, 1, 0), lookAngle.value)
        .premultiply(level)
        .multiply(pitch)
      camera.quaternion.multiply(turn)
      cab.quaternion.copy(turn).invert()
    },
  }
}
