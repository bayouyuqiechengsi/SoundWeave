import type { ArtifactRef, ISODateTime, ProducerInfo, QualityWarning, UUID } from './common.js'

export type PipelineStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'timed_out'

export type ErrorCategory =
  | 'INPUT_INVALID'
  | 'DECODE_FAILED'
  | 'MODEL_LOAD_FAILED'
  | 'INFERENCE_FAILED'
  | 'OUTPUT_INVALID'
  | 'STORAGE_FAILED'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'RESOURCE_EXHAUSTED'
  | 'DEPENDENCY_FAILED'
  | 'CLOCK_DRIFT'
  | 'FEATURE_OUTLIER'
  | 'UNKNOWN'

export interface PipelineError {
  errorId: UUID
  category: ErrorCategory
  code: string
  message: string
  moduleId: string
  stage: string
  recoverable: boolean
  retryable: boolean
  retryCount: number
  inputArtifacts: ArtifactRef[]
  lastSuccessfulArtifact?: ArtifactRef
  modelId?: string
  modelVersion?: string
  stack?: string
  context?: Record<string, string | number | boolean | null>
}

export interface PipelineMetrics {
  queueMs?: number
  loadMs?: number
  decodeMs?: number
  inferenceMs?: number
  serializationMs?: number
  totalMs: number
  inputBytes?: number
  outputBytes?: number
  memoryPeakMb?: number
  gpuMemoryPeakMb?: number
  cacheHit?: boolean
  confidence?: {
    min: number
    mean: number
    median?: number
    max: number
    lowConfidenceCount: number
  }
  outputStats?: Record<string, number>
}

export interface PipelineObservation {
  observationId: UUID
  projectId: UUID
  runId: UUID
  traceId: UUID
  spanId: UUID
  parentSpanId?: UUID
  moduleId: string
  operation: string
  status: PipelineStatus
  startedAt: ISODateTime
  endedAt?: ISODateTime
  producer: ProducerInfo
  inputArtifacts: ArtifactRef[]
  outputArtifacts: ArtifactRef[]
  metrics?: PipelineMetrics
  error?: PipelineError
  warnings: QualityWarning[]
  debug?: Record<string, string | number | boolean | null>
}

export interface ClockSyncObservation {
  projectId: UUID
  runId: UUID
  traceId: UUID
  audioTimeSeconds: number
  renderTimeSeconds: number
  expectedTimeSeconds: number
  driftMs: number
  playbackRate: number
  frameIndex: number
  droppedFrames: number
  audioContextState: AudioContextState
  correctionAppliedMs?: number
}
