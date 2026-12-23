import type { DeparturePhase } from '../sim/departure'

export type PassengerPhase = 'waiting' | 'alighting' | 'boarding' | 'closing'

export interface PassengerSnapshot {
  phase: PassengerPhase
  /** 0..1 normalized progress within the current active phase */
  progress: number
  /** True while the train is stopped with doors open/closing at this platform */
  atPlatform: boolean
}

export const ALIGHT_WINDOW_SECONDS = 2.1

/**
 * Pure state-transition mapping from train/departure state to station commuter behavior:
 * - Approaching / departing / doors closed: 'waiting' (queued behind yellow strip + concourse strollers)
 * - First ~2.1 s of doorsOpen ('boarding'): 'alighting' (passengers exit car -> walk away toward stairs)
 * - Remaining 'boarding' / 'chorus1': 'boarding' (queued commuters step into open doors & vanish inside car)
 * - 'closing' / 'chorus2' / 'cut' while train is still waiting or pulling out: 'closing'
 *   (boarding halts immediately; remaining commuters stay behind yellow line watching the train depart)
 */
export function resolvePassengerState(
  waiting: boolean,
  doorsOpen: boolean,
  departurePhase: DeparturePhase,
  dwellElapsed: number,
  chorusElapsed: number,
  boardingDuration: number,
  chorusDuration: number,
  distanceToStop: number,
  trainSpeed: number,
): PassengerSnapshot {
  const near = Math.abs(distanceToStop) < 420
  if (!near) {
    return { phase: 'waiting', progress: 0, atPlatform: false }
  }
  if (!waiting) {
    // Train is moving past or away from station — keep commuters safely behind yellow strip.
    return {
      phase: trainSpeed > 0.2 && distanceToStop < -2 ? 'closing' : 'waiting',
      progress: 0,
      atPlatform: Math.abs(distanceToStop) < 260,
    }
  }
  if (departurePhase === 'closing' || departurePhase === 'doorclose' || departurePhase === 'chorus2') {
    const p =
      departurePhase === 'closing'
        ? Math.min(1, chorusElapsed / 1.5)
        : 1
    return { phase: 'closing', progress: p, atPlatform: true }
  }
  if (doorsOpen && departurePhase === 'boarding') {
    const alightDur = Math.min(ALIGHT_WINDOW_SECONDS, Math.max(0.8, boardingDuration * 0.58))
    if (dwellElapsed < alightDur) {
      return {
        phase: 'alighting',
        progress: Math.max(0, Math.min(1, dwellElapsed / alightDur)),
        atPlatform: true,
      }
    }
    const boardTotal = Math.max(1.2, boardingDuration - alightDur + chorusDuration * 0.72)
    return {
      phase: 'boarding',
      progress: Math.max(0, Math.min(1, (dwellElapsed - alightDur) / boardTotal)),
      atPlatform: true,
    }
  }
  if (doorsOpen && departurePhase === 'chorus1') {
    const alightDur = Math.min(ALIGHT_WINDOW_SECONDS, Math.max(0.8, boardingDuration * 0.58))
    const boardTotal = Math.max(1.2, Math.max(0, boardingDuration - alightDur) + chorusDuration * 0.72)
    const t = Math.max(0, boardingDuration - alightDur) + chorusElapsed
    return {
      phase: 'boarding',
      progress: Math.max(0, Math.min(1, t / boardTotal)),
      atPlatform: true,
    }
  }
  return { phase: 'waiting', progress: 0, atPlatform: true }
}

/**
 * Computes lateral offset relative to the track axis for a commuter given
 * their queue slot, platform geometry, and current passenger phase.
 * Positive values are away from the track inside the platform.
 */
export function platformLayout(mode: 'outer-left' | 'outer-right' | 'inner-right') {
  if (mode === 'outer-left') {
    return {
      trackX: 0,
      inward: -1, // moving from track into platform
      doorInsideX: -1.2,
      screenDoorX: -1.83,
      queue1X: -2.98,
      queue2X: -3.56,
      strollX: -4.1,
      faceYaw: Math.PI / 2, // facing +x toward track 0
    }
  }
  if (mode === 'outer-right') {
    return {
      trackX: 0,
      inward: 1,
      doorInsideX: 1.2,
      screenDoorX: 1.83,
      queue1X: 2.98,
      queue2X: 3.56,
      strollX: 4.1,
      faceYaw: -Math.PI / 2, // facing -x toward track 0
    }
  }
  // Uchimawari inner track at x = +10.5, platform always on cab right (cw-left of Track 1)
  return {
    trackX: 10.5,
    inward: -1,
    doorInsideX: 9.3,
    screenDoorX: 8.67,
    queue1X: 7.52,
    queue2X: 6.94,
    strollX: 6.46,
    faceYaw: Math.PI / 2, // facing +x toward track 1
  }
}
