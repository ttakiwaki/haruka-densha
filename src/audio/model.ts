// Estimated 860 mm wheel, two pole pairs and 7.07 reduction. Slip changes sign on regen.
export function electricalHz(v: number, effort: number) {
  return Math.max(0, v * 2 * 7.07 / (Math.PI * 0.86) + effort * 2.4)
}

export function effortAt(v: number, motor: number, brake: number) {
  return Math.max(-1, Math.min(1, motor / 0.85 - Math.min(1, v / 3) * brake * 0.8))
}

export function flange(v: number, curvature: number) {
  return Math.min(1, v / 9) * Math.max(0, Math.min(1, (curvature - 1 / 450) * 400))
}

// Two axles per bogie, 13.8 m between bogie centres, nominal 25 m jointed rail.
const axles = [2, 4.1, 15.8, 17.9]
export function joints(from: number, to: number, strike: (offset: number, rear: boolean) => void) {
  for (let base = Math.floor(from / 25) * 25; base < to; base += 25) {
    for (let i = 0; i < axles.length; i++) {
      const at = base + axles[i]
      if (at > from && at <= to) strike((at - from) / (to - from), i >= 2)
    }
  }
}

export function environment(tags?: Record<string, string>) {
  if (tags?.tunnel || tags?.cutting === 'yes') return 'tunnel'
  if (tags?.covered === 'yes' || tags?.noise_barrier === 'yes') return 'wall'
  if (tags?.bridge === 'yes') return 'bridge'
  return 'viaduct'
}

// Bipolar line voltage from two 120° separated references against one triangle.
// Smooth the switching edges and integrate to approximate the motor's response.
export class Inverter {
  private phase = 0
  private carrier = 0
  private current = 0
  private level = 0
  private hz = 0

  render(out: Float32Array, rate: number, speed: number, load: number) {
    const target = electricalHz(speed, load)
    const volume = Math.min(1, speed * 2) * (0.025 + 0.975 * Math.abs(load))
    const slew = 1 / (0.028 * rate)
    const tau = Math.PI * 2
    for (let i = 0; i < out.length; i++) {
      this.hz += (target - this.hz) * slew
      this.level += (volume - this.level) * slew
      this.phase += this.hz / rate
      this.phase -= Math.floor(this.phase)
      const a = this.phase * tau
      const carrierHz = this.hz < 46 ? 1200 + 18 * Math.sin(a * 3)
        : this.hz * (this.hz < 72 ? 27 : this.hz < 102 ? 15 : 9)
      this.carrier += carrierHz / rate
      this.carrier -= Math.floor(this.carrier)
      const tri = Math.abs(this.carrier - 0.5) * 4 - 1
      const depth = Math.min(1.12, 0.18 + this.hz / 80)
      const u = Math.tanh(7 * (depth * Math.sin(a) - tri))
      const v = Math.tanh(7 * (depth * Math.sin(a - tau / 3) - tri))
      this.current += (u - v - this.current) * (3600 / rate)
      out[i] = this.level * (0.085 * this.current + 0.038 * Math.sin(6 * a) +
        0.021 * Math.sin(12 * a) + 0.022 * (u - v))
    }
  }
}
