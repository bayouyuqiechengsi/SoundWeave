import type { ProducerInfo, UUID } from './common.js'

export interface AudioFeatureFrame {
  startSeconds: number
  rms: number
  peak: number
  zeroCrossingRate: number
}

export interface AudioFeatureSummary {
  featureId: UUID
  sourceId: UUID
  schemaVersion: string
  producer: ProducerInfo
  durationSeconds: number
  frameSize: number
  hopSize: number
  sampleRate: number
  frameCount: number
  meanRms: number
  peak: number
  meanZeroCrossingRate: number
  onsetTimesSeconds: number[]
  onsetDensityPerSecond: number
  estimatedBpm?: {
    value: number
    confidence: number
  }
  styleHints: Array<{
    value: string
    confidence: number
    source: 'local-heuristic-fallback'
  }>
  moodHints: Array<{
    value: string
    confidence: number
    source: 'local-heuristic-fallback'
  }>
  analysisMode: 'local-heuristic-fallback'
}
