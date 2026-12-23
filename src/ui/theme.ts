// Single source of truth for line branding, colors, rolling stock specs, and hero media.
// Future lines can plug in by adding another LineTheme object here.

export interface LineTheme {
  readonly id: string
  readonly code: string
  readonly nameJa: string
  readonly nameEn: string
  readonly color: string
  readonly accent: string
  readonly rollingStock: string
  readonly distanceKm: number
  readonly stationCount: number
  readonly loopMinutes: number
  readonly heroImage: string
  readonly heroAlt: string
  readonly heroObjectPosition: string
  readonly available: boolean
  readonly directions: {
    readonly primary: {
      readonly id: 'sotomawari'
      readonly labelJa: string
      readonly labelEn: string
      readonly subEn: string
      readonly arrow: string
    }
    readonly secondary: {
      readonly id: 'uchimawari'
      readonly labelJa: string
      readonly labelEn: string
      readonly subEn: string
      readonly arrow: string
    }
  }
}

export const YAMANOTE_THEME: LineTheme = {
  id: 'yamanote',
  code: 'JY',
  nameJa: '山手線',
  nameEn: 'Yamanote Line',
  color: '#80C241',
  accent: '#008B45',
  rollingStock: 'E235系 0番台 · 11両編成',
  distanceKm: 34.5,
  stationCount: 30,
  loopMinutes: 59,
  heroImage: '/images/hero/yamanote.jpg',
  heroAlt: 'JR East Yamanote Line E235-0 series train at Golden Hour',
  // Tuned so the E235 nose sits cleanly centered inside the left 75% showcase area
  heroObjectPosition: '42% 52%',
  available: true,
  directions: {
    primary: {
      id: 'sotomawari',
      labelJa: '外回り',
      labelEn: 'Sotomawari',
      subEn: 'Clockwise',
      arrow: '↻',
    },
    secondary: {
      id: 'uchimawari',
      labelJa: '内回り',
      labelEn: 'Uchimawari',
      subEn: 'Counter-clockwise',
      arrow: '↺',
    },
  },
}

export const AVAILABLE_ROUTES: readonly LineTheme[] = [
  YAMANOTE_THEME,
  {
    id: 'keihin-tohoku',
    code: 'JK',
    nameJa: '京浜東北線',
    nameEn: 'Keihin-Tōhoku Line',
    color: '#00B2E5',
    accent: '#0077A8',
    rollingStock: 'E233系 1000番台 · 10両編成',
    distanceKm: 59.1,
    stationCount: 36,
    loopMinutes: 82,
    heroImage: '/images/hero/yamanote.jpg',
    heroAlt: 'Keihin-Tōhoku Line (Coming soon)',
    heroObjectPosition: '42% 52%',
    available: false,
    directions: {
      primary: {
        id: 'sotomawari',
        labelJa: '南行',
        labelEn: 'Southbound',
        subEn: 'Ōfuna',
        arrow: '↓',
      },
      secondary: {
        id: 'uchimawari',
        labelJa: '北行',
        labelEn: 'Northbound',
        subEn: 'Ōmiya',
        arrow: '↑',
      },
    },
  },
]

export const ACTIVE_THEME: LineTheme = YAMANOTE_THEME

export function applyThemeCssVars(theme: LineTheme = ACTIVE_THEME, root: HTMLElement = document.documentElement) {
  root.style.setProperty('--line-color', theme.color)
  root.style.setProperty('--line-accent', theme.accent)
}

export const formatRouteSummary = (theme: LineTheme = ACTIVE_THEME) =>
  `${theme.distanceKm.toFixed(1)} km · ${theme.stationCount} Stations`
