export type QualityPreset = 'low' | 'medium' | 'high'

export interface QualityConfig {
  preset: QualityPreset
  effectivePreset: QualityPreset
  downgradedForWebGL2: boolean
  range: number
  fogDensity: number
  maxDpr: number
  maxPixels: number
  shadows: boolean
  shadowMapSize: number
  antialias: boolean
  postFx: boolean
}

export function normalizeQualityPreset(raw: string | null | undefined): QualityPreset | null {
  if (!raw) return null
  const val = raw.trim().toLowerCase()
  if (val === 'low' || val === 'medium' || val === 'high') return val
  return null
}

/**
 * Resolves the requested quality preset. URL `?quality=` takes precedence over
 * saved `localStorage` preferences so tests and direct links can override cleanly,
 * while choosing `Low` / `Medium` / `High` in Menu Settings propagates reliably
 * into every subsequent drive, reload, or quick preview.
 */
export function resolveQualityPreset(
  urlParam: string | null | undefined,
  prefPreset: string | null | undefined,
): QualityPreset {
  return normalizeQualityPreset(urlParam) ?? normalizeQualityPreset(prefPreset) ?? 'medium'
}

/**
 * Maps a requested quality tier + active backend capability into concrete,
 * measurable renderer and world-streaming settings. High uses full WebGPU
 * post-processing (GTAO, quarter-res godrays, SSR, TRAA), directional shadows,
 * higher DPR/pixel cap, and extended draw distance; WebGL2 gracefully falls back
 * to Medium because MRT/TRAA/SSR require WebGPU.
 */
export function getQualityConfig(preset: QualityPreset, isWebGPU: boolean): QualityConfig {
  const downgradedForWebGL2 = preset === 'high' && !isWebGPU
  const effectivePreset: QualityPreset = downgradedForWebGL2 ? 'medium' : preset

  if (effectivePreset === 'low') {
    return {
      preset,
      effectivePreset,
      downgradedForWebGL2,
      range: 950,
      fogDensity: 0.0034,
      maxDpr: 1.0,
      maxPixels: 1_200_000,
      shadows: false,
      shadowMapSize: 0,
      antialias: false,
      postFx: false,
    }
  }

  if (effectivePreset === 'high') {
    return {
      preset,
      effectivePreset,
      downgradedForWebGL2,
      range: 1450,
      fogDensity: 0.00215,
      maxDpr: 2.0,
      maxPixels: 2_600_000,
      shadows: true,
      shadowMapSize: 1536,
      antialias: false, // TRAA replaces MSAA in WebGPU High pipeline
      postFx: true,     // Half-res GTAO, SSR, quarter-res godrays, TRAA
    }
  }

  return {
    preset,
    effectivePreset,
    downgradedForWebGL2,
    range: 1200,
    fogDensity: 0.00282,
    maxDpr: 1.5,
    maxPixels: 2_100_000,
    shadows: false,
    shadowMapSize: 0,
    antialias: true,
    postFx: false,
  }
}
