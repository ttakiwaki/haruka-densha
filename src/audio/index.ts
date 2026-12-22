import type { drive } from '../ui/drive'
import type { Stream } from '../world/stream'
import { chunkAt, wrap } from '../world/route'
import { Cues, type Cue } from './cues'
import { melodyFor } from './melodies'
import { gain, play, sound, speakers } from './sound'

function renderScores() {
  const scores = new Map<string, AudioBuffer>()
  const worker = new Worker(new URL('./scores.worker.ts', import.meta.url), {type:'module'})
  return new Promise<Map<string,AudioBuffer>>((resolve, reject) => {
    worker.onerror = reject
    worker.onmessage = ({data}) => {
      if (!data) {
        worker.terminate()
        resolve(scores)
        return
      }
      const buffer = new AudioBuffer({ length: data.samples.length, sampleRate: 24000 })
      buffer.copyToChannel(data.samples, 0)
      scores.set(data.name, buffer)
    }
  })
}

export function announcements(ctx: AudioContext, master: AudioNode) {
  const buses = speakers(master)
  const arrangements = renderScores()
  const overrides = fetch('/audio/overrides/index.json').then(r => r.json() as Promise<string[]>)
  let active: AudioBufferSourceNode | undefined
  let sequence = 0
  async function decode(path: string) {
    const response = await fetch(path)
    if (!response.ok) throw Error(path)
    return ctx.decodeAudioData(await response.arrayBuffer())
  }
  async function trigger(code: string, kind: Cue) {
    const id = ++sequence
    let buffer: AudioBuffer
    if (kind === 'melody') {
      const name = melodyFor(code)
      if ((await overrides).includes(code)) {
        buffer = await decode('/audio/overrides/' + code + '.ogg')
      } else {
        buffer = (await arrangements).get(name)!
      }
    } else {
      buffer = await decode('/audio/voices/' + code + '-' + kind + '.opus')
    }
    if (id !== sequence) return
    active?.stop()
    const bus = kind === 'melody' ? buses.platform :
      kind === 'platform' || kind === 'inner' ? buses.pa : buses.cabin
    active = play(bus, buffer)
    return buffer.duration
  }
  return trigger
}

export function installAudio(ride: Awaited<ReturnType<typeof drive>>, world: Stream, clock: {rain: number}) {
  const audio = new AudioContext()
  void audio.suspend()
  let engine: Awaited<ReturnType<typeof sound>> | undefined
  let muted = false, soft = false, air = false, started = false

  function unlock() {
    if (!started || audio.state === 'suspended') void audio.resume()
    started = true
  }

  const limiter = audio.createDynamicsCompressor()
  limiter.threshold.value = -9
  limiter.ratio.value = 12
  limiter.connect(audio.destination)
  const master = gain(limiter, 0.72)
  const trigger = announcements(audio, master)
  const cues = new Cues(ride.dir < 0, (code, kind) => {
    void trigger(code, kind).catch(console.error)
  })
  void sound(audio, master).then(result => {
    engine = result
    engine.horn(false, soft)
    engine.horn(true, air)
    if (import.meta.env.DEV) Object.assign(window, { audio, engine, trigger, master })
    setInterval(() => {
      if (!started || audio.state !== 'running') return
      const s = wrap(ride.start + ride.dir * ride.service.train.s)
      const spans = world.mounted.get(chunkAt(s))?.chunk.structures
      let tags
      if (spans) for (const span of spans) {
        if (s >= span.start && s < span.end) {
          tags = span.tags
          break
        }
      }
      result.update(ride.service, ride.input.notch, tags, clock.rain)
      cues.update(ride.service, audio.currentTime)
    }, 32)
  })
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    unlock()
    if (event.code === 'KeyH') {
      soft = true
      engine?.horn(false, true)
    }
    if (event.code === 'KeyJ') {
      air = true
      engine?.horn(true, true)
    }
    if (event.code === 'KeyM') {
      muted = !muted
      master.gain.setTargetAtTime(muted ? 0 : 0.72, audio.currentTime, 0.02)
      document.getElementById('mute')!.textContent = muted ? 'M Unmute' : 'M Mute'
    }
  })
  function release(code?: string) {
    if (!code || code === 'KeyH') {
      soft = false
      engine?.horn(false, false)
    }
    if (!code || code === 'KeyJ') {
      air = false
      engine?.horn(true, false)
    }
  }
  window.addEventListener('keyup', event => release(event.code))
  window.addEventListener('blur', () => release())
}
