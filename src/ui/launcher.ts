import { rotate, type RouteDirection } from '../sim/slice'
import { timetable } from '../sim/service'
import { parseUchimawariRoute, type UchimawariRouteData } from '../route/uchimawari'
import type { Stop } from '../world/route'
import { createUiSfx } from '../audio/uiSfx'
import { renderCredits } from './credits'
import { loadPrefs, savePrefs } from './prefs'
import {
  ACTIVE_THEME,
  AVAILABLE_ROUTES,
  applyThemeCssVars,
  formatRouteSummary,
} from './theme'
import './launcher.css'

type OptionStation = { code: string; name: string; nameEn: string; s: number }
type RailView = 'main' | 'drive' | 'routes' | 'settings' | 'controls' | 'credits'
type WeatherPreset = 'golden' | 'rainy-night' | 'dynamic'

const WEATHER_PRESETS: Record<WeatherPreset, { time: string; weather: 'clear' | 'rain' | 'dynamic'; cycle: number }> = {
  golden: { time: '17:20', weather: 'clear', cycle: 1 },
  'rainy-night': { time: '21:15', weather: 'rain', cycle: 1 },
  dynamic: { time: '10:00', weather: 'dynamic', cycle: 20 },
}

const displayName = (code: string, nameEn: string) => (code === 'JY24' ? 'Ōsaki' : nameEn)

