import { rotate } from '../sim/slice'
import { timetable } from '../sim/service'
import type { Stop } from '../world/route'
import './launcher.css'

function map(stops: Stop[], select: HTMLSelectElement) {
  const svg = document.querySelector('svg')!
  const x = stops.map((s) => s.ll[0] * 0.816)
  const y = stops.map((s) => -s.ll[1])
  const scale = 330 / (Math.max(...y) - Math.min(...y))
  const mid = (Math.max(...x) + Math.min(...x)) / 2
  const points = stops.map((_, i) => [200 + (x[i] - mid) * scale, 28 + (y[i] - Math.min(...y)) * scale])
  function shape(tag: string, attrs: Record<string, number | string>) {
    const node = document.createElementNS(svg.namespaceURI, tag)
    for (const key in attrs) node.setAttribute(key, String(attrs[key]))
    svg.append(node)
    return node
  }
  shape('polygon', {
    points: points.join(' '),
    fill: 'none',
    stroke: '#99d43c',
    'stroke-width': 6,
    'stroke-linejoin': 'round',
  })
  shape('text', { x: 200, y: 191, 'text-anchor': 'middle', class: 'turn' }).textContent = '↻'
  shape('text', { x: 200, y: 215, 'text-anchor': 'middle' }).textContent = 'TOKYO'
  const major = ['JY24', 'JY20', 'JY17', 'JY13', 'JY09', 'JY05', 'JY01', 'JY25']
  const dots = stops.map((s, i) => {
    const [cx, cy] = points[i]
    if (major.includes(s.code)) {
      const left = cx < 200 && s.code !== 'JY25'
      shape('text', {
        x: cx + (left ? -13 : 13),
        y: cy + 4,
        'text-anchor': left ? 'end' : 'start',
      }).textContent = s.code === 'JY24' ? 'Ōsaki' : s.nameEn
    }
    const dot = shape('circle', { cx, cy, r: 5 })
    const title = document.createElementNS(svg.namespaceURI, 'title')
    title.textContent = s.code + ' ' + s.nameEn
    dot.append(title)
    dot.addEventListener('click', () => {
      select.value = s.code
      select.dispatchEvent(new Event('change'))
    })
    return dot
  })
  return () => dots.forEach((dot, i) => dot.classList.toggle('active', i === select.selectedIndex))
}

export async function launcher() {
  const panel = document.getElementById('launcher')!
  document.body.classList.add('planning')
  panel.hidden = false
  const form = document.querySelector('form')!
  const select = document.querySelector<HTMLSelectElement>('#start')!
  const time = document.querySelector<HTMLInputElement>('#departure')!
  const speed = form.querySelector<HTMLInputElement>('[name=cycle]')!
  const response = await fetch('/route/stations.json')
  if (!response.ok) throw Error('Missing station timetable')
  const { stations, lengthM }: { stations: Stop[]; lengthM: number } = await response.json()
  for (const s of stations) {
    select.add(new Option(s.code + '   ' + s.name + '   ' + (s.code === 'JY24' ? 'Ōsaki' : s.nameEn), s.code))
  }
  const highlight = map(stations, select)
  function update() {
    const start = stations[select.selectedIndex].s
    const stops = timetable(rotate({ stations, lengthM }, start))
    highlight()
    document.getElementById('preview')!.textContent = 'Next · ' + stops[0].nameEn + '   /   View timetable'
    const list = document.getElementById('schedule')!
    list.replaceChildren()
    for (const stop of stops) {
      const row = document.createElement('li')
      const stamp = document.createElement('span')
      stamp.textContent =
        '+' + Math.floor(stop.arrival / 60) + ':' + String(stop.arrival % 60).padStart(2, '0')
      row.append(stop.code + '   ' + stop.nameEn, stamp)
      list.append(row)
    }
  }
  select.onchange = update
  speed.oninput = () => {
    document.getElementById('multiplier')!.textContent = speed.value + '×'
  }
  form.onsubmit = () => {
    form.querySelector<HTMLInputElement>('[name=hour]')!.value = String(time.valueAsNumber / 3600000)
  }
  update()
}
