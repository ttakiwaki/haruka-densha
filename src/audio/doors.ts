import type { DeparturePhase } from '../sim/departure'

export type DoorAudioKind = 'open' | 'close' | 'close-quiet'

export const DOOR_OVERRIDE_PATHS: Record<'open' | 'close', string> = {
  open: '/audio/doors/open.opus',
  close: '/audio/doors/close.opus',
}

/**
 * Pure state-transition coordinator for E235-0 door open/close audio.
 * Strictly avoids clobbering melodies (Chorus 1 / Chorus 2) or overlapping
 * awkwardly with the platform closing announcement:
 * - Arrival (doorsOpen false -> true): plays 'open'.
 * - 1-chorus stop (closing -> ready, zero melody/PA active): plays full
 *   3-repeat JR East door chime + linear-motor slide + rubber-seal thud.
 * - 2-chorus stop (chorus1 -> chorus2, melody playing): plays 'close-quiet'
 *   (soft linear-motor slide + seal thud only, never cutting/muddying Chorus 2).
 */
export class DoorAudioCoordinator {
  private wasOpen = false
  private prevPhase: DeparturePhase = 'ready'
  private initialized = false
  openEvents = 0
  closeEvents = 0
  closeQuietEvents = 0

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
    if (prevOpen && !doorsOpen) {
      if (prevPhase === 'closing' && phase === 'ready') {
        this.closeEvents++
        return 'close'
      }
      if (phase === 'chorus2' || phase === 'cut') {
        this.closeQuietEvents++
        return 'close-quiet'
      }
      if (phase === 'ready') {
        this.closeEvents++
        return 'close'
      }
    }
    return null
  }
}

function seededNoise(ctx: BaseAudioContext, seconds: number, seedInit = 31) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const out = buf.getChannelData(0)
  let seed = seedInit
  for (let i = 0; i < out.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    out[i] = seed / 2147483648 - 1
  }
  return buf
}

function renderDoorOpen(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.ceil(sr * 1.15)
  const buf = ctx.createBuffer(1, len, sr)
  const d = buf.getChannelData(0)
  const raw = seededNoise(ctx, 1.15, 19).getChannelData(0)

  let bp1 = 0, bp2 = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    // 1. Subtle electric linear-motor unlock click (t = 0..0.05 s)
    const click =
      t < 0.045
        ? Math.exp(-t * 140) * (Math.sin(2 * Math.PI * 1380 * t) * 0.24 + raw[i] * 0.26)
        : 0
    // 2. Smooth bandpass-filtered linear-motor slide swoosh (~0.9 s)
    const slideEnv =
      t >= 0.03 && t <= 0.96
        ? Math.sin(Math.PI * Math.min(1, (t - 0.03) / 0.93)) ** 1.25
        : 0
    const centerHz = 460 + 260 * Math.sin(Math.PI * Math.min(1, Math.max(0, t - 0.03) / 0.93))
    const f = 2 * Math.sin((Math.PI * Math.min(centerHz, sr * 0.25)) / sr)
    bp1 += f * (raw[i] - bp1 - 0.52 * bp2)
    bp2 += f * bp1
    const humHz = 165 + 58 * Math.sin(Math.PI * Math.min(1, Math.max(0, t - 0.03) / 0.93))
    const hum = Math.sin(2 * Math.PI * humHz * t) * 0.055 * slideEnv
    // 3. Gentle mechanical stop thump at end of travel (t ~ 0.90 s)
    const dt = t - 0.89
    const thump =
      dt >= 0 && dt < 0.22
        ? Math.exp(-dt * 28) * (Math.sin(2 * Math.PI * 86 * dt) * 0.34 + raw[i] * 0.09)
        : 0
    d[i] = Math.max(-0.95, Math.min(0.95, click + bp2 * 0.28 * slideEnv + hum + thump))
  }
  return buf
}

function renderDoorClose(ctx: BaseAudioContext, withChime: boolean): AudioBuffer {
  const sr = ctx.sampleRate
  const chimeLen = withChime ? 1.62 : 0.0
  const totalSec = chimeLen + 1.18
  const len = Math.ceil(sr * totalSec)
  const buf = ctx.createBuffer(1, len, sr)
  const d = buf.getChannelData(0)
  const raw = seededNoise(ctx, totalSec, 53).getChannelData(0)

  let bp1 = 0, bp2 = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    let sample = 0

    // 1. Authentic JR East 3-repeat two-tone door chime (ドアチャイム: A5 -> E5 soft bell)
    if (withChime && t < chimeLen) {
      for (let r = 0; r < 3; r++) {
        const start = r * 0.52
        const local = t - start
        if (local < 0 || local > 0.52) continue
        // High note (880 Hz A5) -> Low note (659.25 Hz E5)
        if (local < 0.22) {
          const env = Math.min(1, local * 180) * Math.exp(-local * 11.5)
          sample += env * (0.28 * Math.sin(2 * Math.PI * 880 * local) + 0.06 * Math.sin(2 * Math.PI * 1760 * local))
        } else {
          const lt = local - 0.19
          if (lt >= 0) {
            const env = Math.min(1, lt * 180) * Math.exp(-lt * 10.5)
            sample += env * (0.28 * Math.sin(2 * Math.PI * 659.25 * lt) + 0.05 * Math.sin(2 * Math.PI * 1318.5 * lt))
          }
        }
      }
    }

    // 2. Electric linear-motor closing slide (~0.92 s)
    const st = t - chimeLen
    if (st >= 0 && st <= 0.94) {
      const env = Math.sin(Math.PI * (st / 0.94)) ** 1.3
      const centerHz = 520 + 230 * (1 - st / 0.94)
      const f = 2 * Math.sin((Math.PI * Math.min(centerHz, sr * 0.25)) / sr)
      bp1 += f * (raw[i] - bp1 - 0.55 * bp2)
      bp2 += f * bp1
      const humHz = 215 - 65 * (st / 0.94)
      const scale = withChime ? 1 : 0.65
      sample += (bp2 * 0.26 * env + Math.sin(2 * Math.PI * humHz * st) * 0.052 * env) * scale
    }

    // 3. Soft rubber-seal thud & lock latch click
    const th = st - 0.90
    if (th >= 0 && th < 0.24) {
      const scale = withChime ? 1 : 0.65
      sample +=
        scale *
        (Math.exp(-th * 24) * Math.sin(2 * Math.PI * 74 * th) * 0.36 +
          Math.exp(-th * 95) * (Math.sin(2 * Math.PI * 1120 * th) * 0.14 + raw[i] * 0.16))
    }

    d[i] = Math.max(-0.95, Math.min(0.95, sample))
  }
  return buf
}

export function createDoorAudio(ctx: AudioContext, cabinBus: AudioNode, paBus: AudioNode) {
  const openSynth = renderDoorOpen(ctx)
  const closeSynth = renderDoorClose(ctx, true)
  const closeQuietSynth = renderDoorClose(ctx, false)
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
    src.buffer = kind === 'open' ? openBuf : kind === 'close' ? closeBuf : closeQuietSynth
    const level = ctx.createGain()
    level.gain.value = kind === 'close-quiet' ? 0.52 : 0.78
    src.connect(level)
    level.connect(kind === 'close' ? paBus : cabinBus)
    src.onended = () => level.disconnect()
    src.start(ctx.currentTime)
    return src.buffer.duration
  }

  return {
    overridesLoaded,
    play: playKind,
    open: () => playKind('open'),
    close: () => playKind('close'),
    closeQuiet: () => playKind('close-quiet'),
  }
}
