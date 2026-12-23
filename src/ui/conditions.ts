import { WeatherClock, type Weather } from '../shaders/weather'
import { loadPrefs } from './prefs'
import { resolveQualityPreset, type QualityPreset } from './quality'

/**
 * Reads initial driving conditions strictly from URL parameters and persisted
 * pre-drive Menu preferences. Mid-game environment/quality/ATC mutation bars
 * were removed in Phase 8I so gameplay conditions remain locked during a run.
 */
export function conditions(): { quality: QualityPreset; high: boolean; clock: WeatherClock } {
  const params = new URLSearchParams(location.search)
  const prefs = loadPrefs()
  const clock = new WeatherClock()
  const quality = resolveQualityPreset(params.get('quality'), prefs.quality)
  const initialHour = Number(params.get('hour'))
  if (params.has('hour') && Number.isFinite(initialHour) && initialHour >= 0 && initialHour < 24) {
    clock.hour = initialHour
  }
  const cycleParam = Number(params.get('cycle'))
  if (params.has('cycle') && Number.isFinite(cycleParam) && cycleParam >= 1 && cycleParam <= 60) {
    clock.speed = cycleParam
  }
  const weatherParam = params.get('weather')
  if (weatherParam === 'clear' || weatherParam === 'rain' || weatherParam === 'dynamic') {
    clock.mode = weatherParam as Weather
  }
  if (clock.mode === 'rain') clock.rain = clock.wet = 1
  return { quality, high: quality === 'high', clock }
}
