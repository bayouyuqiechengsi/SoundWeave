import type { ArtifactRef, ConfidenceValue, ProducerInfo, UUID } from './common.js'

export interface BackgroundVisualSettings {
  worldPreset: string
  palette: string[]
  backgroundColor: string
  geometry: 'filament' | 'garden' | 'celestial' | 'crystal' | 'fluid' | 'custom'
  density: number
  motionSpeed: number
  turbulence: number
  glow: number
  persistence: number
  cameraPreset?: string
}

export interface BackgroundSection {
  sectionId: UUID
  startSeconds: number
  endSeconds: number
  label?: ConfidenceValue<'intro' | 'verse' | 'chorus' | 'bridge' | 'break' | 'outro' | 'unknown'>
  energy: number
  valence?: number
  arousal?: number
  styleTags: Array<ConfidenceValue<string>>
  overrides?: Partial<BackgroundVisualSettings>
}

export interface FeatureSeriesRef {
  name: string
  startSeconds: number
  endSeconds: number
  frameSize: number
  hopSize: number
  sampleRate: number
  dimensions: number[]
  dataType: 'float32' | 'float16' | 'int16'
  artifact: ArtifactRef
}

export interface BackgroundProfile {
  profileId: UUID
  sourceId: UUID
  schemaVersion: string
  producer: ProducerInfo
  bpm?: ConfidenceValue<number>
  key?: ConfidenceValue<string>
  meter?: ConfidenceValue<string>
  genres: Array<ConfidenceValue<string>>
  moods: Array<ConfidenceValue<string>>
  instruments: Array<ConfidenceValue<string>>
  globalEnergy: number
  visual: BackgroundVisualSettings
  sections: BackgroundSection[]
  featureSeries: FeatureSeriesRef[]
  confidenceSummary: {
    overall: number
    style: number
    structure: number
    tempo: number
  }
}
