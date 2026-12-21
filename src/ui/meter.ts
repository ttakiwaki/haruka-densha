export class FrameMeter {
  private start = 0
  private frames = 0
  fps = 0
  ms = 0
  samples = 0

  tick(now: number) {
    if (this.frames === 0) this.start = now
    this.frames++
    const elapsed = now - this.start
    if (elapsed < 500) return
    this.ms = elapsed / (this.frames - 1)
    this.fps = 1000 / this.ms
    this.samples++
    this.start = now
    this.frames = 1
  }
}
