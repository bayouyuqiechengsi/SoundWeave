export type UUID = string
export type ISODateTime = string

export type ArtifactKind =
  | 'audio.source'
  | 'audio.original'
  | 'audio.decoded'
  | 'audio.stem'
  | 'features.dense'
  | 'features.summary'
  | 'style.analysis'
  | 'score.raw'
  | 'score.events'
  | 'background.profile'
  | 'analysis.bundle'

export interface ArtifactRef {
  artifactId: UUID
  kind: ArtifactKind
  uri: string
  mediaType: string
  byteSize: number
  sha256: string
  schemaVersion: string
}

export interface ProducerInfo {
  moduleId: string
  moduleVersion: string
  modelId?: string
  modelVersion?: string
  codeRevision?: string
  configHash: string
}

export interface QualityWarning {
  code: string
  severity: 'info' | 'warning' | 'error'
  message: string
  moduleId?: string
  artifactId?: UUID
  trackId?: UUID
  eventId?: UUID
  expectedRange?: readonly [number, number]
  actualValue?: number
  confidence?: number
}

export interface ArtifactEnvelope<T = unknown> {
  artifactId: UUID
  projectId: UUID
  runId: UUID
  kind: ArtifactKind
  schemaVersion: string
  createdAt: ISODateTime
  producer: ProducerInfo
  inputs: ArtifactRef[]
  data?: T
  contentRef?: ArtifactRef
  warnings: QualityWarning[]
}

export interface ConfidenceValue<T> {
  value: T
  confidence: number
  source?: string
}
