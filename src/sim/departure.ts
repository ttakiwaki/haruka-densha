// Pure TypeScript departure-gating state machine (no DOM, Three.js, or Web Audio).
// Supports both authentic Yamanote departure modes with zero audio overlap:
//   Conductor (車掌乗務):
//     1-chorus: boarding -> chorus1 (locked) -> closing PA (locked, solo) -> doorclose (chime+slide) -> ready
//     2-chorus: boarding -> chorus1 (locked) -> chorus2 (locked) -> closing PA (locked, solo) -> doorclose (chime+slide) -> ready
//   One-Man (ワンマン列車):
//     boarding -> chorus1 (loops continuously, locked) --[D key]--> cut melody -> closing PA (solo) -> doorclose (chime+slide) -> ready

export type OperationMode = 'conductor' | 'oneman'
export type DeparturePhase = 'ready' | 'boarding' | 'chorus1' | 'chorus2' | 'closing' | 'doorclose' | 'final'

export type ChorusPicker = (code: string, stopIndex: number) => 1 | 2

export interface DepartureConfig {
  chorusDuration: number
  closingDuration?: number
  doorCloseDuration?: number
  chooser?: ChorusPicker
  operationMode?: OperationMode
}

export interface DepartureStepResult {
  startedChorus1: boolean
  startedChorus2: boolean
  startedClosing: boolean
  startedDoorClose: boolean
  unlocked: boolean
  cutMelody: boolean
}

export const MAX_DWELL_SECONDS = 24
export const BOARDING_NORMAL_SECONDS = 2.0
export const BOARDING_MAJOR_SECONDS = 3.0
// Longest generated platform closing Opus clip is 5.1185 s.
export const CLOSING_PA_SECONDS = 5.15
// Closing 3-pair G#5->D#5 chime (attacks at 0.00/0.25, 1.00/1.25, 2.00/2.25) + electric slide/thud.
export const DOOR_CLOSE_SECONDS = 2.6
export const CHORUS_DURATION_SOTOMAWARI = 8.885
export const CHORUS_DURATION_UCHIMAWARI = 7.764
export const MAJOR_STATIONS = new Set([
  'JY01',
  'JY03',
  'JY05',
  'JY13',
  'JY17',
  'JY20',
  'JY24',
  'JY25',
])

/**
 * Deterministic 50/50 selector alternating between 1-chorus and 2-chorus stops
 * along the Yamanote loop in both directions so players hear both right away.
 */
export function defaultChorusCount(code: string, stopIndex: number): 1 | 2 {
  const digits = code.replace(/\D/g, '')
  if (digits.length > 0) {
    const num = Number.parseInt(digits, 10)
    if (Number.isFinite(num)) return num % 2 === 0 ? 2 : 1
  }
  return stopIndex % 2 === 0 ? 1 : 2
}

const NO_OP: DepartureStepResult = {
  startedChorus1: false,
  startedChorus2: false,
  startedClosing: false,
  startedDoorClose: false,
  unlocked: false,
  cutMelody: false,
}

export class DepartureGate {
  phase: DeparturePhase = 'ready'
  operationMode: OperationMode
  stopCode = ''
  chorusCount: 1 | 2 = 1
  chorus = 0
  elapsed = 0
  chorusEvents = 0
  closingEvents = 0
  doorCloseEvents = 0
  cutEvents = 0
  boardingDuration = 0
  lockedDuration = 0
  chorusStartAt = 0
  unlockAt = 0
  readonly chorusDuration: number
  readonly closingDuration: number
  readonly doorCloseDuration: number
  private readonly chooser: ChorusPicker

  constructor(config: DepartureConfig) {
    if (!Number.isFinite(config.chorusDuration) || config.chorusDuration <= 0) {
      throw RangeError('Invalid chorus duration')
    }
    this.chorusDuration = config.chorusDuration
    this.closingDuration = config.closingDuration ?? CLOSING_PA_SECONDS
    this.doorCloseDuration = config.doorCloseDuration ?? DOOR_CLOSE_SECONDS
    this.chooser = config.chooser ?? defaultChorusCount
    this.operationMode = config.operationMode ?? 'conductor'
  }

  get locked() {
    return this.phase !== 'ready'
  }

  get doorsOpen() {
    return this.phase !== 'ready'
  }

  get pilotLamp() {
    return this.phase === 'ready'
  }

  get awaitingOneManClose() {
    return this.operationMode === 'oneman' && (this.phase === 'boarding' || this.phase === 'chorus1')
  }

  // Compact integer key (zero allocations) so the renderer detects pilot-lamp,
  // door-lock, closing-PA, or chorus transitions even when ticks/notch are static.
  get stateKey() {
    const code =
      this.phase === 'ready' ? 0 :
      this.phase === 'boarding' ? 1 :
      this.phase === 'chorus1' ? 2 :
      this.phase === 'chorus2' ? 3 :
      this.phase === 'closing' ? 4 :
      this.phase === 'doorclose' ? 5 : 6
    return (
      (code << 4) |
      (this.operationMode === 'oneman' ? 8 : 0) |
      (this.locked ? 4 : 0) |
      (this.doorsOpen ? 2 : 0) |
      (this.pilotLamp ? 1 : 0)
    )
  }

