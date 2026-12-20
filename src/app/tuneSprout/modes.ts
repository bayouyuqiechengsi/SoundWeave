import type { BackgroundProfile } from '../../contracts/background.js'
import type { ResolvedTuneSproutMode, TuneSproutMode, TuneSproutModeDefinition } from './types.js'

export const TUNE_SPROUT_MODES: Record<ResolvedTuneSproutMode, TuneSproutModeDefinition> = {
  plumes: {
    id: 'plumes', label: 'Plumes', background: '#15524a', fleck: '#c9a24b', sizeScale: 1,
    spawnRate: 1,
    palette: ['#f6f1e3', '#d8cfa8', '#c9d8c5', '#9fc6b3', '#4f9d86', '#176055', '#16313f', '#e0c878', '#b07f2c'],
  },
  blossoms: {
    id: 'blossoms', label: 'Blossoms', background: '#ad938b', fleck: '#cf9f5e', sizeScale: 0.42,
    spawnRate: 0.72,
    palette: ['#f6ece6', '#f3d9da', '#ecbcc6', '#e29db0', '#d57e95', '#caa6b2', '#e9d8c0', '#cda24b', '#efe7d8'],
  },
  cosmos: {
    id: 'cosmos', label: 'Cosmos', background: '#05060a', fleck: '#e6ebf5', sizeScale: 0.85,
    spawnRate: 0.78,
    palette: ['#cfe0f4', '#9db8de', '#7693c6', '#b9c2d2', '#eef1f6', '#f5ecd6', '#e6c98d', '#d2a259'],
  },
  lotus: {
    id: 'lotus', label: 'Lotus', background: '#08090c', fleck: '#cda24b', sizeScale: 0.5,
    spawnRate: 0.76,
    palette: ['#f4efe2', '#e8e2d2', '#dadcd8', '#bcbfbf', '#9a9da0', '#d9b25b', '#c79a44', '#e7d9b0'],
  },
  waves: {
    id: 'waves', label: 'Waves', background: '#16284c', fleck: '#d8b25b', sizeScale: 0.95,
    spawnRate: 0.8,
    palette: ['#e3ebf6', '#c3d2e6', '#a3b6d4', '#86a0c4', '#6b85ad', '#b9c7df', '#e7d6a2', '#cda24b'],
  },
  peony: {
    id: 'peony', label: 'Peony', background: '#ece0c8', fleck: '#c79a44', sizeScale: 0.5,
    spawnRate: 0.72,
    palette: ['#f3e6cf', '#e9d3a8', '#dcb98a', '#caa46a', '#c0894e', '#a85a3c', '#9c3b2e', '#d98a6a', '#c79a44'],
  },
}

export const TUNE_SPROUT_MODE_OPTIONS: Array<{ value: TuneSproutMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  ...Object.values(TUNE_SPROUT_MODES).map(({ id, label }) => ({ value: id, label })),
]

export function resolveTuneSproutMode(mode: TuneSproutMode, profile: BackgroundProfile): ResolvedTuneSproutMode {
  if (mode !== 'auto') return mode
  const scores: Record<ResolvedTuneSproutMode, number> = {
    plumes: 0,
    blossoms: 0,
    cosmos: 0,
    lotus: 0,
    waves: 0,
    peony: 0,
  }
  const add = (targets: ResolvedTuneSproutMode[], value: number) => {
    for (const target of targets) scores[target] += value
  }
  const tags = [
    ...profile.genres.map((item) => ({ value: item.value, confidence: item.confidence })),
    ...profile.moods.map((item) => ({ value: item.value, confidence: item.confidence })),
    ...profile.instruments.map((item) => ({ value: item.value, confidence: item.confidence })),
  ]
  for (const tag of tags) {
    const word = tag.value.toLowerCase()
    const weight = 1 + tag.confidence
    if (/ambient|dream|calm|ethereal|空灵|氛围|舒缓|梦幻/.test(word)) add(['blossoms', 'lotus'], weight)
    if (/electronic|techno|synth|space|cosmos|stellar|电子|合成器/.test(word)) add(['cosmos'], weight * 1.35)
    if (/rhythmic|dance|energetic|drum|percussion|舞曲|节奏|鼓/.test(word)) add(['waves', 'cosmos'], weight)
    if (/organic|folk|forest|acoustic|wood|自然|民谣|木/.test(word)) add(['plumes'], weight * 1.25)
    if (/classical|romantic|piano|string|orchestral|古典|浪漫|钢琴|弦乐/.test(word)) add(['peony', 'lotus'], weight)
    if (/meditat|zen|ink|lotus|冥想|禅|水墨/.test(word)) add(['lotus'], weight * 1.4)
    if (/ocean|water|wave|flow|sea|海|水|流动/.test(word)) add(['waves'], weight * 1.4)
  }

  const preset = `${profile.visual.worldPreset} ${profile.visual.geometry}`.toLowerCase()
  if (/celestial|filament/.test(preset)) add(['blossoms', 'lotus'], 1.2)
  if (/electric|crystal/.test(preset)) add(['cosmos', 'waves'], 1.5)
  if (/organic|garden/.test(preset)) add(['plumes', 'peony'], 1.1)
  if (/fluid/.test(preset)) add(['waves'], 1.5)

  const energy = profile.globalEnergy
  if (energy >= 0.66) add(['waves', 'cosmos'], 1.4)
  else if (energy <= 0.28) add(['lotus', 'blossoms'], 1.1)
  else add(['plumes', 'peony'], 0.35)
  const bpm = profile.bpm?.value
  if (bpm !== undefined) {
    if (bpm >= 132) add(['waves', 'cosmos'], 1.1)
    else if (bpm <= 74) add(['lotus', 'blossoms'], 0.9)
  }

  return (Object.entries(scores) as Array<[ResolvedTuneSproutMode, number]>)
    .reduce((best, candidate) => candidate[1] > best[1] ? candidate : best)[0]
}
