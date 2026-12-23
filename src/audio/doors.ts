import type { DeparturePhase } from '../sim/departure'

export type DoorAudioKind = 'open' | 'close'

export const DOOR_OVERRIDE_PATHS: Record<DoorAudioKind, string> = {
  open: '/audio/doors/open.opus',
  close: '/audio/doors/close.opus',
}

// Exact JR East E235-0 two-tone door chime (ドアチャイム):
//   Pitches: G#5 (830.61 Hz) -> D#5 (622.25 Hz), descending perfect fourth
//   Tempo:   120 BPM (0.50 s per beat), 3 consecutive pairs
//   Onsets:  Pair 1 (0.00, 0.25), Pair 2 (1.00, 1.25), Pair 3 (2.00, 2.25)
export const DOOR_CHIME_HIGH_HZ = 830.61
export const DOOR_CHIME_LOW_HZ = 622.25
export const DOOR_CHIME_PAIR_ONSETS = [0.0, 1.0, 2.0] as const
export const DOOR_CHIME_SECOND_OFFSET = 0.25
export const DOOR_CHIME_ATTACK_S = 0.006
export const DOOR_CHIME_DECAY_S = 0.92
export const DOOR_CHIME_DURATION_S = 3.2

export const DOOR_CHIME_NOTES: readonly { hz: number; onset: number }[] =
  DOOR_CHIME_PAIR_ONSETS.flatMap((pairStart) => [
    { hz: DOOR_CHIME_HIGH_HZ, onset: pairStart },
    { hz: DOOR_CHIME_LOW_HZ, onset: pairStart + DOOR_CHIME_SECOND_OFFSET },
  ])

/**
 * Pure state-transition coordinator for E235-0 door open/close audio.
 * Strictly sequenced with zero overlap against melodies or closing PA:
 * - Arrival (doorsOpen false -> true): plays 'open' (JR East G#5->D#5 chime + door-open slide).
 * - Closing PA finished (phase -> 'doorclose'): plays 'close' (JR East G#5->D#5 chime + slide + thud).
 * - Overrun teleport resets silently without stray audio triggers.
 */
export class DoorAudioCoordinator {
  private wasOpen = false
  private prevPhase: DeparturePhase = 'ready'
  private initialized = false
  openEvents = 0
  closeEvents = 0

  reset(doorsOpen: boolean, phase: DeparturePhase) {
    this.wasOpen = doorsOpen
    this.prevPhase = phase
    this.initialized = true
  }

  update(doorsOpen: boolean, phase: DeparturePhase, overrunTeleported = false): DoorAudioKind | null {
    if (!this.initialized || overrunTeleported) {
      this.reset(doorsOpen, phase)
      return null
    }
    const prevOpen = this.wasOpen
    const prevPhase = this.prevPhase
    this.wasOpen = doorsOpen
    this.prevPhase = phase

    if (!prevOpen && doorsOpen) {
      this.openEvents++
      return 'open'
    }
    if (prevPhase !== 'doorclose' && phase === 'doorclose') {
      this.closeEvents++
      return 'close'
    }
    if (prevOpen && !doorsOpen && prevPhase !== 'doorclose') {
      this.closeEvents++
      return 'close'
    }
    return null
  }
}

/**
 * Pure electronic JR East bell/chime renderer (no DOM/Web Audio dependency so
 * Vitest can verify exact frequencies, 120 BPM onsets, and smooth envelopes).
 * Pure sine fundamental + subtle gentle 2nd harmonic, 6 ms attack, ~0.92 s decay
 * so each G#5 + D#5 pair overlaps harmonically.
 */
export function renderDoorChimeSamples(sampleRate: number): Float32Array {
  const len = Math.ceil(sampleRate * DOOR_CHIME_DURATION_S)
  const out = new Float32Array(len)
  const decayRate = Math.log(20) / DOOR_CHIME_DECAY_S // -26 dB by ~0.92 s

  for (const { hz, onset } of DOOR_CHIME_NOTES) {
    const startIdx = Math.round(onset * sampleRate)
    const noteLen = Math.ceil(sampleRate * (DOOR_CHIME_DECAY_S + 0.08))
    const endIdx = Math.min(len, startIdx + noteLen)
    for (let i = startIdx; i < endIdx; i++) {
      const local = (i - startIdx) / sampleRate
      const attack = local < DOOR_CHIME_ATTACK_S ? local / DOOR_CHIME_ATTACK_S : 1
      const env = attack * Math.exp(-decayRate * local)
      const w = 2 * Math.PI * hz * local
      out[i] += env * (0.34 * Math.sin(w) + 0.055 * Math.sin(w * 2))
    }
  }
  return out
}

function seededNoise(sampleRate: number, seconds: number, seedInit = 31) {
  const len = Math.ceil(sampleRate * seconds)
  const out = new Float32Array(len)
  let seed = seedInit
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    out[i] = seed / 2147483648 - 1
  }
  return out
}

