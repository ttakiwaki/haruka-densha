import type { Station } from '../sim/service'
import { length, wrap } from '../world/route'
import { bullet, keihin, opposing, outer } from '../world/lanes'

// A periodic position function avoids integrating invisible trains or resetting
// a train as its chunk streams in. Locals have a 24 s dwell and linear speed ramps.
export function schedule(stops: Station[], lane: number) {
  const yamanote = lane === outer || lane === opposing
  const dir = lane === outer || lane === keihin ? 1 : -1
  const cars = yamanote ? 11 : lane === bullet ? 16 : 10
  const size = lane === bullet ? 25 : 20
  const fleet = yamanote ? 19 : lane === bullet ? 8 : 16
  const speed = yamanote ? 19 : 21
  const ramp = 24
  const dwell = 24
  let cycle = 0
  const legs = stops.map((_, i) => {
    const a = stops[(stops.length + dir * i) % stops.length]
    const b = stops[(stops.length + dir * (i + 1)) % stops.length]
    const distance = wrap(dir * (b.s - a.s))
    const start = cycle
    const duration = distance / speed + ramp
    cycle += duration + dwell
    return { s: a.s + (dir < 0 ? -215 : 0), distance, start, duration }
  })
  if (lane === bullet) cycle = length / 30
  function head(index: number, seconds: number) {
    const time = (seconds + (index * cycle) / fleet) % cycle
    if (lane === bullet) return wrap(-time * 30)
    let i = 0
    while (i + 1 < legs.length && legs[i + 1].start <= time) i++
    const leg = legs[i]
    const t = time - leg.start
    const remaining = Math.max(0, leg.duration - t)
    const d =
      t < ramp
        ? (speed * t * t) / (2 * ramp)
        : remaining < ramp
          ? leg.distance - (speed * remaining * remaining) / (2 * ramp)
          : speed * (t - ramp / 2)
    return wrap(leg.s + dir * d)
  }
  return { lane, dir, size, cars, fleet, cycle, head }
}
