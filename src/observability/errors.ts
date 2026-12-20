import type { ArtifactRef, ErrorCategory, PipelineError } from '../contracts/index.js'
import type { ModuleDescriptor } from '../ports/pipeline.js'
import { createId } from '../utils/id.js'

export interface ErrorConversionOptions {
  category?: ErrorCategory
  code?: string
  stage?: string
  retryable?: boolean
  recoverable?: boolean
  retryCount?: number
  inputs?: ArtifactRef[]
}

export function toPipelineError(
  error: unknown,
  descriptor: ModuleDescriptor,
  options: ErrorConversionOptions = {},
): PipelineError {
  const message = error instanceof Error ? error.message : String(error)
  const pipelineError: PipelineError = {
    errorId: createId('error'),
    category: options.category ?? 'UNKNOWN',
    code: options.code ?? 'MODULE_EXECUTION_FAILED',
    message,
    moduleId: descriptor.moduleId,
    stage: options.stage ?? descriptor.moduleId,
    recoverable: options.recoverable ?? false,
    retryable: options.retryable ?? false,
    retryCount: options.retryCount ?? 0,
    inputArtifacts: [...(options.inputs ?? [])],
  }
  if (descriptor.modelId !== undefined) pipelineError.modelId = descriptor.modelId
  if (descriptor.modelVersion !== undefined) pipelineError.modelVersion = descriptor.modelVersion
  if (error instanceof Error && error.stack !== undefined) pipelineError.stack = error.stack
  return pipelineError
}