function renderDoorOpen(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const chime = renderDoorChimeSamples(sr)
  const len = Math.ceil(sr * DOOR_CHIME_DURATION_S)
  const buf = ctx.createBuffer(1, len, sr)
  const d = buf.getChannelData(0)
  const raw = seededNoise(sr, DOOR_CHIME_DURATION_S, 19)

  let bp1 = 0
  let bp2 = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    // 1. JR East 3-pair G#5 -> D#5 door-open chime
    let sample = chime[i] ?? 0
    // 2. Subtle electric linear-motor unlock click (t = 0..0.045 s)
    if (t < 0.045) {
      sample += Math.exp(-t * 140) * (Math.sin(2 * Math.PI * 1380 * t) * 0.14 + raw[i] * 0.16)
    }
    // 3. Smooth bandpass-filtered linear-motor slide swoosh (~1.1 s starting with pair 1)
    if (t >= 0.08 && t <= 1.18) {
      const u = (t - 0.08) / 1.1
      const slideEnv = Math.sin(Math.PI * u) ** 1.25
      const centerHz = 460 + 260 * Math.sin(Math.PI * u)
      const f = 2 * Math.sin((Math.PI * Math.min(centerHz, sr * 0.25)) / sr)
      bp1 += f * (raw[i] - bp1 - 0.52 * bp2)
      bp2 += f * bp1
      const humHz = 165 + 58 * Math.sin(Math.PI * u)
      sample += bp2 * 0.2 * slideEnv + Math.sin(2 * Math.PI * humHz * t) * 0.04 * slideEnv
    }
    // 4. Gentle mechanical stop thump at end of door travel (t ~ 1.12 s)
    const dt = t - 1.12
    if (dt >= 0 && dt < 0.2) {
      sample += Math.exp(-dt * 28) * (Math.sin(2 * Math.PI * 86 * dt) * 0.24 + raw[i] * 0.07)
    }
    d[i] = Math.max(-0.95, Math.min(0.95, sample))
  }
  return buf
}

function renderDoorClose(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const chime = renderDoorChimeSamples(sr)
  const totalSec = DOOR_CHIME_DURATION_S
  const len = Math.ceil(sr * totalSec)
  const buf = ctx.createBuffer(1, len, sr)
  const d = buf.getChannelData(0)
  const raw = seededNoise(sr, totalSec, 53)

  let bp1 = 0
  let bp2 = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    // 1. Exact JR East 3-pair G#5 -> D#5 door-close chime (120 BPM)
    let sample = chime[i] ?? 0
    // 2. Electric linear-motor closing slide paired smoothly with pair 2..3 (1.42..2.42 s)
    const st = t - 1.42
    if (st >= 0 && st <= 1.0) {
      const u = st / 1.0
      const env = Math.sin(Math.PI * u) ** 1.3
      const centerHz = 520 + 230 * (1 - u)
      const f = 2 * Math.sin((Math.PI * Math.min(centerHz, sr * 0.25)) / sr)
      bp1 += f * (raw[i] - bp1 - 0.55 * bp2)
      bp2 += f * bp1
      const humHz = 215 - 65 * u
      sample += bp2 * 0.23 * env + Math.sin(2 * Math.PI * humHz * st) * 0.045 * env
    }
    // 3. Soft rubber-seal thud & lock latch click right at shut (t ~ 2.40 s)
    const th = t - 2.4
    if (th >= 0 && th < 0.24) {
      sample +=
        Math.exp(-th * 24) * Math.sin(2 * Math.PI * 74 * th) * 0.34 +
        Math.exp(-th * 95) * (Math.sin(2 * Math.PI * 1120 * th) * 0.14 + raw[i] * 0.15)
    }
    d[i] = Math.max(-0.95, Math.min(0.95, sample))
  }
  return buf
}

export function createDoorAudio(ctx: AudioContext, _cabinBus: AudioNode, paBus: AudioNode) {
  const openSynth = renderDoorOpen(ctx)
  const closeSynth = renderDoorClose(ctx)
  let openBuf: AudioBuffer = openSynth
  let closeBuf: AudioBuffer = closeSynth
  const overridesLoaded = fetch('/audio/doors/index.json')
    .then((r) => (r.ok ? (r.json() as Promise<string[]>) : []))
    .then(async (list) => {
      for (const name of list) {
        if (name === 'open') {
          const r = await fetch(DOOR_OVERRIDE_PATHS.open)
          if (r.ok) openBuf = await ctx.decodeAudioData(await r.arrayBuffer())
        } else if (name === 'close') {
          const r = await fetch(DOOR_OVERRIDE_PATHS.close)
          if (r.ok) closeBuf = await ctx.decodeAudioData(await r.arrayBuffer())
        }
      }
    })
    .catch(() => {
      // Keep synthesized door audio when no optional overrides exist.
    })

  function playKind(kind: DoorAudioKind) {
    const src = ctx.createBufferSource()
    src.buffer = kind === 'open' ? openBuf : closeBuf
    const level = ctx.createGain()
    level.gain.value = 0.8
    src.connect(level)
    // Route both open & close door chimes cleanly through the cabin/platform PA bus.
    level.connect(paBus)
    src.onended = () => level.disconnect()
    src.start(ctx.currentTime)
    return src.buffer.duration
  }

  return {
    overridesLoaded,
    play: playKind,
    open: () => playKind('open'),
    close: () => playKind('close'),
  }
}
