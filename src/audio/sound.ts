import motorUrl from './motor.ts?worker&url'
import { effortAt, environment, flange, joints } from './model'
import type { Service } from '../sim/service'

export function gain(to: AudioNode, value: number) {
  const node = to.context.createGain()
  node.gain.value = value
  node.connect(to)
  return node
}

function filter(to: AudioNode, type: BiquadFilterType, hz: number, q = 0.7) {
  const node = to.context.createBiquadFilter()
  node.type = type
  node.frequency.value = hz
  node.Q.value = q
  node.connect(to)
  return node
}

function oscillator(to: AudioNode, hz: number, type: OscillatorType = 'sine') {
  const node = to.context.createOscillator()
  node.frequency.value = hz
  node.type = type
  node.connect(to)
  node.start()
  return node
}

function noise(ctx: BaseAudioContext, seconds: number, decay = 0) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let seed = 13
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = (seed / 2147483648 - 1) * Math.exp(-decay * i / data.length)
  }
  return buffer
}

export function play(to: AudioNode, buffer: AudioBuffer, time = to.context.currentTime, loop = false) {
  const node = to.context.createBufferSource()
  node.buffer = buffer
  node.loop = loop
  node.connect(to)
  node.start(time)
  return node
}

export function playFadable(
  to: AudioNode,
  buffer: AudioBuffer,
  time = to.context.currentTime,
  loop = false,
) {
  const fader = gain(to, 1)
  const source = play(fader, buffer, time, loop)
  source.onended = () => fader.disconnect()
  let stopped = false
  return {
    stop(fadeSeconds = 0.02) {
      if (stopped) return
      stopped = true
      const now = to.context.currentTime
      fader.gain.cancelScheduledValues(now)
      fader.gain.setValueAtTime(fader.gain.value, now)
      fader.gain.linearRampToValueAtTime(0, now + fadeSeconds)
      try {
        source.stop(now + fadeSeconds + 0.005)
      } catch {
        // Source may already have ended.
      }
    },
  }
}

function room(to: AudioNode, seconds: number, delay: number, hz: number) {
  const ctx = to.context
  const level = gain(to, 0)
  const convolver = ctx.createConvolver()
  convolver.buffer = noise(ctx, seconds, 6)
  convolver.connect(filter(level, 'lowpass', hz))
  const predelay = ctx.createDelay()
  predelay.delayTime.value = delay
  predelay.connect(convolver)
  return { input: predelay, level: level.gain }
}

function transient(to: AudioNode, level: number, length: number, at: number, frequency?: number) {
  const bus = gain(to, 0)
  bus.gain.setValueAtTime(0, at)
  bus.gain.linearRampToValueAtTime(level, at + 0.004)
  bus.gain.exponentialRampToValueAtTime(0.0001, at + length)
  if (frequency) {
    const osc = oscillator(bus, frequency)
    osc.stop(at + length)
  }
  return bus
}

export function speakers(master: AudioNode) {
  const echo = room(master, 0.84, 0.025, 4200)
  echo.level.value = 0.28
  const platform = gain(master, 0.7)
  platform.connect(echo.input)
  const cabin = gain(master, 0.86)
  cabin.connect(gain(echo.input, 0.42))
  return {
    platform,
    cabin: filter(filter(cabin, 'highpass', 320), 'lowpass', 3600),
    pa: filter(filter(platform, 'highpass', 420), 'lowpass', 4200),
  }
}

