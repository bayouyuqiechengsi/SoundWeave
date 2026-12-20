import type { BackgroundProfile } from '../../contracts/background.js'
import type { ScoreEvents } from '../../contracts/score.js'
import { TUNE_SPROUT_MODES } from './modes.js'
import type { ResolvedTuneSproutMode, TuneSproutVisualEvent } from './types.js'

function hash(value: string): number {
  let result = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 16777619)
  }
  return result >>> 0
}

function random(seed: number): () => number {
  let state = seed || 1
  return () => {
    state = Math.imul(state ^ state >>> 15, 1 | state)
    state ^= state + Math.imul(state ^ state >>> 7, 61 | state)
    return ((state ^ state >>> 14) >>> 0) / 4294967296
  }
}

export function frontierAt(time: number, energy: number): number {
  const warmup = 23 * (1 - Math.exp(-Math.max(0, time) / 1.9))
  return warmup + Math.max(0, time) * (1.65 + energy * 1.3)
}

export function viewHeightAt(time: number, energy: number): number {
  return Math.max(80, frontierAt(time, energy) * 2.2)
}

export function generateTuneSproutEvents(
  score: ScoreEvents,
  profile: BackgroundProfile,
  mode: ResolvedTuneSproutMode,
  density: number,
  sizeScale: number,
): TuneSproutVisualEvent[] {
  const definition = TUNE_SPROUT_MODES[mode]
  const source = score.tracks.flatMap((track) => track.events.map((event) => ({ event, role: track.role })))
    .sort((a, b) => a.event.startSeconds - b.event.startSeconds)
  const result: TuneSproutVisualEvent[] = []
  const multiplier = 1 + Math.round(density * 3)

  // A short deterministic warm-up mirrors Tune Sprout's accelerated opening.
  const warmupCount = Math.round(12 + density * 18)
  for (let index = 0; index < warmupCount; index += 1) {
    source.push({
      event: {
        eventId: `warmup-${index}`, trackId: 'warmup', type: 'note', startSeconds: index * 0.025,
        endSeconds: index * 0.025 + 0.2, pitch: { midi: 48 + index % 30 }, velocity: 0.35 + (index % 5) * 0.1,
        confidence: 1,
      },
      role: 'texture',
    })
  }
  source.sort((a, b) => a.event.startSeconds - b.event.startSeconds)

  for (const { event, role } of source) {
    const burst = multiplier + (role === 'percussion' || event.type === 'drum_hit' ? 1 : 0)
    for (let index = 0; index < burst; index += 1) {
      const seed = hash(`${score.scoreId}:${mode}:${event.eventId}:${index}`)
      const next = random(seed)
      if (index > 0 && next() > definition.spawnRate * (0.72 + density * 0.42)) continue
      const time = Math.max(0, event.startSeconds + index * 0.014)
      const frontier = Math.max(2.5, frontierAt(time, profile.globalEnergy))
      const viewHeight = viewHeightAt(time, profile.globalEnergy)
      const angle = next() * Math.PI * 2
      const radius = frontier * (0.08 + 0.92 * Math.sqrt(next()))
      const pitch = event.pitch?.midi ?? event.pitches?.[0]?.midi ?? 36 + next() * 72
      const centroid = Math.max(0, Math.min(1, (pitch - 32) / 72 + (next() - 0.5) * 0.16))
      const velocity = Math.max(0.08, Math.min(1, event.velocity))
      result.push({
        id: `${event.eventId}:${index}`,
        time,
        seed,
        centroid,
        velocity,
        growthRate: 0.65 + velocity * 1.1 + (role === 'percussion' ? 0.45 : 0),
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        angle: angle - Math.PI / 2 + (next() - 0.5) * 1.8,
        size: viewHeight * (0.018 + velocity * 0.052) * (0.62 + next() * 0.9) * definition.sizeScale * sizeScale,
        frontier,
        viewHeight,
      })
    }
  }
  return result.sort((a, b) => a.time - b.time).slice(0, 1100)
}
