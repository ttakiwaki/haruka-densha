import { Builder } from './batch'
import { city } from './city'
import { buildEnvironment } from './environment'
import { Lanes } from './lanes'
import type { Chunk, Platforms, Stop } from './route'
import { stations } from './stations'
import { track } from './track'

interface Config {
  dir: number
  stops: Stop[]
  platforms: Platforms
  excluded: Set<string>
  roofLimits: Record<string,number>
}

// Generate static instance buffers off the render thread. Only the spline,
// acoustic spans, lane tags and transfer-owned arrays survive construction.
function prepare(chunk: Chunk, config: Config, buffers: Transferable[]) {
  const { dir, stops, platforms, excluded } = config
  const b = new Builder(chunk, dir)
  const lanes = new Lanes(chunk, stops, platforms, dir)
  const { ties, plates } = track(b, stops, lanes, platforms)
  const signs = city(b, excluded, config.roofLimits)
  stations(b, stops, platforms)
  const env = buildEnvironment(b, lanes, stops, platforms, buffers)
  chunk.buildings = []
  chunk.env = undefined
  chunk.rails = chunk.rails.filter((r) => r.tags.name).map((r) => ({ tags: { name: r.tags.name } }))
  return {
    id: chunk.id,
    chunk,
    boxes: {
      brick: b.brick.pack(buffers),
      structure: b.structure.pack(buffers),
      facade: b.facade.pack(buffers),
      metal: b.metal.pack(buffers),
      platform: b.platform.pack(buffers),
      road: b.road.pack(buffers),
      roof: b.roof.pack(buffers),
      lamps: b.lamps.pack(buffers),
      gravel: b.gravel.pack(buffers),
    },
    domes: b.domes.pack(buffers),
    membrane: b.membrane.pack(buffers),
    neon: b.neon.pack(buffers),
    walls: b.walls.pack(buffers),
    caps: b.caps.pack(buffers),
    ties: ties.pack(buffers),
    plates: plates.pack(buffers),
    env,
    city: signs?.pack(buffers),
    signs: b.signs.map(({ batch, station, inner }) => ({ batch: batch.pack(buffers), station, inner })),
  }
}

export type Prepared = ReturnType<typeof prepare>
let config: Config
self.onmessage = async ({ data }: MessageEvent<number | Config>) => {
  if (typeof data !== 'number') {
    config = data
    return
  }
  try {
    const response = await fetch('/route/chunks/chunk_' + String(data).padStart(2, '0') + '.json')
    if (!response.ok) throw Error('Missing chunk ' + data)
    const buffers: Transferable[] = []
    const result = prepare(await response.json(), config, buffers)
    self.postMessage(result, { transfer: buffers })
  } catch (error) {
    self.postMessage({ id: data, error: String(error) })
  }
}
