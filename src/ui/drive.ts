import type { Site } from '../world/landmarks'
import type { Platforms, Stop } from '../world/route'
import { clockwise, tokyoSlice } from '../sim/slice'
import { Mascon } from '../input/mascon'
import { type Profile, type Route } from '../sim/service'
import { DT, labels } from '../sim/train'

async function load<T>(name: string): Promise<T> {
  const response = await fetch('/route/' + name + '.json')
  if (!response.ok) throw Error('Failed to load ' + name)
  return response.json()
}

export async function drive() {
  const [route, profile, platforms] = await Promise.all([
    load<Route & { roofLimits: Record<string, number>; landmarks: Site[]; stations: Stop[]; spanningBuildings: string[] }>('stations'),
    load<Profile>('profile'),
    load<Platforms>('platforms'),
  ])
  const params = new URLSearchParams(location.search)
  const slice = params.get('slice') === 'tokyo'
  const { service, start } = slice
    ? tokyoSlice(route, profile)
    : clockwise(route, profile, params.get('start'))
  const link = document.querySelector<HTMLAnchorElement>('#route')!
  if (!slice && start) document.querySelector('header small')!.textContent =
    service.route.stations[0].nameEn + ' loop'
  if (slice) {
    link.href = '/'
    link.textContent = 'Ōsaki loop ↗'
    document.querySelector('header small')!.textContent = 'Tokyo → Akihabara'
  }
  const input = new Mascon()
  const slider = document.querySelector<HTMLInputElement>('#mascon')!
  input.bind(slider)
  const display = document.getElementById('drive')!
  const handle = document.getElementById('handle')!
  const clock = document.getElementById('clock')!
  const status = document.getElementById('status')!
  let last = performance.now()
  let remainder = 0
  let started = false

  const ride = {
    roofLimits: route.roofLimits,
    landmarks: route.landmarks,
    excluded: new Set(route.spanningBuildings),
    service,
    start,
    dir: slice ? -1 : 1,
    stops: route.stations,
    platforms,
    input,
    advance,
    onDisplay: (_notch: number) => {},
    rate: 1,
  }
  window.addEventListener('keydown', event => {
    if (event.code === 'KeyR' && service.skipOverrun()) input.set(0)
  })
  function advance(now: number) {
    if (input.notch > 0) started = true
    if (started) remainder += Math.max(0, Math.min(0.25, (now - last) / 1000)) * ride.rate
    last = now
    while (remainder >= DT) {
      service.step(input.notch)
      remainder -= DT
    }
  }
  setInterval(() => {
    const pads = navigator.getGamepads?.()
    if (pads) input.poll(pads.find((pad) => pad !== null))
    slider.valueAsNumber = input.notch
    handle.textContent = labels[input.notch + 8]
    ride.onDisplay(input.notch)
    display.textContent = (service.train.v * 3.6).toFixed(1) + ' km/h  ·  ATC ' + service.atc.stepKmh
    const score = service.scores[service.index]
    const remaining = service.next.arrival - service.time
    clock.textContent = service.overrun
      ? service.train.v === 0 ? 'OVERRUN · R Skip station (penalty)' : 'OVERRUN · Brake to stop'
      : service.complete ? 'Service ended · missed final stop'
      : service.atc.emergency ? 'ATC EB · Stop, select EB once clear'
      : service.waiting
      ? service.index === service.stops.length - 1
        ? slice
          ? 'Arrived'
          : 'Loop complete'
        : 'Depart in ' + Math.ceil(service.departureIn) + ' s'
      : (remaining >= 0 ? 'Due in ' : 'Overdue by ') +
        Math.ceil(Math.abs(remaining)) +
        ' s' +
        (service.atc.brake > 0 ? ' · ATC B7' : service.atc.warning ? ' · ATC warning' : '') + ' · ATC events ' + service.atcInterventions
    status.textContent =
      service.next.nameEn +
      '  ·  ' +
      (service.waiting
        ? score.cm + ' cm  ·  ' + score.seconds.toFixed(1) + ' s  ·  Comfort ' + Math.round(score.comfort)
        : Math.round(service.next.s - service.train.s) + ' m')
  }, 50)
  return ride
}
