import { EB } from '../sim/train'

export class Mascon {
  notch = 0
  paused = false
  private previous = 0

  set(value: number) {
    if (Number.isFinite(value)) this.notch = Math.min(5, Math.max(EB, Math.round(value)))
  }

  key(code: string) {
    if (this.paused) return false
    switch (code) {
      case 'KeyW': case 'ArrowUp': this.set(this.notch + 1); break
      case 'KeyS': case 'ArrowDown': this.set(this.notch - 1); break
      case 'KeyN': this.set(0); break
      case 'Space': this.set(EB); break
      default: return false
    }
    return true
  }

  // Standard mapping. D-pad and stick detents fire once per excursion.
  poll(pad?: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] } | null) {
    if (this.paused || !pad) {
      this.previous = 0
      return
    }
    const y = pad.axes[1] ?? 0
    const buttons = pad.buttons
    const action = buttons[1]?.pressed ? EB : buttons[0]?.pressed ? 2
      : buttons[12]?.pressed || y < -0.6 ? 1
      : buttons[13]?.pressed || y > 0.6 ? -1 : 0
    if (action === EB) this.set(EB)
    else if (action && this.previous !== action) this.set(action === 2 ? 0 : this.notch + action)
    this.previous = action
  }

  bind(slider: HTMLInputElement) {
    const events = new AbortController()
    const options = { signal: events.signal }
    window.addEventListener('keydown', event => {
      if (this.paused) return
      if (event.target instanceof Element && event.target.closest('header a') && (event.code.startsWith('Arrow') || event.code === 'Space')) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.repeat && event.code === 'Space') return event.preventDefault()
      if (this.key(event.code)) event.preventDefault()
    }, options)
    slider.addEventListener('input', () => {
      if (this.paused) {
        slider.valueAsNumber = this.notch
        return
      }
      this.set(slider.valueAsNumber)
    }, options)
    slider.addEventListener('wheel', event => {
      if (this.paused) return
      event.preventDefault()
      this.set(this.notch - Math.sign(event.deltaY))
    }, { ...options, passive: false })
    window.addEventListener('blur', () => {
      if (!this.paused) this.set(EB)
    }, options)
    return () => events.abort()
  }
}
