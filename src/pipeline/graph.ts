import type {
  ArtifactRef,
  PipelineError,
  PipelineObservation,
  QualityWarning,
  UUID,
} from '../contracts/index.js'
import { createDomainEvent } from '../events/domainEventBus.js'
import type { DomainEventType } from '../events/domainEventBus.js'
import { toPipelineError } from '../observability/errors.js'
import type {
  ModuleResult,
  PipelineContext,
  PipelineModule,
} from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import { createId, nowIso } from '../utils/id.js'

export interface PipelineNode<TInitial> {
  id: string
  dependsOn: string[]
  optional: boolean
  allowFailedDependencies: string[]
  eventType?: DomainEventType
  descriptor: PipelineModule<unknown, unknown>['descriptor']
  buildInput(initial: TInitial, outputs: ReadonlyMap<string, unknown>): unknown
  execute(input: unknown, context: PipelineContext): Promise<ModuleResult<unknown>>
  cacheKey?(input: unknown): Promise<string | undefined>
}

export interface DefineNodeOptions<TInitial, TInput, TOutput> {
  id: string
  dependsOn?: string[]
  optional?: boolean
  allowFailedDependencies?: boolean | string[]
  eventType?: DomainEventType
  module: PipelineModule<TInput, TOutput>
  buildInput(initial: TInitial, outputs: ReadonlyMap<string, unknown>): TInput
}

export function definePipelineNode<TInitial, TInput, TOutput>(
  options: DefineNodeOptions<TInitial, TInput, TOutput>,
): PipelineNode<TInitial> {
  const node: PipelineNode<TInitial> = {
    id: options.id,
    dependsOn: [...(options.dependsOn ?? [])],
    optional: options.optional ?? false,
    allowFailedDependencies: options.allowFailedDependencies === true
      ? [...(options.dependsOn ?? [])]
      : Array.isArray(options.allowFailedDependencies)
        ? [...options.allowFailedDependencies]
        : [],
    descriptor: options.module.descriptor,
    buildInput: options.buildInput,
    execute: (input, context) => options.module.execute(input as TInput, context),
  }
  if (options.eventType !== undefined) node.eventType = options.eventType
  if (options.module.cacheKey) {
    node.cacheKey = (input) => options.module.cacheKey!(input as TInput)
  }
  return node
}

export interface PipelineGraph<TInitial> {
  id: string
  version: string
  nodes: PipelineNode<TInitial>[]
}

export interface PipelineRunResult {
  projectId: UUID
  runId: UUID
  traceId: UUID
  status: 'complete' | 'partial' | 'failed'
  outputs: ReadonlyMap<string, unknown>
  artifacts: ArtifactRef[]
  warnings: QualityWarning[]
  errors: PipelineError[]
}

interface CachedNodeResult {
  result: ModuleResult<unknown>
}

export class PipelineOrchestrator {
  async run<TInitial>(
    graph: PipelineGraph<TInitial>,
    initial: TInitial,
    context: PipelineContext,
  ): Promise<PipelineRunResult> {
    this.#validateGraph(graph)
    const pending = new Map(graph.nodes.map((node) => [node.id, node]))
    const outputs = new Map<string, unknown>()
    const succeeded = new Set<string>()
    const failed = new Set<string>()
    const artifacts: ArtifactRef[] = []
    const warnings: QualityWarning[] = []
    const errors: PipelineError[] = []

    while (pending.size > 0) {
      const blocked = [...pending.values()].filter((node) => (
        node.dependsOn.some((id) => failed.has(id) && !node.allowFailedDependencies.includes(id))
      ))
      for (const node of blocked) {
        const error = toPipelineError(
          new Error(`Dependency failed for ${node.id}`),
          node.descriptor,
          { category: 'DEPENDENCY_FAILED', code: 'DEPENDENCY_FAILED', stage: node.id },
        )
        errors.push(error)
        failed.add(node.id)
        pending.delete(node.id)
        await this.#recordSkipped(node, error, context)
      }

      const ready = [...pending.values()].filter((node) => node.dependsOn.every((id) => (
        succeeded.has(id) || (node.allowFailedDependencies.includes(id) && failed.has(id))
      )))
      if (ready.length === 0 && pending.size > 0) {
        // A failed dependency can expose another blocked layer on the next pass.
        if (blocked.length > 0) continue
        throw new Error('Pipeline graph cannot make progress')
      }

      const results = await Promise.all(ready.map(async (node) => {
        const input = node.buildInput(initial, outputs)
        const result = await this.#executeNode(node, input, context)
        return { node, result }
      }))

      for (const { node, result } of results) {
        pending.delete(node.id)
        if (result.ok) {
          succeeded.add(node.id)
          outputs.set(node.id, result.value)
          artifacts.push(...result.artifacts)
          warnings.push(...result.warnings)
          if (node.eventType) {
            await context.events.publish(createDomainEvent({
              type: node.eventType,
              projectId: context.projectId,
              runId: context.runId,
              traceId: context.traceId,
              schemaVersion: node.descriptor.outputSchema,
              payload: { nodeId: node.id, value: result.value, artifacts: result.artifacts },
            }))
          }
        } else {
          failed.add(node.id)
          errors.push(result.error)
          artifacts.push(...result.partialArtifacts)
          warnings.push(...result.warnings)
        }
      }
    }

    const requiredFailures = graph.nodes.filter((node) => !node.optional && failed.has(node.id))
    const status = requiredFailures.length > 0 ? 'failed' : failed.size > 0 ? 'partial' : 'complete'
    await context.events.publish(createDomainEvent({
      type: status === 'failed' ? 'pipeline.failed' : 'pipeline.completed',
      projectId: context.projectId,
      runId: context.runId,
      traceId: context.traceId,
      schemaVersion: '1.0.0',
      payload: { graphId: graph.id, graphVersion: graph.version, status, errors },
    }))

    return {
      projectId: context.projectId,
      runId: context.runId,
      traceId: context.traceId,
      status,
      outputs,
      artifacts,
      warnings,
      errors,
    }
  }

