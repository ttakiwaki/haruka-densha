// SI units throughout. Positive notches power, negative brake.
export const DT = 1 / 100
export const EB = -8
export const labels = ['EB','B7','B6','B5','B4','B3','B2','B1','N','P1','P2','P3','P4','P5']
export const TARE = 11 * 30_000
export const SERVICE = 4.2 / 3.6
export const DESIGN_SPEED = 120 / 3.6
const ratedMass = TARE + 60_000

// Estimated wheel-rim effort, constant torque to 42 km/h then power limited.
export function traction(v: number, notch: number) {
  return ratedMass * 0.85 * Math.max(0, notch) / 5 * Math.min(1, (42 / 3.6) / Math.max(v, 0.01)) *
    Math.max(0, Math.min(1, (DESIGN_SPEED - v) / (10 / 3.6)))
}

// Load-compensated blended service brake. EB uses the pneumatic limit.
export function braking(notch: number) {
  return notch === EB ? 5 / 3.6 : SERVICE * Math.max(0, -notch) / 7
}

export function resistance(v: number, mass: number, grade: number, radius: number) {
  const davis = 0.015 + 0.00055 * v + 32 * v * v / mass
  return davis + 9.80665 * (grade + 600 / radius) / 1000
}

function slew(value: number, target: number, rate: number) {
  return value + Math.max(-rate * DT, Math.min(rate * DT, target - value))
}

export class Train {
  readonly mass: number
  s = 0 // unwrapped front position, m
  v = 0
  a = 0
  jerk = 0
  motor = 0
  cylinder = 0

  constructor(passengerKg = 60_000) {
    if (!Number.isFinite(passengerKg) || passengerKg < 0) throw RangeError('Passenger mass')
    this.mass = TARE + passengerKg
  }

  step(notch: number, grade = 0, radius = Infinity, automatic = 0) {
    if (!Number.isInteger(notch) || notch < EB || notch > 5) throw RangeError('Mascon')
    const demand = Math.max(braking(notch), Math.min(braking(EB), automatic))
    const drive = demand || this.cylinder > 0.01 ? 0 : traction(this.v, notch) / this.mass
    this.motor = automatic > 0 ? 0 : slew(this.motor, drive, demand ? 3 : 0.85)
    // First-order build/release with a pressure slew limit.
    const emergency = notch === EB || automatic >= braking(EB)
    const tau = emergency ? 0.18 : demand > this.cylinder ? 0.45 : 0.32
    const target = this.cylinder + (demand - this.cylinder) * DT / tau
    this.cylinder = slew(this.cylinder, target, emergency ? 3 : 1.25)
    const net = this.motor - this.cylinder - resistance(this.v, this.mass, grade, radius)
    const next = Math.max(0, this.v + net * DT)
    const movingTime = next === 0 && net < 0 ? -this.v / net : DT
    this.s += (this.v + next) * movingTime / 2
    const acceleration = (next - this.v) / DT
    this.jerk = (acceleration - this.a) / DT
    this.a = acceleration
    this.v = next
  }
}
