import type {
  ArtifactRef,
  PipelineError,
  ProducerInfo,
  QualityWarning,
  UUID,
} from '../contracts/index.js'
import type { DomainEventBus } from '../events/domainEventBus.js'
import type { ArtifactStore, MetadataStore, ModuleCache, ObservationSink } from './storage.js'

export interface PipelineContext {
  projectId: UUID
  runId: UUID
  traceId: UUID
  parentSpanId?: UUID
  signal: AbortSignal
  artifacts: ArtifactStore
  metadata: MetadataStore
  observations: ObservationSink
  cache: ModuleCache
  events: DomainEventBus
}

export interface ModuleDescriptor {
  moduleId: string
  moduleVersion: string
  inputSchema: string
  outputSchema: string
  configHash: string
  modelId?: string
  modelVersion?: string
  supportsStreaming: boolean
}

export type ModuleResult<T> =
  | {
      ok: true
      value: T
      artifacts: ArtifactRef[]
      warnings: QualityWarning[]
    }
  | {
      ok: false
      error: PipelineError
      partialArtifacts: ArtifactRef[]
      warnings: QualityWarning[]
    }

export interface PipelineModule<I, O> {
  readonly descriptor: ModuleDescriptor
  execute(input: I, context: PipelineContext): Promise<ModuleResult<O>>
  cacheKey?(input: I): Promise<string | undefined>
}

export function producerFromDescriptor(descriptor: ModuleDescriptor): ProducerInfo {
  const producer: ProducerInfo = {
    moduleId: descriptor.moduleId,
    moduleVersion: descriptor.moduleVersion,
    configHash: descriptor.configHash,
  }
  if (descriptor.modelId !== undefined) producer.modelId = descriptor.modelId
  if (descriptor.modelVersion !== undefined) producer.modelVersion = descriptor.modelVersion
  return producer
}