  async #executeNode<TInitial>(
    node: PipelineNode<TInitial>,
    input: unknown,
    context: PipelineContext,
  ): Promise<ModuleResult<unknown>> {
    const startedAt = nowIso()
    const start = performance.now()
    const spanId = createId('span')
    let cacheHit = false
    let result: ModuleResult<unknown>

    try {
      const cacheKey = await node.cacheKey?.(input)
      const cached = cacheKey ? await context.cache.get<CachedNodeResult>(cacheKey) : undefined
      if (cached) {
        cacheHit = true
        result = cached.result
      } else {
        const childContext: PipelineContext = { ...context, parentSpanId: spanId }
        result = await node.execute(input, childContext)
        if (cacheKey && result.ok) await context.cache.set(cacheKey, { result })
      }
    } catch (error) {
      result = {
        ok: false,
        error: toPipelineError(error, node.descriptor, { stage: node.id }),
        partialArtifacts: [],
        warnings: [],
      }
    }

    const outputArtifacts = result.ok ? result.artifacts : result.partialArtifacts
    const observation: PipelineObservation = {
      observationId: createId('observation'),
      projectId: context.projectId,
      runId: context.runId,
      traceId: context.traceId,
      spanId,
      moduleId: node.descriptor.moduleId,
      operation: node.id,
      status: result.ok ? 'succeeded' : 'failed',
      startedAt,
      endedAt: nowIso(),
      producer: producerFromDescriptor(node.descriptor),
      inputArtifacts: this.#collectArtifactRefs(input),
      outputArtifacts,
      metrics: {
        totalMs: performance.now() - start,
        outputBytes: outputArtifacts.reduce((sum, artifact) => sum + artifact.byteSize, 0),
        cacheHit,
      },
      warnings: result.warnings,
    }
    if (context.parentSpanId !== undefined) observation.parentSpanId = context.parentSpanId
    if (!result.ok) observation.error = result.error
    await context.observations.record(observation)
    return result
  }

  async #recordSkipped<TInitial>(
    node: PipelineNode<TInitial>,
    error: PipelineError,
    context: PipelineContext,
  ): Promise<void> {
    const timestamp = nowIso()
    const observation: PipelineObservation = {
      observationId: createId('observation'),
      projectId: context.projectId,
      runId: context.runId,
      traceId: context.traceId,
      spanId: createId('span'),
      moduleId: node.descriptor.moduleId,
      operation: node.id,
      status: 'failed',
      startedAt: timestamp,
      endedAt: timestamp,
      producer: producerFromDescriptor(node.descriptor),
      inputArtifacts: [],
      outputArtifacts: [],
      metrics: { totalMs: 0, cacheHit: false },
      error,
      warnings: [],
    }
    if (context.parentSpanId !== undefined) observation.parentSpanId = context.parentSpanId
    await context.observations.record(observation)
  }

  #collectArtifactRefs(value: unknown): ArtifactRef[] {
    const found = new Map<UUID, ArtifactRef>()
    const visit = (entry: unknown) => {
      if (!entry || typeof entry !== 'object') return
      if (this.#isArtifactRef(entry)) {
        found.set(entry.artifactId, entry)
        return
      }
      if (Array.isArray(entry)) {
        entry.forEach(visit)
        return
      }
      Object.values(entry as Record<string, unknown>).forEach(visit)
    }
    visit(value)
    return [...found.values()]
  }

  #isArtifactRef(value: object): value is ArtifactRef {
    const candidate = value as Partial<ArtifactRef>
    return typeof candidate.artifactId === 'string'
      && typeof candidate.sha256 === 'string'
      && typeof candidate.uri === 'string'
  }

  #validateGraph<TInitial>(graph: PipelineGraph<TInitial>): void {
    const ids = new Set(graph.nodes.map((node) => node.id))
    if (ids.size !== graph.nodes.length) throw new Error('Pipeline node ids must be unique')
    for (const node of graph.nodes) {
      for (const dependency of node.dependsOn) {
        if (!ids.has(dependency)) throw new Error(`Unknown dependency ${dependency} for ${node.id}`)
      }
    }
    const visiting = new Set<string>()
    const visited = new Set<string>()
    const visit = (nodeId: string) => {
      if (visiting.has(nodeId)) throw new Error(`Pipeline graph contains a cycle at ${nodeId}`)
      if (visited.has(nodeId)) return
      visiting.add(nodeId)
      const node = graph.nodes.find((entry) => entry.id === nodeId)!
      node.dependsOn.forEach(visit)
      visiting.delete(nodeId)
      visited.add(nodeId)
    }
    graph.nodes.forEach((node) => visit(node.id))
  }
}
