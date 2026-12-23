// Lightweight synthesized Web Audio SFX for the title screen & setup menu rail.
// Inspired by crisp JR East station/cab touchscreen consoles (zero external files).

export type UiSfxKind = 'hover' | 'click' | 'back' | 'depart'

interface ToneSpec {
  hz: number
  endHz?: number
  delay: number
  duration: number
  gain: number
  type?: OscillatorType
}

export const UI_SFX_PATTERNS: Record<UiSfxKind, readonly ToneSpec[]> = {
  // Subtle crisp tick when moving between menu items
  hover: [
    { hz: 1480, delay: 0, duration: 0.022, gain: 0.04, type: 'sine' },
  ],
  // Clean soft two-step confirmation tap
  click: [
    { hz: 987.77, delay: 0, duration: 0.042, gain: 0.075, type: 'sine' },
    { hz: 1318.51, delay: 0.028, duration: 0.068, gain: 0.065, type: 'triangle' },
  ],
  // Gentle descending cancel / back tone
  back: [
    { hz: 880, endHz: 622.25, delay: 0, duration: 0.075, gain: 0.065, type: 'sine' },
  ],
  // Crisp JR-inspired ascending chime on DEPART
  depart: [
    { hz: 659.25, delay: 0, duration: 0.16, gain: 0.095, type: 'sine' },
    { hz: 830.61, delay: 0.055, duration: 0.19, gain: 0.095, type: 'sine' },
    { hz: 987.77, delay: 0.11, duration: 0.28, gain: 0.105, type: 'triangle' },
  ],
}

export function createUiSfx(getVolumePct: () => number) {
  let ctx: AudioContext | null = null
  let lastHoverAt = 0
  let lastClickAt = 0

  function ensureContext(): AudioContext | null {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      if (!ctx) ctx = new Ctor()
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      return ctx
    } catch {
      return null
    }
  }

  function play(kind: UiSfxKind) {
    const vol = Math.max(0, Math.min(1, getVolumePct() / 100))
    if (vol <= 0.001) return
    const nowMs = performance.now()
    if (kind === 'hover') {
      if (nowMs - lastHoverAt < 35) return
      lastHoverAt = nowMs
    } else if (kind === 'click' || kind === 'back') {
      if (nowMs - lastClickAt < 25) return
      lastClickAt = nowMs
    }
    const audio = ensureContext()
    if (!audio || audio.state === 'closed') return
    const t0 = audio.currentTime + 0.002
    for (const tone of UI_SFX_PATTERNS[kind]) {
      const osc = audio.createOscillator()
      const env = audio.createGain()
      osc.type = tone.type ?? 'sine'
      const start = t0 + tone.delay
      const end = start + tone.duration
      osc.frequency.setValueAtTime(tone.hz, start)
      if (tone.endHz !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(tone.endHz, end)
      }
      const peak = tone.gain * vol
      env.gain.setValueAtTime(0.0001, start)
      env.gain.linearRampToValueAtTime(peak, start + 0.005)
      env.gain.exponentialRampToValueAtTime(0.0001, end)
      osc.connect(env)
      env.connect(audio.destination)
      osc.start(start)
      osc.stop(end + 0.01)
      osc.onended = () => {
        osc.disconnect()
        env.disconnect()
      }
    }
  }

  return {
    play,
    hover: () => play('hover'),
    click: () => play('click'),
    back: () => play('back'),
    depart: () => play('depart'),
    unlock: () => {
      void ensureContext()
    },
  }
}
