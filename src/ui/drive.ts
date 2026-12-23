import type { Site } from '../world/landmarks'
import type { Platforms, Stop } from '../world/route'
import { parseUchimawariRoute, type UchimawariRouteData } from '../route/uchimawari'
import { clockwise, tokyoSlice, uchimawari } from '../sim/slice'
import { Mascon } from '../input/mascon'
import { type Profile, type Route } from '../sim/service'
import { DT, labels } from '../sim/train'
import { ACTIVE_THEME, applyThemeCssVars } from './theme'
import { loadPrefs, savePrefs } from './prefs'

export type DriveMode = 'sotomawari' | 'uchimawari' | 'slice'

async function load<T>(name: string): Promise<T> {
  const response = await fetch('/route/' + name + '.json')
  if (!response.ok) throw Error('Failed to load ' + name)
  return response.json()
}

function formatClock(hour: number, elapsedSeconds: number): string {
  const totalSec = Math.floor(((hour * 3600 + elapsedSeconds) % 86400 + 86400) % 86400)
  const hh = Math.floor(totalSec / 3600)
  const mm = Math.floor((totalSec % 3600) / 60)
  const ss = totalSec % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

function masconClass(notch: number): string {
  if (notch > 0) return 'mascon-pill is-power'
  if (notch === 0) return 'mascon-pill is-coast'
  if (notch === -8) return 'mascon-pill is-eb'
  return 'mascon-pill is-brake'
}

export async function drive() {
  const theme = ACTIVE_THEME
  applyThemeCssVars(theme)
  document.title = `${theme.nameJa} / ${theme.nameEn} · ${theme.rollingStock}`
  document.querySelectorAll('.theme-code').forEach((el) => {
    el.textContent = theme.code
  })
  const headerName = document.querySelector('.header-line-name')
  if (headerName) headerName.textContent = theme.nameEn

  const params = new URLSearchParams(location.search)
  const slice = params.get('slice') === 'tokyo'
  const mode: DriveMode = slice
    ? 'slice'
    : params.get('direction') === 'uchimawari'
      ? 'uchimawari'
      : 'sotomawari'
  const [route, profile, platforms, rawInner] = await Promise.all([
    load<Omit<Route, 'stations'> & { roofLimits: Record<string, number>; landmarks: Site[]; stations: Stop[]; spanningBuildings: string[] }>('stations'),
    load<Profile>('profile'),
    load<Platforms>('platforms'),
    mode === 'uchimawari' ? load<unknown>('uchimawari') : Promise.resolve(undefined),
  ])
  const inner = rawInner ? parseUchimawariRoute(rawInner) : undefined
  const startParam = params.get('start')
  const innerStart = inner && startParam && inner.stations.some((s) => s.code === startParam) ? startParam : null
  const { service, start } =
    mode === 'slice'
      ? tokyoSlice(route, profile)
      : mode === 'uchimawari'
        ? uchimawari(inner!, innerStart)
        : clockwise(route, profile, startParam)

  const innerByCode = inner && new Map(inner.stations.map((s) => [s.code, s]))
  const stopByCode = new Map<string, Stop>(route.stations.map((s) => [s.code, s]))
  const link = document.querySelector<HTMLAnchorElement>('#route')!
  const headerSub = document.querySelector('header small')!
  const dirMeta = mode === 'uchimawari' ? theme.directions.secondary : theme.directions.primary
  if (mode === 'sotomawari') {
    const origin = service.route.stations[0]
    headerSub.textContent = `${origin.code === 'JY24' ? 'Ōsaki' : origin.nameEn} loop · ${dirMeta.labelJa}`
  }
  if (mode === 'uchimawari') {
    const origin = service.route.stations[0]
    headerSub.textContent = `${origin.code === 'JY24' ? 'Ōsaki' : origin.nameEn} loop · ${dirMeta.labelJa}`
  }
  if (mode === 'slice') {
    link.href = '/'
    link.textContent = 'Ōsaki loop ↗'
    headerSub.textContent = 'Tokyo → Akihabara'
  }

  const input = new Mascon()
  const prefs = loadPrefs()
  const strictParam = params.get('strictAtc')
  service.strictAtc =
    strictParam === '1' || strictParam === 'true'
      ? true
      : strictParam === '0' || strictParam === 'false'
        ? false
        : prefs.strictAtc

  // Add opt-in #strict-atc checkbox inside #conditions strip
  const conditionsBar = document.getElementById('conditions')
  if (conditionsBar && !document.getElementById('strict-atc')) {
    const label = document.createElement('label')
    label.title = 'Enforce strict D-ATC B7/EB speed caps (off = advisory indicator)'
    label.style.display = 'flex'
    label.style.alignItems = 'center'
    label.style.gap = '4px'
    label.style.whiteSpace = 'nowrap'
    label.style.cursor = 'pointer'
    const checkbox = document.createElement('input')
    checkbox.id = 'strict-atc'
    checkbox.type = 'checkbox'
    checkbox.checked = service.strictAtc
    checkbox.style.width = 'auto'
    checkbox.style.height = 'auto'
    checkbox.style.display = 'inline-block'
    checkbox.style.margin = '0'
    checkbox.onchange = () => {
      service.strictAtc = checkbox.checked
      savePrefs({ strictAtc: service.strictAtc })
      checkbox.blur()
      ride.onDisplay(input.notch)
    }
    label.append(checkbox, document.createTextNode('Strict ATC'))
    conditionsBar.append(label)
  }

  // Overrun toast (pre-rendered in index.html)
  const toast = document.getElementById('overrun-toast')!
  let toastTimer = 0
  function showOverrunToast(code: string) {
    toast.textContent = `過走 / OVERRUN · ${code} — 停止位置へ復帰`
    toast.hidden = false
    toast.style.opacity = '1'
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => {
      toast.style.opacity = '0'
      toastTimer = window.setTimeout(() => {
        toast.hidden = true
      }, 200)
    }, 1300)
  }

  const slider = document.querySelector<HTMLInputElement>('#mascon')!
  input.bind(slider)

  // Compatibility hidden sync nodes + new compact top-right HUD elements
  const display = document.getElementById('drive')!
  const handle = document.getElementById('handle')!
  const clock = document.getElementById('clock')!
  const status = document.getElementById('status')!

  const hudClock = document.getElementById('hud-clock')!
  const hudDir = document.getElementById('hud-dir')!
  const hudStCode = document.getElementById('hud-st-code')!
  const hudStJa = document.getElementById('hud-st-ja')!
  const hudStEn = document.getElementById('hud-st-en')!
  const hudDoor = document.getElementById('hud-door')!
  const hudSpeed = document.getElementById('hud-speed')!
  const hudLimitRow = document.getElementById('hud-limit-row')!
  const hudLimitTag = document.getElementById('hud-limit-tag')!
  const hudLimitVal = document.getElementById('hud-limit-val')!
  const hudDist = document.getElementById('hud-dist')!
  const hudStopGuide = document.getElementById('hud-stop-guide')!
  const hudStopZone = document.querySelector<HTMLElement>('.hud-stop-zone')!
  const hudStopPin = document.getElementById('hud-stop-pin')!
  const hudStopMin = document.getElementById('hud-stop-min')!
  const hudGrade = document.getElementById('hud-grade')!

  const banner = document.getElementById('station-banner')!
  const bannerJa = document.getElementById('station-banner-ja')!
  const bannerEn = document.getElementById('station-banner-en')!

  hudDir.textContent = mode === 'slice' ? '各停' : `${dirMeta.labelJa} ${dirMeta.arrow}`
  const baseHour = Number(params.get('hour'))
  const departureHour = params.has('hour') && Number.isFinite(baseHour) ? baseHour : 10

  let last = performance.now()
  let remainder = 0
  let started = false

  const ride = {
    mode,
    inner: inner as UchimawariRouteData | undefined,
    roofLimits: route.roofLimits,
    landmarks: route.landmarks,
    excluded: new Set(route.spanningBuildings),
    service,
    start,
    dir: mode === 'slice' ? -1 : 1,
    stops: route.stations,
    platforms,
    input,
    advance,
    showOverrunToast,
    onDisplay: (_notch: number) => {},
    onAudioSync: () => {},
    rate: 1,
  }

  window.addEventListener('keydown', (event) => {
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

  const gradeCount = service.profile.grade.length
  const gradeSpacing = service.route.lengthM / gradeCount

  setInterval(() => {
    const pads = navigator.getGamepads?.()
    if (pads) input.poll(pads.find((pad) => pad !== null))
    slider.valueAsNumber = input.notch
    const notchLabel = labels[input.notch + 8]
    handle.textContent = notchLabel
    handle.className = masconClass(input.notch)
    ride.onDisplay(input.notch)

    const kmh = service.train.v * 3.6
    const limitLabel = service.strictAtc ? 'ATC' : 'ADV'
    const limitKmh = service.atc.stepKmh
    display.textContent = `${kmh.toFixed(1)} km/h  ·  ${limitLabel} ${limitKmh}`
    hudSpeed.textContent = kmh.toFixed(1)
    hudLimitTag.textContent = limitLabel
    hudLimitVal.textContent = `${limitKmh} km/h`
    hudLimitRow.className =
      'hud-limit-row' +
      (service.strictAtc
        ? service.atc.brake > 0 || service.atc.emergency
          ? ' is-alert'
          : ' is-strict'
        : '')

    hudClock.textContent = formatClock(departureHour, service.time)

    const score = service.scores[service.index]
    const remaining = service.next.arrival - service.time
    const isFinal = service.index === service.stops.length - 1
    clock.textContent = service.overrun
      ? '過走 OVERRUN · Returning to marker'
      : service.complete
        ? 'Service ended · missed final stop'
        : service.strictAtc && service.atc.emergency
          ? 'ATC EB · Stop, select EB once clear'
          : service.waiting
            ? isFinal
              ? mode === 'slice'
                ? 'Arrived'
                : 'Loop complete'
              : `Depart in ${Math.ceil(service.departureIn)} s`
            : `${remaining >= 0 ? 'ETD ' : 'Late '}${Math.ceil(Math.abs(remaining))} s` +
              (service.strictAtc
                ? service.atc.brake > 0
                  ? ' · ATC B7'
                  : service.atc.warning
                    ? ' · ATC warn'
                    : ''
                : '')
    clock.classList.toggle('is-alert', service.strictAtc && (service.atc.brake > 0 || service.atc.emergency))

    const strictBox = document.getElementById('strict-atc') as HTMLInputElement | null
    if (strictBox && strictBox.checked !== service.strictAtc) strictBox.checked = service.strictAtc

    // Next station bar + door side
    const nextCode = service.next.code
    const nextEn = nextCode === 'JY24' ? 'Ōsaki' : service.next.nameEn
    const nextJa = stopByCode.get(nextCode)?.name ?? nextEn
    const nextInner = innerByCode?.get(nextCode)
    const isRight = nextInner ? nextInner.platformSide === 'right' : Boolean(platforms[nextCode]?.right)
    hudStCode.textContent = nextCode
    hudStJa.textContent = nextJa
    hudStEn.textContent = nextEn
    hudDoor.textContent = isRight ? 'R ▶' : '◀ L'

    // Distance to stop + precision ±5 m alignment bar
    const dist = service.next.s - service.train.s
    const showGuide = !service.waiting && dist <= 200 && dist >= -10
    hudStopGuide.hidden = !showGuide
    if (service.waiting) {
      hudDist.textContent = `${score.cm >= 0 ? '+' : ''}${score.cm} cm`
    } else if (dist <= 200 && dist >= -10) {
      hudDist.textContent = `${dist.toFixed(1)} m`
      const minDist = dist > 30 ? -200 : -30
      const maxDist = 10
      const span = maxDist - minDist
      hudStopMin.textContent = String(minDist)
      const zoneLeft = ((-5 - minDist) / span) * 100
      const zoneWidth = (10 / span) * 100
      hudStopZone.style.left = `${zoneLeft}%`
      hudStopZone.style.width = `${zoneWidth}%`
      const pinPos = Math.max(0, Math.min(100, ((-dist - minDist) / span) * 100))
      hudStopPin.style.left = `${pinPos}%`
    } else {
      hudDist.textContent = `${Math.round(dist)} m`
    }

    // Track gradient (profile.grade is already stored in ‰ / per-mille)
    const gk = ((service.position / gradeSpacing) % gradeCount + gradeCount) % gradeCount
    const gi = Math.floor(gk)
    const g0 = service.profile.grade[gi]
    const g1 = service.profile.grade[(gi + 1) % gradeCount]
    const permille = g0 + (g1 - g0) * (gk - gi)
    const gSign = permille > 0.05 ? '+' : permille < -0.05 ? '−' : ''
    hudGrade.textContent = `${gSign}${Math.abs(permille).toFixed(1)}‰`

    // Compatibility text for Playwright E2E assertions
    const platformHint = nextInner
      ? ` · Pl. ${nextInner.platform} (${nextInner.platformSide === 'right' ? 'R' : 'L'})`
      : ''
    status.textContent =
      `${nextEn}${platformHint}  ·  ` +
      (service.waiting
        ? `${score.cm} cm  ·  ${score.seconds.toFixed(1)} s  ·  Comfort ${Math.round(score.comfort)}`
        : `${dist <= 200 && dist >= -10 ? dist.toFixed(1) : Math.round(dist)} m`)

    // Slim top-center station pilot-lamp status banner
    const showBanner = service.waiting && !service.overrun && !service.complete
    if (showBanner) {
      banner.hidden = false
      const ready = service.pilotLamp && !isFinal
      banner.classList.toggle('is-visible', true)
      banner.classList.toggle('is-ready', ready || isFinal)
      if (isFinal) {
        bannerJa.textContent = '終点到着'
        bannerEn.textContent = mode === 'slice' ? 'Arrived at terminal' : 'Loop complete'
      } else if (ready) {
        bannerJa.textContent = '出発可 · 知らせ灯点灯'
        bannerEn.textContent = 'Ready to depart'
      } else {
        bannerJa.textContent = '駅停車中 · 知らせ灯点灯をお待ちください'
        bannerEn.textContent = 'Wait for pilot lamp'
      }
    } else {
      banner.classList.remove('is-visible')
      if (!banner.hidden && service.train.v > 0.2) banner.hidden = true
    }
  }, 50)

  return ride
}
