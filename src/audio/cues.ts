import type { Service } from '../sim/service'

export type Cue = 'next' | 'arrival' | 'melody' | 'platform' | 'inner'

export class Cues {
  private index = -1
  private phase = 0
  private origin = 0
  private initial = true

  constructor(private inner: boolean, private emit: (code: string, kind: Cue) => void) {}

  update(service: Service, seconds: number) {
    const { train, index, next, waiting, stops } = service
    const platform = this.inner ? 'inner' : 'platform'
    if (this.index !== index) {
      this.index = index
      this.phase = 0
      this.origin = seconds
      if (index === 0 && train.s < 1) {
        this.emit(service.route.stations[0].code, 'melody')
      } else this.initial = false
    }
    // The initial stop has no timetable dwell. Warn only if still at the platform.
    if (this.initial && (train.s >= 1 || seconds - this.origin >= 10.8)) {
      this.initial = false
      if (train.s < 1) this.emit(service.route.stations[0].code, platform)
    }
    if (waiting) {
      if (index === stops.length - 1) return
      if (this.phase < 3 && service.departureIn <= 16) {
        this.phase = 3
        this.emit(next.code, 'melody')
      }
      if (this.phase === 3 && service.departureIn <= 5.1) {
        this.phase = 4
        this.emit(next.code, platform)
      }
      return
    }
    if (!this.phase && train.s >= (stops[index - 1]?.s ?? 0) + 26) {
      this.phase = 1
      this.emit(next.code, 'next')
    }
    if (this.phase === 1 && next.s - train.s <= 245) {
      this.phase = 2
      this.emit(next.code, 'arrival')
    }
  }
}
