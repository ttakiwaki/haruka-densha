import type { drive } from '../ui/drive'
import type { Stream } from '../world/stream'
import type { RouteDirection } from '../sim/service'
import { uchimawariCwAt } from '../route/uchimawari'
import { chunkAt, wrap } from '../world/route'
import { Cues, type Cue } from './cues'
import { createDoorAudio, DoorAudioCoordinator } from './doors'
import { fallbackScoreFor, melodyUrl } from './melodies'
import { gain, play, playFadable, sound, speakers } from './sound'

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

export function announcements(ctx: AudioContext, master: AudioNode, direction: RouteDirection = 'sotomawari') {
  const buses = speakers(master)
  const arrangements = renderScores()
  const overrides = fetch('/audio/overrides/index.json').then(r => r.json() as Promise<string[]>)
  const wavCache = new Map<string, Promise<AudioBuffer>>()
  let activeVoice: AudioBufferSourceNode | undefined
  let activeMelody: ReturnType<typeof playFadable> | undefined
  let voiceSequence = 0
  let melodySequence = 0
  async function decode(path: string) {
    const response = await fetch(path)
    if (!response.ok) throw Error(path)
    return ctx.decodeAudioData(await response.arrayBuffer())
  }
  function loadCached(path: string) {
    let pending = wavCache.get(path)
    if (!pending) {
      pending = decode(path)
      wavCache.set(path, pending)
    }
    return pending
  }
  function stopMelody(fadeSeconds = 0.02) {
    melodySequence++
    activeMelody?.stop(fadeSeconds)
    activeMelody = undefined
  }
  async function trigger(code: string, kind: Cue, loop = false) {
    if (kind === 'melody') {
      const id = ++melodySequence
      let buffer: AudioBuffer
      try {
        if ((await overrides).includes(code)) {
          buffer = await loadCached('/audio/overrides/' + code + '.ogg')
        } else {
          buffer = await loadCached(melodyUrl(code, direction))
        }
      } catch (error) {
        console.warn('Melody decode failed, falling back to synth score:', code, error)
        buffer = (await arrangements).get(fallbackScoreFor(code))!
      }
      if (id !== melodySequence) return
      activeMelody?.stop(0.02)
      // Route melodies through the platform-speaker EQ + reverb bus.
      activeMelody = playFadable(buses.pa, buffer, ctx.currentTime, loop)
      return buffer.duration
    }
    const id = ++voiceSequence
    const buffer = await decode('/audio/voices/' + code + '-' + kind + '.opus')
    if (id !== voiceSequence) return
    activeVoice?.stop()
    const bus =
      kind === 'platform' || kind === 'inner' || kind === 'uchimawari-platform'
        ? buses.pa
        : buses.cabin
    activeVoice = play(bus, buffer)
    return buffer.duration
  }
  return Object.assign(trigger, { stopMelody, buses })
}

export function installAudio(ride: Awaited<ReturnType<typeof drive>>, world: Stream, clock: {rain: number}) {
  const audio = new AudioContext()
  void audio.suspend()
  let engine: Awaited<ReturnType<typeof sound>> | undefined
  let muted = false, soft = false, air = false, started = false, paused = false

  function unlock() {
    if (paused) return
    if (!started || audio.state === 'suspended') void audio.resume()
    started = true
  }

  function setPaused(next: boolean) {
    paused = next
    if (paused) {
      if (audio.state === 'running') void audio.suspend()
    } else if (started && audio.state === 'suspended') {
      void audio.resume()
    }
  }

  const limiter = audio.createDynamicsCompressor()
  limiter.threshold.value = -9
  limiter.ratio.value = 12
  limiter.connect(audio.destination)
  const master = gain(limiter, 0.72)
  const melodyDirection: RouteDirection =
    ride.dir < 0 || ride.service.direction === 'uchimawari' ? 'uchimawari' : 'sotomawari'
  const trigger = announcements(audio, master, melodyDirection)
  const doorAudio = createDoorAudio(audio, trigger.buses.cabin, trigger.buses.pa)
  const doorCoord = new DoorAudioCoordinator()
  doorCoord.reset(ride.service.doorsOpen, ride.service.departure.phase)
  let lastOverrunTeleports = ride.service.overrunTeleports
  let lastChorusEvent = ride.service.departure.chorusEvents
  let lastCutEvent = ride.service.departure.cutEvents
  function syncDeparture() {
    if (paused || !started || audio.state !== 'running') return
    const { departure } = ride.service
    const teleported = ride.service.overrunTeleports !== lastOverrunTeleports
    if (teleported) lastOverrunTeleports = ride.service.overrunTeleports
    if (departure.cutEvents !== lastCutEvent) {
      lastCutEvent = departure.cutEvents
      trigger.stopMelody(0.02)
    }
    if (departure.chorusEvents !== lastChorusEvent) {
      lastChorusEvent = departure.chorusEvents
      if (departure.phase === 'chorus2' && departure.stopCode) {
        void trigger(departure.stopCode, 'melody', false).catch(console.error)
      }
    }
    const doorKind = doorCoord.update(ride.service.doorsOpen, departure.phase, teleported)
    if (doorKind) doorAudio.play(doorKind)
  }
  ride.onAudioSync = syncDeparture
  const cues = new Cues(
    ride.dir < 0,
    (code, kind) => {
      const loopMelody =
        kind === 'melody' &&
        ride.service.waiting &&
        ride.service.operationMode === 'oneman'
      void trigger(code, kind, loopMelody).catch(console.error)
    },
    ride.mode === 'uchimawari',
  )
  let originCut = false
  void sound(audio, master).then(result => {
    engine = result
    engine.horn(false, soft)
    engine.horn(true, air)
    if (import.meta.env.DEV) Object.assign(window, { audio, engine, trigger, master, doorAudio, doorCoord })
    setInterval(() => {
      if (paused || !started || audio.state !== 'running') return
      const s = ride.inner
        ? uchimawariCwAt(ride.inner, ride.service.position)
        : wrap(ride.start + ride.dir * ride.service.train.s)
      const spans = world.mounted.get(chunkAt(s))?.chunk.structures
      let tags
      if (spans) for (const span of spans) {
        if (s >= span.start && s < span.end) {
          tags = span.tags
          break
        }
      }
      if (!originCut && ride.service.index === 0 && ride.service.train.s < 1 && ride.input.notch > 0) {
        originCut = true
        trigger.stopMelody(0.02)
      }
      result.update(ride.service, ride.input.notch, tags, clock.rain)
      cues.update(ride.service, audio.currentTime)
      syncDeparture()
    }, 32)
  })
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.code === 'Escape') return
    unlock()
    if (paused) return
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
      const muteEl = document.getElementById('mute')
      if (muteEl) muteEl.textContent = muted ? 'M Unmute' : 'M Mute'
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
  return { setPaused, audio }
}