  beginStop(code: string, stopIndex: number, now: number, releaseTime = Infinity) {
    this.stopCode = code
    this.chorusCount = this.operationMode === 'oneman' ? 1 : this.chooser(code, stopIndex)
    const baseBoarding = MAJOR_STATIONS.has(code) ? BOARDING_MAJOR_SECONDS : BOARDING_NORMAL_SECONDS
    if (this.operationMode === 'oneman') {
      // One-Man stays open with melody looping indefinitely until driver presses D.
      this.boardingDuration = baseBoarding
      this.lockedDuration = this.boardingDuration + this.chorusDuration + this.closingDuration + this.doorCloseDuration
      this.chorusStartAt = now + this.boardingDuration
      this.unlockAt = Infinity
    } else {
      const melodyTotal = this.chorusCount * this.chorusDuration
      const tailTotal = this.closingDuration + this.doorCloseDuration
      const maxBoarding = this.chorusCount === 2 ? 0.5 : Math.max(0, MAX_DWELL_SECONDS - melodyTotal - tailTotal)
      const requestedBoarding = Number.isFinite(releaseTime)
        ? Math.max(0, Math.min(MAX_DWELL_SECONDS, releaseTime - now) - melodyTotal - tailTotal)
        : maxBoarding
      this.boardingDuration = Math.min(baseBoarding, maxBoarding, requestedBoarding)
      this.lockedDuration = this.boardingDuration + melodyTotal + tailTotal
      this.chorusStartAt = now + this.boardingDuration
      this.unlockAt = now + this.lockedDuration
    }
    this.elapsed = 0
    if (this.boardingDuration <= 1e-9) {
      this.phase = 'chorus1'
      this.chorus = 1
      this.chorusEvents++
    } else {
      this.phase = 'boarding'
      this.chorus = 0
    }
  }

  /**
   * One-Man driver trigger (`D` key). Ignored completely in Conductor mode or
   * outside boarding/chorus1 so players can never override a conductor stop.
   */
  requestClose(): boolean {
    if (!this.awaitingOneManClose) return false
    if (this.phase === 'chorus1') this.cutEvents++
    this.phase = 'closing'
    this.chorus = 0
    this.elapsed = 0
    this.closingEvents++
    return true
  }

  lockFinal() {
    this.phase = 'final'
    this.chorus = 0
    this.elapsed = 0
    this.boardingDuration = 0
    this.lockedDuration = 0
    this.unlockAt = 0
  }

  step(dt: number, now: number, _notch: number, _speed: number): DepartureStepResult {
    if (this.phase === 'boarding') {
      if (now + 1e-9 >= this.chorusStartAt) {
        this.phase = 'chorus1'
        this.chorus = 1
        this.elapsed = 0
        this.chorusEvents++
        return { ...NO_OP, startedChorus1: true }
      }
      return NO_OP
    }
    if (this.phase === 'chorus1') {
      this.elapsed += dt
      // One-Man loops Chorus 1 indefinitely until the player presses D.
      if (this.operationMode === 'oneman') {
        if (this.elapsed >= this.chorusDuration) {
          this.elapsed -= this.chorusDuration
        }
        return NO_OP
      }
      if (this.elapsed + 1e-9 >= this.chorusDuration) {
        if (this.chorusCount === 2) {
          this.phase = 'chorus2'
          this.chorus = 2
          this.elapsed = 0
          this.chorusEvents++
          return { ...NO_OP, startedChorus2: true }
        }
        this.phase = 'closing'
        this.chorus = 0
        this.elapsed = 0
        this.closingEvents++
        return { ...NO_OP, startedClosing: true }
      }
      return NO_OP
    }
    if (this.phase === 'chorus2') {
      this.elapsed += dt
      if (this.elapsed + 1e-9 >= this.chorusDuration) {
        this.phase = 'closing'
        this.chorus = 0
        this.elapsed = 0
        this.closingEvents++
        return { ...NO_OP, startedClosing: true }
      }
      return NO_OP
    }
    if (this.phase === 'closing') {
      this.elapsed += dt
      if (this.elapsed + 1e-9 >= this.closingDuration) {
        this.phase = 'doorclose'
        this.chorus = 0
        this.elapsed = 0
        this.doorCloseEvents++
        return { ...NO_OP, startedDoorClose: true }
      }
      return NO_OP
    }
    if (this.phase === 'doorclose') {
      this.elapsed += dt
      if (this.elapsed + 1e-9 >= this.doorCloseDuration) {
        this.phase = 'ready'
        this.chorus = 0
        this.elapsed = 0
        return { ...NO_OP, unlocked: true }
      }
      return NO_OP
    }
    return NO_OP
  }
}
