import type { AnalysisBundle, PipelineObservation } from '../contracts/index.js'
import type { DomainEvent, DomainEventListener } from '../events/domainEventBus.js'
import type { AudioDecodeBackend } from '../modules/browserAudioDecoder.js'
import { PipelineOrchestrator } from '../pipeline/graph.js'
import type { LocalRepository } from '../ports/storage.js'
import { IndexedDbRepository } from '../storage/indexedDbRepository.js'
import { createId } from '../utils/id.js'
import { createPipelineContext } from './createRuntime.js'
import {
  createLocalFileAnalysisGraph,
  localFileBundleFromOutputs,
} from './localFileAnalysisGraph.js'

export interface AnalyzeBrowserFileOptions {
  projectId?: string
  repository?: LocalRepository
  decoder?: AudioDecodeBackend
  maxFileBytes?: number
  persistOriginal?: boolean
  allowRemoteProcessing?: boolean
  signal?: AbortSignal
  onEvent?: DomainEventListener
}

export interface AnalyzeBrowserFileResult {
  projectId: string
  runId: string
  traceId: string
  status: 'complete' | 'partial' | 'failed'
  bundle?: AnalysisBundle
  observations: PipelineObservation[]
  events: DomainEvent[]
  errors: import('../contracts/index.js').PipelineError[]
}

export async function analyzeBrowserFile(
  file: File,
  options: AnalyzeBrowserFileOptions = {},
): Promise<AnalyzeBrowserFileResult> {
  const repository = options.repository ?? new IndexedDbRepository()
  const projectId = options.projectId ?? createId('project')
  const contextOptions: Parameters<typeof createPipelineContext>[0] = {
    projectId,
    repository,
  }
  if (options.signal !== undefined) contextOptions.signal = options.signal
  const context = createPipelineContext(contextOptions)
  const events: DomainEvent[] = []
  context.events.subscribe('*', async (event) => {
    events.push(event)
    await options.onEvent?.(event)
  })
  const graphOptions: import('./localFileAnalysisGraph.js').LocalFileAnalysisGraphOptions = {}
  if (options.decoder !== undefined) graphOptions.decoder = options.decoder
  if (options.maxFileBytes !== undefined) graphOptions.maxFileBytes = options.maxFileBytes
  const fileInput: import('../modules/fileAudioIngest.js').FileAudioInput = {
    blob: file,
    fileName: file.name,
    lastModified: file.lastModified,
  }
  if (options.persistOriginal !== undefined) fileInput.persistOriginal = options.persistOriginal
  if (options.allowRemoteProcessing !== undefined) {
    fileInput.allowRemoteProcessing = options.allowRemoteProcessing
  }
  const result = await new PipelineOrchestrator().run(
    createLocalFileAnalysisGraph(graphOptions),
    fileInput,
    context,
  )
  const bundleOutput = localFileBundleFromOutputs(result.outputs)
  const output: AnalyzeBrowserFileResult = {
    projectId,
    runId: context.runId,
    traceId: context.traceId,
    status: result.status,
    observations: await repository.listByRun(context.runId),
    events,
    errors: result.errors,
  }
  if (bundleOutput !== undefined) output.bundle = bundleOutput.bundle
  return output
}
