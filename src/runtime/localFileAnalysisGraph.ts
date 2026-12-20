import type { BackgroundProfileInput, BackgroundProfileOutput } from '../modules/backgroundProfileBuilder.js'
import { BackgroundProfileBuilderModule } from '../modules/backgroundProfileBuilder.js'
import type { AnalysisBundleInput, AnalysisBundleOutput } from '../modules/analysisBundle.js'
import { AnalysisBundleModule } from '../modules/analysisBundle.js'
import type { AudioDecodeBackend, BrowserAudioDecoderOutput } from '../modules/browserAudioDecoder.js'
import { BrowserAudioDecoderModule } from '../modules/browserAudioDecoder.js'
import type { FileAudioIngestOutput, FileAudioInput } from '../modules/fileAudioIngest.js'
import { FileAudioIngestModule } from '../modules/fileAudioIngest.js'
import type { HeuristicScoreOutput } from '../modules/heuristicScoreTranscriber.js'
import { HeuristicScoreTranscriberModule } from '../modules/heuristicScoreTranscriber.js'
import type { LocalFeatureExtractorOutput } from '../modules/localFeatureExtractor.js'
import { LocalFeatureExtractorModule } from '../modules/localFeatureExtractor.js'
import type { ScoreNormalizationOutput } from '../modules/scoreNormalizer.js'
import { ScoreNormalizerModule } from '../modules/scoreNormalizer.js'
import { definePipelineNode } from '../pipeline/graph.js'
import type { PipelineGraph } from '../pipeline/graph.js'

export interface LocalFileAnalysisGraphOptions {
  decoder?: AudioDecodeBackend
  maxFileBytes?: number
}

export function createLocalFileAnalysisGraph(
  options: LocalFileAnalysisGraphOptions = {},
): PipelineGraph<FileAudioInput> {
  const ingest = new FileAudioIngestModule(options.maxFileBytes)
  const decode = new BrowserAudioDecoderModule(options.decoder)
  const features = new LocalFeatureExtractorModule()
  const transcriber = new HeuristicScoreTranscriberModule()
  const normalize = new ScoreNormalizerModule()
  const background = new BackgroundProfileBuilderModule()
  const bundle = new AnalysisBundleModule()

  return {
    id: 'opc-local-file-analysis',
    version: '1.0.0',
    nodes: [
      definePipelineNode({
        id: 'ingest-file',
        module: ingest,
        eventType: 'audio.source.created',
        buildInput: (initial) => initial,
      }),
      definePipelineNode({
        id: 'decode-audio',
        dependsOn: ['ingest-file'],
        module: decode,
        eventType: 'audio.decoded',
        buildInput: (_, outputs) => outputs.get('ingest-file') as FileAudioIngestOutput,
      }),
      definePipelineNode({
        id: 'extract-local-features',
        dependsOn: ['decode-audio'],
        optional: true,
        module: features,
        buildInput: (_, outputs) => outputs.get('decode-audio') as BrowserAudioDecoderOutput,
      }),
      definePipelineNode({
        id: 'transcribe-local-fallback',
        dependsOn: ['decode-audio', 'extract-local-features'],
        optional: true,
        module: transcriber,
        eventType: 'score.raw.published',
        buildInput: (_, outputs) => ({
          audio: outputs.get('decode-audio') as BrowserAudioDecoderOutput,
          features: outputs.get('extract-local-features') as LocalFeatureExtractorOutput,
        }),
      }),
      definePipelineNode({
        id: 'normalize-score',
        dependsOn: ['transcribe-local-fallback'],
        optional: true,
        module: normalize,
        eventType: 'score.events.published',
        buildInput: (_, outputs) => (
          outputs.get('transcribe-local-fallback') as HeuristicScoreOutput
        ).normalizationInput,
      }),
      definePipelineNode({
        id: 'build-background-profile',
        dependsOn: ['extract-local-features'],
        optional: true,
        module: background,
        eventType: 'background.profile.published',
        buildInput: (_, outputs) => {
          const featureOutput = outputs.get('extract-local-features') as LocalFeatureExtractorOutput
          const summary = featureOutput.summary
          const input: BackgroundProfileInput = {
            sourceId: summary.sourceId,
            inputArtifacts: [featureOutput.artifact],
            durationSeconds: summary.durationSeconds,
            genres: summary.styleHints,
            moods: summary.moodHints,
            globalEnergy: Math.min(1, summary.meanRms * 4),
          }
          if (summary.estimatedBpm) input.bpm = summary.estimatedBpm
          return input
        },
      }),
      definePipelineNode({
        id: 'build-analysis-bundle',
        dependsOn: ['decode-audio', 'normalize-score', 'build-background-profile'],
        allowFailedDependencies: ['normalize-score', 'build-background-profile'],
        module: bundle,
        eventType: 'analysis.bundle.published',
        buildInput: (_, outputs) => {
          const audio = outputs.get('decode-audio') as BrowserAudioDecoderOutput
          const score = outputs.get('normalize-score') as ScoreNormalizationOutput | undefined
          const profile = outputs.get('build-background-profile') as BackgroundProfileOutput | undefined
          const input: AnalysisBundleInput = { audioSource: audio.source }
          if (score) input.score = score.artifact
          if (profile) input.backgroundProfile = profile.artifact
          return input
        },
      }),
    ],
  }
}

export function localFileBundleFromOutputs(
  outputs: ReadonlyMap<string, unknown>,
): AnalysisBundleOutput | undefined {
  return outputs.get('build-analysis-bundle') as AnalysisBundleOutput | undefined
}
