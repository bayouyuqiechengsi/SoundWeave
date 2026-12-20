import type { AudioSource } from '../contracts/index.js'
import type { BackgroundProfileInput, BackgroundProfileOutput } from '../modules/backgroundProfileBuilder.js'
import { BackgroundProfileBuilderModule } from '../modules/backgroundProfileBuilder.js'
import type { AnalysisBundleOutput } from '../modules/analysisBundle.js'
import { AnalysisBundleModule } from '../modules/analysisBundle.js'
import type { ScoreNormalizationInput, ScoreNormalizationOutput } from '../modules/scoreNormalizer.js'
import { ScoreNormalizerModule } from '../modules/scoreNormalizer.js'
import type { PipelineGraph } from '../pipeline/graph.js'
import { definePipelineNode } from '../pipeline/graph.js'

export interface AnalysisGraphInput {
  audioSource: AudioSource
  rawScore: ScoreNormalizationInput
  styleAnalysis: BackgroundProfileInput
}

export function createAnalysisGraph(): PipelineGraph<AnalysisGraphInput> {
  const score = new ScoreNormalizerModule()
  const background = new BackgroundProfileBuilderModule()
  const bundle = new AnalysisBundleModule()
  return {
    id: 'opc-analysis',
    version: '1.0.0',
    nodes: [
      definePipelineNode({
        id: 'normalize-score',
        module: score,
        optional: true,
        eventType: 'score.events.published',
        buildInput: (initial) => initial.rawScore,
      }),
      definePipelineNode({
        id: 'build-background-profile',
        module: background,
        optional: true,
        eventType: 'background.profile.published',
        buildInput: (initial) => initial.styleAnalysis,
      }),
      definePipelineNode({
        id: 'build-analysis-bundle',
        dependsOn: ['normalize-score', 'build-background-profile'],
        allowFailedDependencies: true,
        module: bundle,
        eventType: 'analysis.bundle.published',
        buildInput: (initial, outputs) => {
          const scoreOutput = outputs.get('normalize-score') as ScoreNormalizationOutput | undefined
          const backgroundOutput = outputs.get('build-background-profile') as BackgroundProfileOutput | undefined
          const input: import('../modules/analysisBundle.js').AnalysisBundleInput = {
            audioSource: initial.audioSource,
          }
          if (scoreOutput) input.score = scoreOutput.artifact
          if (backgroundOutput) input.backgroundProfile = backgroundOutput.artifact
          return input
        },
      }),
    ],
  }
}

export function analysisBundleFromOutputs(outputs: ReadonlyMap<string, unknown>): AnalysisBundleOutput | undefined {
  return outputs.get('build-analysis-bundle') as AnalysisBundleOutput | undefined
}
