// Local east/north metres about central Tokyo (WGS84 radii at 35.68°).
export const project = ([lon, lat]) => [(lon - 139.74) * 90525, (lat - 35.68) * 110953]
export const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
export const lerp = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f)
export const round = (n) => Math.round(n * 1000) / 1000
export const wrap = (i, n) => ((i % n) + n) % n

// Index short route segments in every 300 m cell touched by their buffer.
export function corridor(points, radius = 300) {
  const cells = new Map()
  const cell = (v) => Math.floor(v / 300)
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [u, v] = points[i]
    const dx = u - x,
      dy = v - y,
      len2 = dx * dx + dy * dy
    if (!len2) throw Error('Duplicate route point')
    const segment = { x, y, dx, dy, len2, i: i - 1 }
    for (let a = cell(Math.min(x, u) - radius); a <= cell(Math.max(x, u) + radius); a++)
      for (let b = cell(Math.min(y, v) - radius); b <= cell(Math.max(y, v) + radius); b++) {
        const key = a * 10000 + b
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(segment)
      }
  }
  return ([u, v]) => {
    let d2 = Infinity,
      index = -1,
      f = 0
    const candidates = cells.get(cell(u) * 10000 + cell(v))
    if (candidates)
      for (const s of candidates) {
        const x = u - s.x,
          y = v - s.y
        const t = Math.min(1, Math.max(0, (x * s.dx + y * s.dy) / s.len2))
        const d = (x - t * s.dx) ** 2 + (y - t * s.dy) ** 2
        if (d < d2) {
          d2 = d
          index = s.i
          f = t
        }
      }
    return { distance: Math.sqrt(d2), index, f }
  }
}