export async function launcher() {
  const theme = ACTIVE_THEME
  applyThemeCssVars(theme)
  document.documentElement.style.setProperty('--hero-object-position', theme.heroObjectPosition)
  document.title = 'Haruka — Tokyo Rail Simulator'

  const panel = document.getElementById('launcher')!
  document.body.classList.add('planning')
  panel.hidden = false

  // Hydrate hero showcase exclusively from theme config
  const heroImg = panel.querySelector<HTMLImageElement>('.hero-img')!
  heroImg.src = theme.heroImage
  heroImg.alt = theme.heroAlt
  panel.querySelector('.hero-badge')!.textContent = theme.code
  panel.querySelector('.hero-title-ja')!.textContent = theme.nameJa
  panel.querySelector('.hero-title-en')!.textContent = theme.nameEn
  panel.querySelector('.hero-stock')!.textContent = theme.rollingStock
  panel.querySelector('.hero-summary')!.textContent = formatRouteSummary(theme)
  panel.querySelectorAll('.theme-code').forEach((el) => {
    el.textContent = theme.code
  })

  // Render compliant OSM credits inside CREDITS drawer
  renderCredits(document.getElementById('credits-content')!)

  // Populate ROUTES cards from config
  const routesList = document.getElementById('routes-list')!
  routesList.replaceChildren()
  for (const r of AVAILABLE_ROUTES) {
    const card = document.createElement('div')
    card.className = 'route-card' + (r.available ? ' is-active' : ' is-disabled')
    const top = document.createElement('div')
    top.className = 'route-card-top'
    const nameWrap = document.createElement('div')
    nameWrap.className = 'route-card-name'
    const badge = document.createElement('span')
    badge.className = 'line-badge-sm'
    badge.style.borderColor = r.color
    badge.textContent = r.code
    nameWrap.append(badge, document.createTextNode(`${r.nameJa} / ${r.nameEn}`))
    const pill = document.createElement('span')
    pill.className = 'route-pill'
    pill.textContent = r.available ? 'Active' : 'Soon'
    top.append(nameWrap, pill)
    const meta = document.createElement('div')
    meta.className = 'route-card-meta'
    meta.textContent = `${r.rollingStock} · ${formatRouteSummary(r)}`
    card.append(top, meta)
    routesList.append(card)
  }

  // Two-level view switching + keyboard navigation
  const views = new Map<RailView, HTMLElement>()
  for (const name of ['main', 'drive', 'routes', 'settings', 'controls', 'credits'] as const) {
    views.set(name, document.getElementById(`view-${name}`)!)
  }
  const backBtn = document.getElementById('rail-back')!
  const menuButtons = Array.from(panel.querySelectorAll<HTMLButtonElement>('#view-main .menu-item'))
  let currentView: RailView = 'main'
  let focusedIndex = 0
  const historyStack: RailView[] = []

  const prefs = loadPrefs()
  const uiSfx = createUiSfx(() => prefs.masterVol)
  const unlockSfx = () => uiSfx.unlock()
  panel.addEventListener('pointerdown', unlockSfx, { once: true })

  function setActiveMenu(idx: number, withSfx = false) {
    const next = ((idx % menuButtons.length) + menuButtons.length) % menuButtons.length
    const changed = next !== focusedIndex
    focusedIndex = next
    menuButtons.forEach((b, i) => b.classList.toggle('is-active', i === focusedIndex))
    if (withSfx && changed) uiSfx.hover()
  }

  function showView(next: RailView, push = true) {
    if (next === currentView) return
    if (push) historyStack.push(currentView)
    currentView = next
    for (const [key, el] of views) el.hidden = key !== next
    backBtn.hidden = next === 'main'
  }

  function goBack() {
    if (currentView === 'main') return
    uiSfx.back()
    const prev = historyStack.pop() ?? 'main'
    currentView = prev
    for (const [key, el] of views) el.hidden = key !== prev
    backBtn.hidden = prev === 'main'
    if (prev === 'main') menuButtons[focusedIndex]?.focus()
  }

  setActiveMenu(0)
  menuButtons.forEach((btn, i) => {
    btn.addEventListener('mouseenter', () => setActiveMenu(i, true))
    btn.addEventListener('focus', () => setActiveMenu(i))
    btn.addEventListener('click', () => {
      uiSfx.click()
      const target = btn.dataset.view as RailView | undefined
      if (target) showView(target)
    })
  })
  backBtn.addEventListener('click', goBack)
  document.getElementById('osm-footer-btn')!.addEventListener('click', () => {
    uiSfx.click()
    showView('credits')
  })
  document.getElementById('settings-credits-btn')!.addEventListener('click', () => {
    uiSfx.click()
    showView('credits')
  })
  panel.querySelector('.quick-slice-link')?.addEventListener('pointerdown', () => uiSfx.depart())

  // Load station metadata for the DRIVE drawer
  const form = document.getElementById('drive-form') as HTMLFormElement
  const directionInput = document.getElementById('direction') as HTMLSelectElement
  const startSelect = document.getElementById('start') as HTMLSelectElement
  const timeInput = document.getElementById('departure') as HTMLInputElement
  const weatherSelect = form.querySelector<HTMLSelectElement>('[name=weather]')!
  const cycleInput = form.querySelector<HTMLInputElement>('[name=cycle]')!
  const cycleOutput = document.getElementById('multiplier')!
  const strictHidden = form.querySelector<HTMLInputElement>('[name=strictAtc]')!
  const qualityHidden = form.querySelector<HTMLInputElement>('[name=quality]')!
  const opInput = document.getElementById('operation') as HTMLSelectElement
  const opButtons = Array.from(form.querySelectorAll<HTMLButtonElement>('.op-btn[data-op]'))
  const segButtons = Array.from(form.querySelectorAll<HTMLButtonElement>('.seg-btn[data-dir]'))
  const chipButtons = Array.from(form.querySelectorAll<HTMLButtonElement>('.chip-btn'))
  const departBtn = form.querySelector<HTMLButtonElement>('.depart-btn')
  const kicker = document.getElementById('direction-kicker')!

  // Settings persistence
  const setStrict = document.getElementById('pref-strict-atc') as HTMLInputElement
  const setQuality = document.getElementById('pref-quality') as HTMLSelectElement
  const setMaster = document.getElementById('pref-master-vol') as HTMLInputElement
  const setVoice = document.getElementById('pref-voice-vol') as HTMLInputElement
  const setMelody = document.getElementById('pref-melody-vol') as HTMLInputElement
  const syncOpButtons = () => {
    opInput.value = prefs.operationMode
    opButtons.forEach((b) => b.classList.toggle('is-selected', b.dataset.op === prefs.operationMode))
  }
  const syncPrefInputs = () => {
    setStrict.checked = prefs.strictAtc
    setQuality.value = prefs.quality
    setMaster.value = String(prefs.masterVol)
    setVoice.value = String(prefs.voiceVol)
    setMelody.value = String(prefs.melodyVol)
    document.getElementById('pref-master-out')!.textContent = `${prefs.masterVol}%`
    document.getElementById('pref-voice-out')!.textContent = `${prefs.voiceVol}%`
    document.getElementById('pref-melody-out')!.textContent = `${prefs.melodyVol}%`
    strictHidden.value = prefs.strictAtc ? '1' : '0'
    strictHidden.disabled = !prefs.strictAtc
    qualityHidden.value = prefs.quality
    qualityHidden.disabled = false
    syncOpButtons()
  }
  syncPrefInputs()
  opButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      uiSfx.click()
      prefs.operationMode = btn.dataset.op === 'oneman' ? 'oneman' : 'conductor'
      savePrefs({ operationMode: prefs.operationMode })
      syncOpButtons()
    })
  })
  setStrict.onchange = () => {
    uiSfx.click()
    prefs.strictAtc = setStrict.checked
    savePrefs(prefs)
    syncPrefInputs()
  }
  setQuality.onchange = () => {
    uiSfx.click()
    prefs.quality = setQuality.value === 'high' ? 'high' : setQuality.value === 'low' ? 'low' : 'medium'
    savePrefs(prefs)
    syncPrefInputs()
  }
  for (const [el, key, outId] of [
    [setMaster, 'masterVol', 'pref-master-out'],
    [setVoice, 'voiceVol', 'pref-voice-out'],
    [setMelody, 'melodyVol', 'pref-melody-out'],
  ] as const) {
    el.oninput = () => {
      prefs[key] = Number(el.value)
      document.getElementById(outId)!.textContent = `${prefs[key]}%`
      savePrefs(prefs)
    }
  }

  // Weather/Time quick chips
  function selectChip(preset: WeatherPreset) {
    chipButtons.forEach((b) => b.classList.toggle('is-selected', b.dataset.preset === preset))
    const cfg = WEATHER_PRESETS[preset]
    timeInput.value = cfg.time
    weatherSelect.value = cfg.weather
    cycleInput.value = String(cfg.cycle)
    cycleOutput.textContent = `${cfg.cycle}×`
  }
  chipButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      uiSfx.click()
      const p = btn.dataset.preset as WeatherPreset | undefined
      if (p && p in WEATHER_PRESETS) selectChip(p)
    })
  })
  departBtn?.addEventListener('pointerdown', () => uiSfx.depart())
  form.querySelector('summary')?.addEventListener('click', () => uiSfx.click())
  selectChip('golden')

  const response = await fetch('/route/stations.json')
  if (!response.ok) throw Error('Missing station timetable')
  const { stations, lengthM }: { stations: Stop[]; lengthM: number } = await response.json()
  let innerRoute: UchimawariRouteData | undefined
  let innerLoad: Promise<UchimawariRouteData> | undefined
  let activeStations: OptionStation[] = stations
  let activeLength = lengthM
  let currentDirection: RouteDirection = 'sotomawari'

  const loadInner = () => {
    innerLoad ??= fetch('/route/uchimawari.json').then(async (res) => {
      if (!res.ok) throw Error('Missing Uchimawari timetable')
      innerRoute = parseUchimawariRoute(await res.json())
      return innerRoute
    })
    return innerLoad
  }

  function populate(list: OptionStation[], preferred: string) {
    startSelect.replaceChildren()
    for (const s of list) {
      startSelect.add(new Option(`${s.code}  ${s.name} · ${displayName(s.code, s.nameEn)}`, s.code))
    }
    startSelect.value = list.some((s) => s.code === preferred) ? preferred : list[0].code
  }

  function update() {
    const originCode = startSelect.value
    const startS = activeStations.find((s) => s.code === originCode)?.s ?? 0
    const stops = timetable(rotate({ stations: activeStations, lengthM: activeLength }, startS))
    const isInner = currentDirection === 'uchimawari'
    const dirMeta = isInner ? theme.directions.secondary : theme.directions.primary
    kicker.textContent = `${dirMeta.labelJa} · ${dirMeta.labelEn} (${dirMeta.subEn}) ${dirMeta.arrow}`
    segButtons.forEach((b) => b.classList.toggle('is-selected', b.dataset.dir === currentDirection))
    document.getElementById('preview')!.textContent =
      `Next · ${stops[0].code} ${displayName(stops[0].code, stops[0].nameEn)}`

    const list = document.getElementById('schedule')!
    list.replaceChildren()
    for (const stop of stops) {
      const row = document.createElement('li')
      if (stop.code === originCode) row.className = 'is-origin'
      const left = document.createElement('span')
      const codeEl = document.createElement('span')
      codeEl.className = 'st-code'
      codeEl.textContent = stop.code
      left.append(codeEl, document.createTextNode(displayName(stop.code, stop.nameEn)))
      const stamp = document.createElement('span')
      stamp.className = 'st-time'
      stamp.textContent = `+${Math.floor(stop.arrival / 60)}:${String(stop.arrival % 60).padStart(2, '0')}`
      row.append(left, stamp)
      list.append(row)
    }
  }

  async function applyDirection(chosen: RouteDirection) {
    const selectedCode = startSelect.value
    directionInput.value = chosen
    if (chosen === 'uchimawari') {
      const data = innerRoute ?? (await loadInner())
      if (directionInput.value !== 'uchimawari') return
      activeStations = data.stations
      activeLength = data.lengthM
    } else {
      activeStations = stations
      activeLength = lengthM
    }
    currentDirection = chosen
    populate(activeStations, selectedCode)
    update()
  }

  directionInput.onchange = () =>
    void applyDirection(directionInput.value === 'uchimawari' ? 'uchimawari' : 'sotomawari')
  segButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      uiSfx.click()
      const d = btn.dataset.dir === 'uchimawari' ? 'uchimawari' : 'sotomawari'
      void applyDirection(d)
    })
  })
  startSelect.onchange = () => {
    uiSfx.click()
    update()
  }
  cycleInput.oninput = () => {
    cycleOutput.textContent = `${cycleInput.value}×`
  }
  form.onsubmit = () => {
    uiSfx.depart()
    const ms = Number.isFinite(timeInput.valueAsNumber) ? timeInput.valueAsNumber : 10 * 3600000
    form.querySelector<HTMLInputElement>('[name=hour]')!.value = String(ms / 3600000)
  }

  populate(stations, stations[0].code)
  update()

  // Full keyboard navigation (↑/↓ navigate, Enter select, Esc back)
  window.addEventListener('keydown', (event) => {
    if (panel.hidden) return
    const tag = (event.target as HTMLElement | null)?.tagName
    const inField = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'
    if (event.key === 'Escape') {
      event.preventDefault()
      goBack()
      return
    }
    if (currentView === 'main' && !inField) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveMenu(focusedIndex + 1, true)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveMenu(focusedIndex - 1, true)
      } else if (event.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
        event.preventDefault()
        menuButtons[focusedIndex]?.click()
      }
    }
  })
}
