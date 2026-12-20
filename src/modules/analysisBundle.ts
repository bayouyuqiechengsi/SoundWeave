import type { AnalysisBundle, AudioSource, ArtifactRef, QualityWarning } from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import { createId, nowIso } from '../utils/id.js'

export interface AnalysisBundleInput {
  audioSource: AudioSource
  score?: ArtifactRef
  backgroundProfile?: ArtifactRef
  stems?: Record<string, ArtifactRef>
  warnings?: QualityWarning[]
}

export interface AnalysisBundleOutput {
  bundle: AnalysisBundle
  artifact: ArtifactRef
}

export class AnalysisBundleModule implements PipelineModule<AnalysisBundleInput, AnalysisBundleOutput> {
  readonly descriptor: ModuleDescriptor = {
    moduleId: 'analysis-bundle-builder',
    moduleVersion: '1.0.0',
    inputSchema: 'analysis-components@1',
    outputSchema: 'analysis-bundle@1',
    configHash: 'analysis-bundle-default-v1',
    supportsStreaming: false,
  }

  async execute(
    input: AnalysisBundleInput,
    context: PipelineContext,
  ): Promise<ModuleResult<AnalysisBundleOutput>> {
    try {
      if (!input.score && !input.backgroundProfile) {
        throw new Error('No score or background profile was produced')
      }
      const missingOutputs = [
        ...(input.score ? [] : ['score']),
        ...(input.backgroundProfile ? [] : ['backgroundProfile']),
      ]
      const bundle: AnalysisBundle = {
        bundleId: createId('bundle'),
        projectId: context.projectId,
        runId: context.runId,
        schemaVersion: '1.0.0',
        createdAt: nowIso(),
        audioSource: input.audioSource,
        status: missingOutputs.length ? 'partial' : 'complete',
        missingOutputs,
        warnings: [...(input.warnings ?? [])],
      }
      if (input.score !== undefined) bundle.score = input.score
      if (input.backgroundProfile !== undefined) bundle.backgroundProfile = input.backgroundProfile
      if (input.stems !== undefined) bundle.stems = input.stems
      const artifact = await context.artifacts.putJson({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'analysis.bundle',
        schemaVersion: bundle.schemaVersion,
        mediaType: 'application/vnd.opc.analysis-bundle+json',
        producer: producerFromDescriptor(this.descriptor),
        inputs: [
          input.audioSource.original,
          input.score,
          input.backgroundProfile,
        ].filter((value): value is ArtifactRef => value !== undefined),
        warnings: bundle.warnings,
      }, bundle)
      return { ok: true, value: { bundle, artifact }, artifacts: [artifact], warnings: bundle.warnings }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'OUTPUT_INVALID',
          code: 'ANALYSIS_BUNDLE_BUILD_FAILED',
          stage: 'build-analysis-bundle',
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
