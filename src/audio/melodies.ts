import type { RouteDirection } from '../sim/service'

export const DEFAULT_MELODIES: Record<RouteDirection, { name: string; src: string }> = {
  uchimawari: {
    name: 'JRE-IKST-010-01',
    src: '/audio/melodies/JRE-IKST-010-01.opus',
  },
  sotomawari: {
    name: 'JRE-IKST-010-02',
    src: '/audio/melodies/JRE-IKST-010-02.opus',
  },
}

// Optional 1-line per-station + per-direction audio path overrides.
// Example:
// JY26: { sotomawari: '/audio/melodies/JY26-outer.opus', uchimawari: '/audio/melodies/JY26-inner.opus' },
export const melodyOverrides: Partial<Record<string, Partial<Record<RouteDirection, string>>>> = {}

export function melodyFor(
  code: string,
  direction: RouteDirection = 'sotomawari',
  overrides: Partial<Record<string, Partial<Record<RouteDirection, string>>>> = melodyOverrides,
): string {
  const override = overrides[code]?.[direction]
  if (override) {
    const file = override.split('/').pop() ?? override
    return file.replace(/\.[^.]+$/, '')
  }
  return DEFAULT_MELODIES[direction].name
}

export function melodyUrl(
  code: string,
  direction: RouteDirection = 'sotomawari',
  overrides: Partial<Record<string, Partial<Record<RouteDirection, string>>>> = melodyOverrides,
): string {
  return overrides[code]?.[direction] ?? DEFAULT_MELODIES[direction].src
}

// Legacy synth score mapping kept strictly as a decode-error fallback.
export const local: Record<string, string> = {
  JY02: 'Mondamin', JY10: 'Sakura-Sakura', JY13: 'Bic-Camera',
  JY15: 'Astro-Boy', JY21: 'The-Third-Man', JY26: 'Glorious-Gateway',
}
export const fallbackScoreFor = (code: string) => local[code] ?? 'JRE-IKST-010'

type Score = [number, number, number[][]] // bpm, FM ratio, notes
export const scores: Record<string, Score> = {
  'JRE-IKST-010': [118, 1.002, [
    [73,1],[80,1],[84,2],[80,2],[78,1],[77,1],[75,2],[80,2],
    [77,1],[78,1],[80,2],[85,4],[84,2],[80,2],[78,2],[77,2],[73,4],
  ]],
  Mondamin: [126, 2.01, [
    [72,1],[72,1],[76,2],[79,1],[79,1],[76,2],[77,1],[76,1],[74,2],
    [72,2],[79,2],[81,2],[79,2],[76,2],[72,4],
  ]],
  'Sakura-Sakura': [99, 2.7, [
    [69,2],[69,2],[71,4],[69,2],[69,2],[71,4],[69,2],[71,2],[72,2],[71,2],
    [69,2],[71,1],[69,1],[65,4],
  ]],
  'Bic-Camera': [146, 2, [
    [67,2],[72,2],[72,1],[74,1],[76,2],[72,2],[76,2],[74,2],[67,2],
    [67,2],[74,2],[74,1],[76,1],[77,2],[74,2],[77,2],[76,4],
  ]],
  'Astro-Boy': [140, 3, [
    [67,2],[72,3],[71,1],[72,2],[76,2],[79,4],[79,2],[81,2],[79,2],
    [76,2],[72,2],[74,2],[76,2],[74,2],[72,4],
  ]],
  'The-Third-Man': [132, 1.005, [
    [76,1],[77,1],[76,2],[74,1],[73,1],[74,2],[76,1],[77,1],[76,2],
    [74,1],[73,1],[74,2],[81,3],[78,1],[74,2],[71,2],[69,4],
  ]],
  'Glorious-Gateway': [122, 2.71, [
    [66,1],[71,1],[75,2],[78,4],[76,1],[75,1],[73,2],[71,2],[73,2],
    [75,2],[78,2],[83,4],[82,2],[78,2],[83,4],
  ]],
}

export function melody(name: string) {
  const [bpm, ratio, notes] = scores[name]
  const unit = 30 / bpm
  const duration = notes.reduce((sum, [, beats]) => sum + beats, 0) * unit
  const rate = 24000
  const samples = new Float32Array(Math.ceil((duration + 0.7) * rate))
  let offset = 0
  for (const [pitch, beats] of notes) {
    const omega = 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12)
    const start = Math.round(offset * rate)
    for (let i = 0; i < rate * (unit * beats + 0.65); i++) {
      const t = i / rate
      const phase = omega * t
      const fm = Math.exp(-12 * t) * Math.sin(phase * ratio)
      const release = Math.exp(-9 * Math.max(0, t - beats * unit))
      const gain = 0.25 * Math.min(1, t * 210) * Math.exp(-2.5 * t) * release
      samples[start + i] += gain * (Math.sin(phase + fm) + 0.22 * Math.sin(phase * 2.003)
        + 0.16 * Math.sin(phase / 2))
    }
    offset += beats * unit
  }
  return samples
}
