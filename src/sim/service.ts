import { DT, SERVICE, Train } from './train'
import { Atc, MAX_SPEED, PATTERN_DECEL } from './atc'
import {
  CHORUS_DURATION_SOTOMAWARI,
  CHORUS_DURATION_UCHIMAWARI,
  DepartureGate,
  type ChorusPicker,
  type OperationMode,
} from './departure'

export type RouteDirection = 'sotomawari' | 'uchimawari'
export type StopGrade = 'PERFECT' | 'GREAT' | 'GOOD' | 'OK'

export interface StopResult {
  code: string
  nameEn: string
  deltaM: number
  lateS: number
  grade: StopGrade
  onTime: boolean
  overrun: boolean
}

export interface RunSummary {
  stopsCompleted: number
  totalStops: number
  averageStopErrorM: number
  overruns: number
  onTimeRatePct: number
  distanceDrivenM: number
  results: StopResult[]
}

export function gradeStop(deltaM: number): StopGrade {
  const err = Math.abs(deltaM)
  if (err <= 1.0) return 'PERFECT'
  if (err <= 2.5) return 'GREAT'
  if (err <= 5.0) return 'GOOD'
  return 'OK'
}

export function formatStopTiming(lateS: number): string {
  const rounded = Math.round(lateS)
  if (Math.abs(rounded) < 1) return '定刻'
  return `${rounded > 0 ? '+' : ''}${rounded} s`
}

export function formatStopBadge(result: StopResult): string {
  const sign = result.deltaM >= 0 ? '+' : ''
  return `${result.grade} · ${sign}${result.deltaM.toFixed(1)} m · ${formatStopTiming(result.lateS)}`
}

export interface Station { code: string; s: number; nameEn: string }
export interface Route { lengthM: number; stations: Station[] }
export const LOOP_SECONDS = 59 * 60
const dwell = 22

// Distribute running time by distance plus a fixed acceleration/braking allowance.
// Start at departure and end at arrival, with 29 intermediate dwells.
export function timetable(route: Route) {
  const count = route.stations.length
  const allowance = 33
  const cruise = LOOP_SECONDS - dwell * (count - 1) - count * allowance
  return route.stations.map((_, i) => {
    const station = route.stations[(i + 1) % count]
    const s = i + 1 === count ? route.lengthM : station.s
    const arrival = Math.round(cruise * s / route.lengthM) + allowance * (i + 1) + dwell * i
    return { ...station, s, arrival, departure: arrival + (i + 1 === count ? 0 : dwell) }
  })
}

export class Score {
  cm = 0
  seconds = 0
  accuracy = 0
  timing = 0
  comfort = 100
  overruns = 0
  atcInterventions = 0

  observe(train: Train) {
    const weight = train.v < 2 ? 16 : 3
    this.comfort = Math.max(0, this.comfort - weight * DT * Math.max(0, Math.abs(train.jerk) - 0.8))
  }

  finish(offset: number, late: number) {
    this.cm = Math.round(offset * 100)
    this.seconds = late
    this.accuracy = Math.max(0, 100 - Math.max(0, Math.abs(offset) * 100 - 50))
    this.timing = Math.max(0, 100 - 5 * Math.max(0, Math.abs(late) - 1))
  }
}

export interface Profile { grade: number[]; curvature: number[] }

export class Service {
  readonly train = new Train()
  readonly atc = new Atc()
  readonly departure: DepartureGate
  readonly stops
  readonly scores
  index = 0
  ticks = 0
  waiting = false
  overrun = false
  overrunTeleports = 0
  totalOverruns = 0
  lastOverrunCode = ''
  stopResults: StopResult[] = []
  lastStopResult: StopResult | null = null
  stopResultEvents = 0
  complete = false
  blockEnd = Infinity // absolute movement authority, including desired separation
  private releaseTime = 0
  private readonly spacing: number
  private readonly curveSpeeds: Float64Array
  private cachedKnot = -1
  private cachedEnd = -1
  private pastLimit = MAX_SPEED
  private futureIndex = 0
  private futureTarget = MAX_SPEED
  private upcomingCurve = MAX_SPEED

