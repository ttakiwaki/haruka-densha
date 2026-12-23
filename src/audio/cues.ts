import type { Service } from '../sim/service'

export type Cue =
  | 'next'
  | 'arrival'
  | 'melody'
  | 'platform'
  | 'inner'
  | 'uchimawari-next'
  | 'uchimawari-arrival'
  | 'uchimawari-platform'

export class Cues {
  private index = -1
  private phase = 0
  private origin = 0
  private initial = true

  constructor(
    private inner: boolean,
    private emit: (code: string, kind: Cue) => void,
    private uchimawari = false,
  ) {}

  update(service: Service, seconds: number) {
    const { train, index, next, waiting, stops } = service
    const platform: Cue = this.uchimawari
      ? 'uchimawari-platform'
      : this.inner
        ? 'inner'
        : 'platform'
    const nextCue: Cue = this.uchimawari ? 'uchimawari-next' : 'next'
    const arrivalCue: Cue = this.uchimawari ? 'uchimawari-arrival' : 'arrival'
    if (this.index !== index) {
      this.index = index
      this.phase = 0
      this.origin = seconds
      if (index === 0 && train.s < 1) {
        this.emit(service.route.stations[0].code, 'melody')
      } else this.initial = false
    }
    // The initial stop has no timetable dwell. Start closing PA after the
    // origin melody finishes, or cancel silently if the train starts moving.
    const initialWait = service.departure.chorusDuration + 0.25
    if (this.initial && (train.s >= 1 || seconds - this.origin >= initialWait)) {
      this.initial = false
      if (train.s < 1) this.emit(service.route.stations[0].code, platform)
    }
    if (waiting) {
      if (index === stops.length - 1) return
      if (this.phase < 3 && service.departure.phase === 'chorus1') {
        this.phase = 3
        this.emit(next.code, 'melody')
      }
      // Strictly sequenced from the departure state machine: closing PA only
      // plays on 1-chorus stops AFTER Chorus 1 has finished (phase === 'closing').
      // On 2-chorus stops phase skips 'closing' and goes straight to 'chorus2'.
      if (this.phase === 3 && service.departure.phase === 'closing') {
        this.phase = 4
        this.emit(next.code, platform)
      }
      return
    }
    if (!this.phase && train.s >= (stops[index - 1]?.s ?? 0) + 26) {
      this.phase = 1
      this.emit(next.code, nextCue)
    }
    if (this.phase === 1 && next.s - train.s <= 245) {
      this.phase = 2
      this.emit(next.code, arrivalCue)
    }
  }
}
