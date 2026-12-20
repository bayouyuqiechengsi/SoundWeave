import type { BackgroundProfile } from '../contracts/background.js'
import type { ScoreEvents, ScoreTrack } from '../contracts/score.js'

const producer = {
  moduleId: 'demo-seed',
  moduleVersion: '1.0.0',
  configHash: 'demo-seed-v1',
}

function createTrack(
  trackId: string,
  role: ScoreTrack['role'],
  offset: number,
  count: number,
  step: number,
): ScoreTrack {
  const events = Array.from({ length: count }, (_, index) => {
    const startSeconds = offset + index * step + Math.sin(index * 1.7) * Math.min(0.12, step * 0.16)
    const midi = 55 + ((index * 5 + offset * 7) % 25)
    return {
      eventId: `${trackId}-${index}`,
      trackId,
      type: role === 'percussion' ? 'drum_hit' as const : 'note' as const,
      startSeconds,
      endSeconds: startSeconds + 0.24 + (index % 4) * 0.12,
      pitch: { midi },
      velocity: 0.48 + (index % 5) * 0.1,
      confidence: 0.82,
    }
  })
  return {
    trackId,
    name: role,
    role,
    instrument: { name: role, family: role, confidence: 0.8 },
    events,
    confidenceSummary: { overall: 0.82, pitch: 0.82, timing: 0.82, instrument: 0.8 },
  }
}

const PRESET_DURATION_SECONDS = 217.176

const presetTracks: ScoreTrack[] = [
  createTrack('track_df3c8e0f-82cc-4aa0-9ff7-ee3ce1254bcb', 'texture', 0.3, 36, 6),
  createTrack('track_e266302c-4612-42ff-8c3b-bcf9d9ccf485', 'percussion', 0.08, 48, 4.5),
  createTrack('track_fe9d6594-dd33-48b3-9aa9-8023799a4767', 'lead', 0.2, 42, 5.1),
  createTrack('track_e090b15a-756b-4cc1-996b-42a44156f1b6', 'bass', 0.42, 36, 5.9),
]

export const demoScore: ScoreEvents = {
  scoreId: 'demo-score',
  sourceId: 'demo-source',
  schemaVersion: '1.0.0',
  producer,
  durationSeconds: PRESET_DURATION_SECONDS,
  timeBase: { sampleRate: 48_000, originSeconds: 0, originSample: 0 },
  tempoMap: [{ startSeconds: 0, bpm: 92, confidence: 0.8 }],
  meterMap: [{ startSeconds: 0, numerator: 4, denominator: 4, confidence: 0.8 }],
  tracks: presetTracks,
  quality: {
    overallConfidence: 0.82,
    noteCount: presetTracks.reduce((sum, track) => sum + track.events.length, 0),
    lowConfidenceEventCount: 0,
    timingCoverage: 0.86,
    pitchRange: [55, 79],
  },
}

export const demoProfile: BackgroundProfile = {
  profileId: 'demo-profile',
  sourceId: 'demo-source',
  schemaVersion: '1.0.0',
  producer,
  bpm: { value: 92, confidence: 0.8 },
  genres: [{ value: 'ambient', confidence: 0.8 }],
  moods: [{ value: 'calm', confidence: 0.82 }],
  instruments: [],
  globalEnergy: 0.42,
  visual: {
    worldPreset: 'celestial-garden',
    palette: ['#d9b56d', '#9b7ad7', '#4faaa2'],
    backgroundColor: '#030405',
    geometry: 'filament',
    density: 0.45,
    motionSpeed: 0.24,
    turbulence: 0.28,
    glow: 0.68,
    persistence: 0.82,
    cameraPreset: 'orbit',
  },
  sections: [],
  featureSeries: [],
  confidenceSummary: { overall: 0.82, style: 0.8, structure: 0.76, tempo: 0.8 },
}