  constructor(
    readonly route: Route,
    readonly profile: Profile,
    stopCount = route.stations.length,
    private profileStart = 0,
    readonly direction: RouteDirection = 'sotomawari',
    chorusPicker?: ChorusPicker,
    strictAtc = false,
    operationMode: OperationMode = 'conductor',
  ) {
    this.stops = timetable(route).slice(0, stopCount)
    this.scores = this.stops.map(() => new Score())
    this.atc.setStrict(strictAtc)
    this.departure = new DepartureGate({
      chorusDuration: direction === 'uchimawari' ? CHORUS_DURATION_UCHIMAWARI : CHORUS_DURATION_SOTOMAWARI,
      chooser: chorusPicker,
      operationMode,
    })
    this.spacing = route.lengthM / profile.grade.length
    this.curveSpeeds = Float64Array.from(profile.curvature,
      curvature => curvature > 0.002 ? Math.sqrt(1.25 / curvature) : MAX_SPEED)
  }

  get operationMode(): OperationMode { return this.departure.operationMode }
  set operationMode(mode: OperationMode) { this.departure.operationMode = mode }
  get awaitingOneManClose() { return this.waiting && this.departure.awaitingOneManClose }
  requestDoorClose() { return this.waiting && this.departure.requestClose() }

  get strictAtc() { return this.atc.strict }
  set strictAtc(enabled: boolean) { this.atc.setStrict(enabled) }

  get time() { return this.ticks * DT }
  get departureIn() { return Math.max(0, this.releaseTime - this.time) }
  get position() { return (this.profileStart + this.train.s) % this.route.lengthM }
  get next() { return this.stops[this.index] }
  get doorsOpen() { return this.departure.doorsOpen }
  get pilotLamp() { return this.departure.pilotLamp && !this.overrun && !this.complete }

  get atcInterventions() { return this.atc.atcInterventions }

  getRunSummary(): RunSummary {
    const valid = this.stopResults.filter((r) => !r.overrun)
    const count = valid.length
    const avgErr = count
      ? valid.reduce((sum, r) => sum + Math.abs(r.deltaM), 0) / count
      : 0
    const onTimeCount = valid.filter((r) => r.onTime).length
    return {
      stopsCompleted: count,
      totalStops: this.stops.length,
      averageStopErrorM: avgErr,
      overruns: this.totalOverruns,
      onTimeRatePct: count ? Math.round((onTimeCount / count) * 100) : 0,
      distanceDrivenM: Math.max(0, this.train.s),
      results: this.stopResults.slice(),
    }
  }

  // Enter stopped boarding state with brisk Conductor dwell (re-baselining early
  // arrivals cleanly) or open-ended One-Man dwell awaiting player's `D` key.
  private beginStationDwell() {
    this.waiting = true
    if (this.index < this.stops.length - 1) {
      this.departure.beginStop(this.next.code, this.index, this.time)
      const plannedDwell = this.departure.lockedDuration
      this.releaseTime = this.operationMode === 'oneman' ? Infinity : this.time + plannedDwell
      if (Number.isFinite(this.releaseTime)) {
        const shift = this.releaseTime - this.next.departure
        if (shift < 0) {
          for (let j = this.index; j < this.stops.length; j++) {
            this.stops[j].departure += shift
            if (j > this.index) this.stops[j].arrival += shift
          }
        }
      }
    } else {
      this.releaseTime = this.time
      this.departure.lockFinal()
    }
  }

  // Snap train cleanly back to the missed station's exact stopping marker in
  // the normal stopped/boarding state so the player cannot blow past stations.
  private teleportToMissedStop() {
    const { train } = this
    train.s = this.next.s
    train.v = 0
    train.a = 0
    train.jerk = 0
    train.motor = 0
    train.cylinder = SERVICE
    this.overrun = false
    this.atc.brake = 0
    this.atc.warning = false
    this.atc.emergency = false
    this.lastOverrunCode = this.next.code
    this.overrunTeleports++
    this.beginStationDwell()
  }

  // Explicit penalty recovery after stopping beyond the marker. Doors stay
  // closed and the missed station receives zero accuracy and timing points.
  skipOverrun() {
    if (!this.overrun || this.train.v !== 0) return false
    this.overrun = false
    if (this.index === this.stops.length - 1) this.complete = true
    else this.index++
    return true
  }

