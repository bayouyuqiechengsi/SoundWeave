import type {
  ArtifactEnvelope,
  ArtifactKind,
  ArtifactRef,
  PipelineObservation,
  ProducerInfo,
  QualityWarning,
  UUID,
} from '../contracts/index.js'

export interface ArtifactWrite {
  projectId: UUID
  runId: UUID
  kind: ArtifactKind
  schemaVersion: string
  mediaType: string
  producer: ProducerInfo
  inputs?: ArtifactRef[]
  warnings?: QualityWarning[]
}

export interface ArtifactStore {
  putBlob(write: ArtifactWrite, value: Blob): Promise<ArtifactRef>
  putJson<T>(write: ArtifactWrite, value: T): Promise<ArtifactRef>
  getBlob(ref: ArtifactRef): Promise<Blob>
  getJson<T>(ref: ArtifactRef): Promise<T>
  has(ref: ArtifactRef): Promise<boolean>
}

export interface MetadataStore {
  saveEnvelope(envelope: ArtifactEnvelope): Promise<void>
  getEnvelope(artifactId: UUID): Promise<ArtifactEnvelope | undefined>
  listEnvelopesByRun(runId: UUID): Promise<ArtifactEnvelope[]>
}

export interface ObservationSink {
  record(observation: PipelineObservation): Promise<void>
  listByRun(runId: UUID): Promise<PipelineObservation[]>
}

export interface ModuleCache {
  get<T>(key: string): Promise<T | undefined>
  set<T>(key: string, value: T): Promise<void>
  delete(key: string): Promise<void>
}

export type LocalRepository = ArtifactStore & MetadataStore & ObservationSink & ModuleCache
