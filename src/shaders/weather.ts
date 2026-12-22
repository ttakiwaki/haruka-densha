export type Weather = 'clear' | 'rain' | 'dynamic'

export function smooth(low: number, high: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

const tau = 2 * Math.PI
export class WeatherClock {
  hour = 10
  speed = 1
  mode: Weather = 'clear'
  rain = 0
  wet = 0
  sweep = 0
  elapsed = 0
  private showerTime = 0
  phase = 0

  advance(dt: number, serviceDelta = dt) {
    this.elapsed += dt
    const seconds = serviceDelta * this.speed
    this.hour = (this.hour + seconds / 3600) % 24
    // Compress the weather schedule with the sky, but leave the motor and
    // windshield at real speed even on a time-lapse drive.
    this.showerTime += seconds
    const t = this.showerTime
    const front = Math.sin(t / 48 - 0.6) + 0.44 * Math.sin(t / 17) + 0.26 * Math.sin(t / 117)
    const target = this.mode === 'dynamic' ? smooth(0, 0.65, front) : Number(this.mode === 'rain')
    this.rain += Math.max(-dt * 0.32, Math.min(dt * 0.32, target - this.rain))
    this.wet += Math.max(-dt / 35, Math.min(dt * 0.4, this.rain - this.wet))
    if (this.rain > 0.1 || this.phase > 0) {
      this.phase += dt * (0.32 + 0.39 * this.rain)
      if (this.phase >= 1) this.phase = this.rain > 0.1 ? this.phase % 1 : 0
    }
    this.sweep = 0.5 - 0.5 * Math.cos(tau * this.phase)
  }
}
