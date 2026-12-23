import { braking, EB, SERVICE, Train } from './train'

export const MAX_SPEED = 90 / 3.6
export const PATTERN_DECEL = 0.55
export function envelope(distance: number, target = 0) {
  return Math.min(MAX_SPEED, Math.sqrt(target * target + 2 * PATTERN_DECEL * Math.max(0, distance)))
}

export class Atc {
  // Advisory mode is the default so cruising between stations never slams B7
  // brakes or paints a nagging red speed cap. Set strict = true for full D-ATC.
  strict = false
  limit = MAX_SPEED
  upcoming = MAX_SPEED
  stepKmh = 90
  chimes = 0
  brake = 0
  warning = false
  pattern = false
  emergency = false
  atcInterventions = 0

  constructor(strict = false) {
    this.strict = strict
  }

  setStrict(enabled: boolean) {
    this.strict = enabled
    if (!enabled) {
      this.brake = 0
      this.warning = false
      this.emergency = false
    }
  }

  begin() {
    this.limit = MAX_SPEED
    this.upcoming = MAX_SPEED
    this.pattern = false
  }

  restrict(distance: number, target = 0) {
    this.upcoming = Math.min(this.upcoming, target)
    const cap = envelope(distance, target)
    if (cap < this.limit) {
      this.limit = cap
      this.pattern = distance > 0
    }
  }

  supervise(train: Train, notch = 0) {
    this.stepKmh = Math.round(this.limit * 3.6)
    if (!this.strict) {
      this.warning = false
      this.emergency = false
      this.brake = 0
      return 0
    }
    const warning = this.limit > 0 && train.v >= this.limit - 5 / 3.6
    if (warning && !this.warning) this.chimes++
    this.warning = warning
    const previous = this.brake
    if (this.limit === 0) this.emergency = true
    else if (this.emergency && train.v === 0 && notch === EB) this.emergency = false

    if (this.emergency) this.brake = braking(EB)
    else if (train.v > this.limit) this.brake = SERVICE
    else if (previous === SERVICE && train.v >= Math.max(0, this.limit - 3 / 3.6) && train.v > 0)
      this.brake = SERVICE
    else this.brake = 0

    if (this.brake > previous) {
      this.atcInterventions++
      this.chimes++
    }
    return this.brake
  }
}