  // Within a knot interval all future squared speed envelopes have the
  // same slope, so only the most restrictive one can control the needle.
  private restrictCurves(k: number) {
    const i = Math.floor(k)
    const end = Math.floor(k + 600 / this.spacing)
    if (i !== this.cachedKnot || end !== this.cachedEnd) {
      this.cachedKnot = i
      this.cachedEnd = end
      this.pastLimit = this.upcomingCurve = this.futureTarget = MAX_SPEED
      let best = Infinity
      const n = this.curveSpeeds.length
      for (let j = i - Math.ceil(220 / this.spacing); j <= end; j++) {
        const speed = this.curveSpeeds[((j % n) + n) % n]
        if (speed >= MAX_SPEED) continue
        this.upcomingCurve = Math.min(this.upcomingCurve, speed)
        if (j <= i) this.pastLimit = Math.min(this.pastLimit, speed)
        else {
          const cap = speed * speed + 2 * PATTERN_DECEL * (j - i) * this.spacing
          if (cap < best) {
            best = cap
            this.futureTarget = speed
            this.futureIndex = j
          }
        }
      }
    }
    this.atc.restrict(0, this.pastLimit)
    if (this.futureTarget < MAX_SPEED)
      this.atc.restrict((this.futureIndex - k) * this.spacing, this.futureTarget)
    this.atc.upcoming = Math.min(this.atc.upcoming, this.upcomingCurve)
  }

  step(notch: number) {
    if (this.complete || (this.waiting && this.index === this.stops.length - 1)) return
    this.ticks++
    if (this.waiting) {
      const gate = this.departure.step(DT, this.time, notch, this.train.v)
      if (!gate.unlocked) {
        this.train.step(-7)
        return
      }
      this.index++
      this.waiting = false
    } else {
      this.departure.step(DT, this.time, notch, this.train.v)
    }
    const { train, atc, profile, spacing } = this
    const k = this.position / spacing
    const i = Math.floor(k)
    const n = profile.grade.length
    const grade = profile.grade[i] + (profile.grade[(i + 1) % n] - profile.grade[i]) * (k - i)
    const radius = 1 / profile.curvature[i]
    atc.begin()
    // Leave a metre of clearance at a protected block boundary.
    if (Number.isFinite(this.blockEnd)) atc.restrict(this.blockEnd - 1 - train.s)
    // Estimate curve speed from 1.25 m/s² lateral acceleration. Cover
    // the 220 m consist and the entire 90 km/h approach pattern.
    this.restrictCurves(k)
    const interventions = atc.atcInterventions
    train.step(notch, grade, radius, atc.supervise(train, notch))
    const score = this.scores[this.index]
    if (atc.atcInterventions > interventions) {
      score.atcInterventions++
      score.comfort = Math.max(0, score.comfort - 10)
    }
    if (!this.overrun && train.s > this.next.s + 5) {
      this.overrun = true
      score.overruns++
      this.totalOverruns++
      score.accuracy = score.timing = 0
      score.comfort = Math.max(0, score.comfort - 20)
    }
    if (this.overrun) {
      score.cm = Math.round((train.s - this.next.s) * 100)
      // Automatically teleport back to the missed station's exact stopping
      // marker if stopped past +5 m OR blowing past +20 m without stopping.
      if (train.v === 0 || train.s > this.next.s + 20) {
        this.teleportToMissedStop()
        return
      }
    }
    score.observe(train)
    if (!this.overrun && !train.v && Math.abs(train.s - this.next.s) <= 5 && this.blockEnd - 1 >= this.next.s) {
      const deltaM = train.s - this.next.s
      const lateS = this.time - this.next.arrival
      score.finish(deltaM, lateS)
      const result: StopResult = {
        code: this.next.code,
        nameEn: this.next.code === 'JY24' ? 'Ōsaki' : this.next.nameEn,
        deltaM,
        lateS,
        grade: gradeStop(deltaM),
        onTime: Math.abs(lateS) <= 15,
        overrun: false,
      }
      this.stopResults.push(result)
      this.lastStopResult = result
      this.stopResultEvents++
      this.beginStationDwell()
    }
  }
}
