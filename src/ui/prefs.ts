import type { OperationMode } from '../sim/departure'
import { normalizeQualityPreset, type QualityPreset } from './quality'

export interface UserPrefs {
  strictAtc: boolean
  quality: QualityPreset
  operationMode: OperationMode
  masterVol: number
  voiceVol: number
  melodyVol: number
}

const KEY = 'yamanote:prefs'

export const DEFAULT_PREFS: UserPrefs = {
  strictAtc: false,
  quality: 'medium',
  operationMode: 'conductor',
  masterVol: 72,
  voiceVol: 100,
  melodyVol: 100,
}

export function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw) as Partial<UserPrefs>
    return {
      strictAtc: Boolean(parsed.strictAtc),
      quality: normalizeQualityPreset(parsed.quality) ?? DEFAULT_PREFS.quality,
      operationMode: parsed.operationMode === 'oneman' ? 'oneman' : 'conductor',
      masterVol: clampPct(parsed.masterVol, DEFAULT_PREFS.masterVol),
      voiceVol: clampPct(parsed.voiceVol, DEFAULT_PREFS.voiceVol),
      melodyVol: clampPct(parsed.melodyVol, DEFAULT_PREFS.melodyVol),
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function savePrefs(next: Partial<UserPrefs>): UserPrefs {
  const merged: UserPrefs = { ...loadPrefs(), ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(merged))
  } catch {
    // ignore storage quota / privacy mode errors
  }
  return merged
}

function clampPct(value: unknown, fallback: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(0, Math.min(100, Math.round(n)))
}
