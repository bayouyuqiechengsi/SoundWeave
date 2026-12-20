import type { AudioTimeBase } from './audio.js'
import type { ArtifactRef, ProducerInfo, UUID } from './common.js'

export type MusicalRole =
  | 'lead'
  | 'counter_melody'
  | 'harmony'
  | 'bass'
  | 'rhythm'
  | 'percussion'
  | 'vocal'
  | 'texture'
  | 'unknown'

export interface PitchValue {
  midi: number
  frequencyHz?: number
  centsOffset?: number
  noteName?: string
}

export interface ScoreEvent {
  eventId: UUID
  trackId: UUID
  type: 'note' | 'chord' | 'drum_hit' | 'continuous_pitch'
  startSeconds: number
  endSeconds: number
  startSample?: number
  endSample?: number
  pitch?: PitchValue
  pitches?: PitchValue[]
  velocity: number
  confidence: number
  sourceObservationId?: UUID
  attributes?: {
    articulation?: string
    lyric?: string
    drumClass?: string
    chordName?: string
    vibrato?: number
    pitchCurveRef?: ArtifactRef
  }
}

export interface ScoreTrack {
  trackId: UUID
  name: string
  role: MusicalRole
  instrument?: {
    family?: string
    name?: string
    program?: number
    confidence: number
  }
  sourceStem?: ArtifactRef
  events: ScoreEvent[]
  confidenceSummary: {
    overall: number
    pitch: number
    timing: number
    instrument: number
  }
}

export interface ScoreEvents {
  scoreId: UUID
  sourceId: UUID
  schemaVersion: string
  producer: ProducerInfo
  durationSeconds: number
  timeBase: AudioTimeBase
  tempoMap: Array<{
    startSeconds: number
    bpm: number
    confidence: number
  }>
  meterMap: Array<{
    startSeconds: number
    numerator: number
    denominator: number
    confidence: number
  }>
  tracks: ScoreTrack[]
  quality: {
    overallConfidence: number
    noteCount: number
    lowConfidenceEventCount: number
    timingCoverage: number
    pitchRange?: readonly [number, number]
  }
}
