import type { ArtifactRef, ISODateTime, UUID } from './common.js'

export type AudioSourceKind = 'file' | 'microphone' | 'stream'

export interface AudioTimeBase {
  sampleRate: number
  originSeconds: 0
  originSample: 0
  captureLatencyMs?: number
  analysisLatencyMs?: number
}

export interface AudioMediaInfo {
  durationSeconds?: number
  sampleRate?: number
  channels?: number
  bitRate?: number
  codec?: string
  container?: string
  fileName?: string
  fileSize?: number
  loudnessLUFS?: number
  peakDbFS?: number
}

export interface AudioSource {
  sourceId: UUID
  projectId: UUID
  kind: AudioSourceKind
  createdAt: ISODateTime
  original: ArtifactRef
  decoded?: ArtifactRef
  media: AudioMediaInfo
  timeBase: AudioTimeBase
  contentHash: string
  privacy: {
    persistOriginal: boolean
    allowRemoteProcessing: boolean
  }
}

export interface AudioFrame {
  sourceId: UUID
  sequence: number
  startSample: number
  startSeconds: number
  sampleRate: number
  channels: readonly Float32Array[]
}
