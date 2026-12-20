import type { ArtifactRef, MusicalRole, QualityWarning } from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import type { BrowserAudioDecoderOutput } from './browserAudioDecoder.js'
import type { RawNoteEvent, RawScoreTrack, ScoreNormalizationInput } from './scoreNormalizer.js'
import type { LocalFeatureExtractorOutput } from './localFeatureExtractor.js'

export interface HeuristicScoreInput {
  audio: BrowserAudioDecoderOutput
  features: LocalFeatureExtractorOutput
}

export interface HeuristicScoreOutput {
  normalizationInput: ScoreNormalizationInput
  artifact: ArtifactRef
  analysisMode: 'local-heuristic-fallback'
}

function mixWindow(channels: readonly Float32Array[], offset: number, size: number): Float32Array {
  const output = new Float32Array(size)
  for (const channel of channels) {
    for (let index = 0; index < size; index += 1) {
      output[index] = (output[index] ?? 0) + (channel[offset + index] ?? 0) / channels.length
    }
  }
  return output
}

function estimateFrequency(frame: Float32Array, sampleRate: number): { frequencyHz: number; zcr: number } {
  let crossings = 0
  for (let index = 1; index < frame.length; index += 1) {
    const previous = frame[index - 1] ?? 0
    const current = frame[index] ?? 0
    if ((previous <= 0 && current > 0) || (previous >= 0 && current < 0)) crossings += 1
  }
  const zcr = crossings / Math.max(1, frame.length - 1)
  return { frequencyHz: crossings * sampleRate / (2 * frame.length), zcr }
}

function roleFor(frequencyHz: number, zcr: number): MusicalRole {
  if (zcr > 0.22) return 'percussion'
  if (frequencyHz < 180) return 'bass'
  if (frequencyHz > 1_600) return 'texture'
  return 'lead'
}

export class HeuristicScoreTranscriberModule
implements PipelineModule<HeuristicScoreInput, HeuristicScoreOutput> {
  readonly descriptor: ModuleDescriptor = {
    moduleId: 'heuristic-score-transcriber',
    moduleVersion: '1.0.0',
    inputSchema: 'decoded-pcm-plus-features@1',
    outputSchema: 'raw-score@1',
    configHash: 'zero-crossing-onset-fallback-v1',
    modelId: 'none-local-heuristic',
    modelVersion: '1.0.0',
    supportsStreaming: false,
  }

  async execute(
    input: HeuristicScoreInput,
    context: PipelineContext,
  ): Promise<ModuleResult<HeuristicScoreOutput>> {
    try {
      const sampleRate = input.audio.decoded.sampleRate
      const windowSize = Math.min(4096, input.audio.decoded.channels[0]!.length)
      const grouped = new Map<MusicalRole, RawNoteEvent[]>()
      const warnings: QualityWarning[] = [{
        code: 'HEURISTIC_TRANSCRIPTION',
        severity: 'info',
        message: 'This score is a low-confidence local fallback and is not instrument separation.',
        moduleId: this.descriptor.moduleId,
        confidence: 0.35,
      }]
      const onsets = input.features.summary.onsetTimesSeconds
      const usableOnsets = onsets.length ? onsets : [0]
      for (let index = 0; index < usableOnsets.length; index += 1) {
        const startSeconds = usableOnsets[index]!
        const nextSeconds = usableOnsets[index + 1] ?? input.audio.decoded.durationSeconds
        const offset = Math.min(
          input.audio.decoded.channels[0]!.length - windowSize,
          Math.max(0, Math.round(startSeconds * sampleRate)),
        )
        const estimate = estimateFrequency(
          mixWindow(input.audio.decoded.channels, offset, windowSize),
          sampleRate,
        )
        const frequencyHz = Math.min(4_000, Math.max(40, estimate.frequencyHz || 220))
        const midi = Math.round(69 + 12 * Math.log2(frequencyHz / 440))
        const role = roleFor(frequencyHz, estimate.zcr)
        const events = grouped.get(role) ?? []
        events.push({
          startSeconds,
          endSeconds: Math.min(
            input.audio.decoded.durationSeconds,
            Math.max(startSeconds + 0.08, nextSeconds),
          ),
          midi: Math.min(127, Math.max(0, midi)),
          frequencyHz,
          velocity: Math.min(1, 0.3 + input.features.summary.meanRms * 3),
          confidence: role === 'percussion' ? 0.3 : 0.38,
          type: role === 'percussion' ? 'drum_hit' : 'note',
        })
        grouped.set(role, events)
      }
      const tracks: RawScoreTrack[] = [...grouped.entries()].map(([role, events]) => ({
        name: `Fallback ${role}`,
        role,
        instrumentName: role,
        instrumentConfidence: 0.25,
        events,
      }))
      const producer = producerFromDescriptor(this.descriptor)
      const rawPayload = {
        schemaVersion: '1.0.0',
        sourceId: input.audio.source.sourceId,
        analysisMode: 'local-heuristic-fallback' as const,
        producer,
        tracks,
      }
      const artifact = await context.artifacts.putJson({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'score.raw',
        schemaVersion: '1.0.0',
        mediaType: 'application/vnd.opc.raw-score+json',
        producer,
        inputs: [input.audio.decodedArtifact, input.features.artifact],
        warnings,
      }, rawPayload)
      const normalizationInput: ScoreNormalizationInput = {
        sourceId: input.audio.source.sourceId,
        inputArtifacts: [artifact],
        durationSeconds: input.audio.decoded.durationSeconds,
        timeBase: input.audio.source.timeBase,
        tracks,
      }
      if (input.features.summary.estimatedBpm) {
        normalizationInput.tempo = {
          bpm: input.features.summary.estimatedBpm.value,
          confidence: input.features.summary.estimatedBpm.confidence,
        }
      }
      return {
        ok: true,
        value: { normalizationInput, artifact, analysisMode: 'local-heuristic-fallback' },
        artifacts: [artifact],
        warnings,
      }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'INFERENCE_FAILED',
          code: 'HEURISTIC_TRANSCRIPTION_FAILED',
          stage: 'transcribe-local-fallback',
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
