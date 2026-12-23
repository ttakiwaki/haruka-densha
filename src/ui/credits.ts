// Shared OpenStreetMap ODbL attribution and project credits panel.
// Rendered inside the title-screen CREDITS drawer (and reachable from SETTINGS / footer),
// keeping both the 3/4 train hero and the in-cab driving screen watermark-free.

export function renderCredits(container: HTMLElement) {
  container.replaceChildren()

  const section = document.createElement('div')
  section.className = 'rail-credits'

  const osmBlock = document.createElement('div')
  osmBlock.className = 'credit-card'
  const osmTitle = document.createElement('div')
  osmTitle.className = 'credit-label'
  osmTitle.textContent = 'MAP & GEOMETRY DATA'
  const osmBody = document.createElement('p')
  osmBody.append('Track & building data © OpenStreetMap contributors (ODbL). ')
  const osmLink = document.createElement('a')
  osmLink.href = 'https://www.openstreetmap.org/copyright'
  osmLink.target = '_blank'
  osmLink.rel = 'noopener noreferrer'
  osmLink.textContent = 'openstreetmap.org/copyright'
  osmBody.append(osmLink)
  const gsiBody = document.createElement('p')
  gsiBody.className = 'credit-muted'
  gsiBody.append('Elevation gradients processed from ')
  const gsiLink = document.createElement('a')
  gsiLink.href = 'https://maps.gsi.go.jp/development/ichiran.html'
  gsiLink.target = '_blank'
  gsiLink.rel = 'noopener noreferrer'
  gsiLink.textContent = 'GSI Japan DEM'
  gsiBody.append(gsiLink, '.')
  osmBlock.append(osmTitle, osmBody, gsiBody)

  const techItems: [string, string][] = [
    ['RENDERING ENGINE', 'Three.js WebGPU (RenderPipeline + TSL) with automatic WebGL2 fallback.'],
    ['SURFACE MATERIALS', 'CC0 PBR textures via Poly Haven (ballast, concrete, steel, asphalt).'],
    ['AUDIO SYNTHESIS', 'Web Audio API SiC-VVVF PWM worklet, rail joints, flange squeal, and acoustic reverb.'],
    ['VOICE & ROUTE TOOLING', 'Batch Japanese PA clips via edge-tts + ffmpeg; offline OSM corridor compiler in Node.js.'],
  ]

  section.append(osmBlock)
  for (const [label, body] of techItems) {
    const card = document.createElement('div')
    card.className = 'credit-card'
    const l = document.createElement('div')
    l.className = 'credit-label'
    l.textContent = label
    const p = document.createElement('p')
    p.textContent = body
    card.append(l, p)
    section.append(card)
  }

  const note = document.createElement('p')
  note.className = 'credit-footnote'
  note.textContent = 'Haruka is an independent fan simulation. Not affiliated with JR East.'
  section.append(note)

  container.append(section)
}
