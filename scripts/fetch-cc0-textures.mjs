// Poly Haven's compressed 1K bundles. ARM packs occlusion, roughness and
// metalness into RGB. Keep diffuse filenames compatible with the Phase 3 cache.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../public/textures/', import.meta.url))
const names = [
  'dirty_concrete',
  'gravel_floor_02',
  'rusty_metal_sheet',
  'corrugated_iron_02',
  'aerial_asphalt_01',
]
await mkdir(root, { recursive: true })
const valid = (bytes) =>
  bytes?.length > 1000 && bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9

async function download(name, map) {
  const file = join(root, name + (map === 'diff' ? '' : '_' + map) + '.jpg')
  const cached = await readFile(file).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (valid(cached)) return
  if (process.argv.includes('--offline')) throw Error('Missing or damaged map ' + file)
  const url =
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/' + name + '/' + name + '_' + map + '_1k.jpg'
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) })
  if (!response.ok) throw Error(response.status + ' ' + url)
  const data = Buffer.from(await response.arrayBuffer())
  if (!valid(data)) throw Error('Invalid JPEG from ' + url)
  await writeFile(file + '.part', data)
  await rename(file + '.part', file)
  console.log(name, map, data.length)
}

for (const name of names) await Promise.all(['diff', 'arm', 'nor_gl'].map((map) => download(name, map)))
console.log('Verified ' + names.length + ' CC0 material sets.')
