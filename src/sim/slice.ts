import { Service, type Profile, type Route } from './service'

// Rotate station distances into service coordinates. Keep the original profile
// knots for clockwise starts so curve lookahead is identical at every origin.
export function rotate(route: Route, start: number) {
  const { lengthM } = route
  const stations = route.stations
    .map((stop) => ({
      ...stop,
      s: stop.s - start + (stop.s < start ? lengthM : 0),
    }))
    .sort((a, b) => a.s - b.s)
  return { lengthM, stations }
}

export function clockwise(route: Route, profile: Profile, code: string | null) {
  const start = route.stations.find((s) => s.code === code)?.s ?? 0
  return { service: new Service(rotate(route, start), profile, route.stations.length, start), start }
}

// The preview keeps the full circumference for lookahead and schedule weighting.
export function tokyoSlice(route: Route, profile: Profile) {
  const length = route.lengthM
  const start = route.stations.find((s) => s.code === 'JY01')!.s
  const stations = route.stations
    .map((stop) => ({
      ...stop,
      s: (start - stop.s + length) % length,
    }))
    .sort((a, b) => a.s - b.s)
  function reverse(values: number[], sign: number) {
    const n = values.length
    const zero = (start / length) * n
    return values.map((_, i) => {
      const k = (zero - i + n) % n
      const j = Math.floor(k)
      return sign * (values[j] + (k - j) * (values[(j + 1) % n] - values[j]))
    })
  }
  const service = new Service(
    { lengthM: length, stations },
    {
      grade: reverse(profile.grade, -1),
      curvature: reverse(profile.curvature, 1),
    },
    2,
  )
  return { service, start }
}
