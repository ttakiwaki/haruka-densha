// Pure TypeScript departure-gating state machine (no DOM, Three.js, or Web Audio).
// Models two strictly non-overlapping sequences capped at <= 20 s locked dwell:
//   1-chorus stop: boarding -> chorus1 (locked, zero PA) -> closing PA (locked, solo) -> ready (unlock)
//   2-chorus stop: boarding -> chorus1 (locked, zero PA) -> chorus2 (unlocked, zero PA; cut on Power)

export type DeparturePhase = 'ready' | 'boarding' | 'chorus1' | 'closing' | 'chorus2' | 'cut' | 'final'

export type ChorusPicker = (code: string, stopIndex: number) => 1 | 2

export interface DepartureConfig {
  chorusDuration: number
  closingDuration?: number
  chooser?: ChorusPicker
}

export interface DepartureStepResult {
  startedChorus1: boolean
  startedClosing: boolean
  startedChorus2: boolean
  unlocked: boolean
  cutMelody: boolean
}

export const MAX_DWELL_SECONDS = 20
export const BOARDING_NORMAL_SECONDS = 3.0
export const BOARDING_MAJOR_SECONDS = 5.0
// Longest generated platform closing Opus clip is 5.1185 s.
export const CLOSING_PA_SECONDS = 5.2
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
  startedClosing: false,
  startedChorus2: false,
  unlocked: false,
  cutMelody: false,
}

export class DepartureGate {
  phase: DeparturePhase = 'ready'
  stopCode = ''
  chorusCount: 1 | 2 = 1
  chorus = 0
  elapsed = 0
  chorusEvents = 0
  closingEvents = 0
  cutEvents = 0
  boardingDuration = 0
  lockedDuration = 0
  chorusStartAt = 0
  unlockAt = 0
  readonly chorusDuration: number
  readonly closingDuration: number
  private readonly chooser: ChorusPicker

  constructor(config: DepartureConfig) {
    if (!Number.isFinite(config.chorusDuration) || config.chorusDuration <= 0) {
      throw RangeError('Invalid chorus duration')
    }
    this.chorusDuration = config.chorusDuration
    this.closingDuration = config.closingDuration ?? CLOSING_PA_SECONDS
    this.chooser = config.chooser ?? defaultChorusCount
  }

  get locked() {
    return (
      this.phase === 'boarding' ||
      this.phase === 'chorus1' ||
      this.phase === 'closing' ||
      this.phase === 'final'
    )
  }

  get doorsOpen() {
    return this.locked
  }

  get pilotLamp() {
    return !this.locked
  }

  // Compact integer key (zero allocations) so the renderer detects pilot-lamp,
  // door-lock, closing-PA, or chorus transitions even when ticks/notch are static.
  get stateKey() {
    const code =
      this.phase === 'ready' ? 0 :
      this.phase === 'boarding' ? 1 :
      this.phase === 'chorus1' ? 2 :
      this.phase === 'closing' ? 3 :
      this.phase === 'chorus2' ? 4 :
      this.phase === 'cut' ? 5 : 6
    return (code << 3) | (this.locked ? 4 : 0) | (this.doorsOpen ? 2 : 0) | (this.pilotLamp ? 1 : 0)
  }

  beginStop(code: string, stopIndex: number, now: number, releaseTime = Infinity) {
    this.stopCode = code
    this.chorusCount = this.chooser(code, stopIndex)
    const postChorusLocked = this.chorusCount === 1 ? this.closingDuration : 0
    const baseBoarding = MAJOR_STATIONS.has(code) ? BOARDING_MAJOR_SECONDS : BOARDING_NORMAL_SECONDS
    const maxBoarding = Math.max(0, MAX_DWELL_SECONDS - this.chorusDuration - postChorusLocked)
    const requestedBoarding = Number.isFinite(releaseTime)
      ? Math.max(0, Math.min(MAX_DWELL_SECONDS, releaseTime - now) - this.chorusDuration - postChorusLocked)
      : maxBoarding
    this.boardingDuration = Math.min(baseBoarding, maxBoarding, requestedBoarding)
    this.lockedDuration = Math.min(
      MAX_DWELL_SECONDS,
      this.boardingDuration + this.chorusDuration + postChorusLocked,
    )
    this.chorusStartAt = now + this.boardingDuration
    this.unlockAt = now + this.lockedDuration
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

  lockFinal() {
    this.phase = 'final'
    this.chorus = 0
    this.elapsed = 0
    this.boardingDuration = 0
    this.lockedDuration = 0
    this.unlockAt = 0
  }

  step(dt: number, now: number, notch: number, speed: number): DepartureStepResult {
    if (this.phase === 'boarding') {
      if (now + 1e-9 >= this.chorusStartAt) {
        this.phase = 'chorus1'
        this.chorus = 1
        this.elapsed = 0
        this.chorusEvents++
        return {
          startedChorus1: true,
          startedClosing: false,
          startedChorus2: false,
          unlocked: false,
          cutMelody: false,
        }
      }
      return NO_OP
    }
    if (this.phase === 'chorus1') {
      this.elapsed += dt
      if (this.elapsed + 1e-9 >= this.chorusDuration) {
        if (this.chorusCount === 2) {
          this.phase = 'chorus2'
          this.chorus = 2
          this.elapsed = 0
          this.chorusEvents++
          return {
            startedChorus1: false,
            startedClosing: false,
            startedChorus2: true,
            unlocked: true,
            cutMelody: false,
          }
        }
        this.phase = 'closing'
        this.chorus = 0
        this.elapsed = 0
        this.closingEvents++
        return {
          startedChorus1: false,
          startedClosing: true,
          startedChorus2: false,
          unlocked: false,
          cutMelody: false,
        }
      }
      return NO_OP
    }
    if (this.phase === 'closing') {
      this.elapsed += dt
      if (this.elapsed + 1e-9 >= this.closingDuration) {
        this.phase = 'ready'
        this.chorus = 0
        this.elapsed = 0
        return {
          startedChorus1: false,
          startedClosing: false,
          startedChorus2: false,
          unlocked: true,
          cutMelody: false,
        }
      }
      return NO_OP
    }
    if (this.phase === 'chorus2') {
      if (notch > 0 || speed > 0) {
        this.phase = 'cut'
        this.chorus = 0
        this.cutEvents++
        return {
          startedChorus1: false,
          startedClosing: false,
          startedChorus2: false,
          unlocked: false,
          cutMelody: true,
        }
      }
      this.elapsed += dt
      if (this.elapsed + 1e-9 >= this.chorusDuration) {
        this.phase = 'ready'
        this.chorus = 0
        this.elapsed = 0
      }
      return NO_OP
    }
    return NO_OP
  }
}