export async function sound(ctx: AudioContext, master: AudioNode) {
  const track = gain(master, 0.85)
  const rooms = {
    viaduct: room(master, 0.32, 0.036, 2700),
    wall: room(master, 0.57, 0.012, 3800),
    bridge: room(master, 0.91, 0.021, 6200),
    tunnel: room(master, 1.92, 0.048, 3000),
  }
  const names = Object.keys(rooms) as (keyof typeof rooms)[]
  for (const name of names) track.connect(rooms[name].input)
  const white = noise(ctx, 2)
  const knock = noise(ctx, 0.09, 6)
  const air = noise(ctx, 0.63, 5)
  const rolling = gain(track, 0)
  play(filter(rolling, 'lowpass', 410), white, 0, true)
  const squeal = gain(track, 0)
  const wheel = oscillator(squeal, 1560)
  const vibrato = ctx.createGain()
  vibrato.gain.value = 18
  vibrato.connect(wheel.frequency)
  oscillator(vibrato, 7)
  play(filter(squeal, 'bandpass', 3200, 5), white, 0, true)
  const soft = gain(track, 0)
  const whistle = gain(track, 0)
  oscillator(soft, 440, 'triangle')
  oscillator(soft, 554.37, 'triangle')
  oscillator(soft, 659.25)
  const brass = filter(whistle, 'lowpass', 2400)
  oscillator(brass, 416, 'sawtooth')
  oscillator(brass, 518, 'sawtooth')
  oscillator(brass, 622, 'sawtooth')
  play(filter(whistle, 'bandpass', 1700), white, 0, true)
  const hiss = filter(track, 'highpass', 1800)
  const strikeBus = filter(track, 'lowpass', 2900)
  let last = 0, notch = 0, chimes = 0, pressure = 0, releasing = false
  let speed = 0
  function strike(fraction: number, rear: boolean) {
    const at = ctx.currentTime + fraction * 0.032
    const level = (rear ? 0.19 : 0.34) * Math.min(1, speed / 8 + 0.18)
    play(gain(strikeBus, level), knock, at)
    transient(track, level * 0.55, 0.19, at, rear ? 154 : 186)
  }

  // Worklets require a secure context. Keep an audible harmonic fallback on LAN HTTP.
  let motor: AudioWorkletNode | undefined
  if (ctx.audioWorklet) {
    await ctx.audioWorklet.addModule(motorUrl)
    motor = new AudioWorkletNode(ctx, 'sic-vvvf', { numberOfInputs: 0, outputChannelCount: [1] })
    motor.connect(filter(track, 'lowpass', 3400))
  }
  const backup = gain(track, 0)
  const harmonic = motor ? undefined : oscillator(backup, 60, 'triangle')
  return {
    motor,
    horn(air: boolean, pressed: boolean) {
      const bus = air ? whistle : soft
      bus.gain.setTargetAtTime(pressed ? (air ? 0.15 : 0.075) : 0, ctx.currentTime, pressed ? 0.028 : 0.065)
    },
    update(service: Service, handle: number, tags: Record<string, string> | undefined, rain: number) {
      const { s, v, motor: power, cylinder } = service.train
      const now = ctx.currentTime
      speed = v
      const load = effortAt(v, power, cylinder)
      if (motor) {
        motor.parameters.get('speed')!.value = v
        motor.parameters.get('load')!.value = load
      } else if (harmonic) {
        harmonic.frequency.setTargetAtTime(30 + v * 31, now, 0.05)
        backup.gain.setTargetAtTime(Math.abs(load) * 0.08, now, 0.05)
      }
      const curve = service.profile.curvature
      const k = Math.floor(service.position * curve.length / service.route.lengthM)
      squeal.gain.setTargetAtTime(0.044 * flange(v, curve[k]), now, 0.09)
      rolling.gain.setTargetAtTime(0.49 * v / 25, now, 0.08)
      const zone = environment(tags)
      for (const name of names) {
        const amount = name === 'viaduct' ? 0.09 : name === 'tunnel' ? 0.58 : 0.34
        rooms[name].level.setTargetAtTime(zone === name ? amount * (1 + rain * 0.35) : 0, now, 0.13)
      }
      joints(Math.max(s - 6, last), s, strike)
      if (notch !== handle) {
        play(gain(master, 0.12), knock)
        transient(master, 0.08, 0.06, now, 620)
      }
      if (service.atc.chimes > chimes) {
        transient(master, 0.072, 0.5, now, 1046.5)
        transient(master, 0.04, 0.35, now + 0.055, 1568)
      }
      if (pressure > 0.09 && pressure > cylinder + 0.002 && !releasing) {
        play(gain(hiss, 0.14), air)
        releasing = true
      } else if (pressure <= cylinder || cylinder < 0.01) releasing = false
      pressure = cylinder
      chimes = service.atc.chimes
      notch = handle
      last = s
    },
  }
}
