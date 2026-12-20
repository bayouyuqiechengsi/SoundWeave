import { LocalDomainEventBus } from '../events/domainEventBus.js'
import type { PipelineObservation } from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { PipelineContext } from '../ports/pipeline.js'
import type { LocalRepository } from '../ports/storage.js'
import { createId } from '../utils/id.js'

export interface RuntimeOptions {
  projectId: string
  repository: LocalRepository
  runId?: string
  traceId?: string
  signal?: AbortSignal
}

export function createPipelineContext(options: RuntimeOptions): PipelineContext {
  const controller = new AbortController()
  const signal = options.signal ?? controller.signal
  const runId = options.runId ?? createId('run')
  const traceId = options.traceId ?? createId('trace')
  const events = new LocalDomainEventBus(async (error, event) => {
    const timestamp = new Date().toISOString()
    const descriptor = {
      moduleId: 'domain-event-bus',
      moduleVersion: '1.0.0',
      inputSchema: event.schemaVersion,
      outputSchema: 'consumer-result@1',
      configHash: 'local-domain-event-bus-v1',
      supportsStreaming: true,
    }
    const pipelineError = toPipelineError(error, descriptor, {
      category: 'UNKNOWN',
      code: 'DOWNSTREAM_CONSUMER_FAILED',
      stage: event.type,
      recoverable: true,
      retryable: true,
    })
    const observation: PipelineObservation = {
      observationId: createId('observation'),
      projectId: options.projectId,
      runId,
      traceId,
      spanId: createId('span'),
      moduleId: descriptor.moduleId,
      operation: `deliver:${event.type}`,
      status: 'failed',
      startedAt: timestamp,
      endedAt: timestamp,
      producer: {
        moduleId: descriptor.moduleId,
        moduleVersion: descriptor.moduleVersion,
        configHash: descriptor.configHash,
      },
      inputArtifacts: [],
      outputArtifacts: [],
      metrics: { totalMs: 0 },
      error: pipelineError,
      warnings: [],
      debug: { eventId: event.eventId, eventType: event.type },
    }
    await options.repository.record(observation)
  })
  return {
    projectId: options.projectId,
    runId,
    traceId,
    signal,
    artifacts: options.repository,
    metadata: options.repository,
    observations: options.repository,
    cache: options.repository,
    events,
  }
}
