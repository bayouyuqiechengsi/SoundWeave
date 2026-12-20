import type {
  ArtifactRef,
  AudioFeatureFrame,
  AudioFeatureSummary,
} from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import { createId } from '../utils/id.js'
import type { BrowserAudioDecoderOutput } from './browserAudioDecoder.js'

export interface LocalFeatureExtractorOutput {
  summary: AudioFeatureSummary
  artifact: ArtifactRef
  frames: AudioFeatureFrame[]
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function mixFrame(channels: readonly Float32Array[], offset: number, size: number): Float32Array {
  const output = new Float32Array(size)
  for (const channel of channels) {
    for (let index = 0; index < size; index += 1) {
      output[index] = (output[index] ?? 0) + (channel[offset + index] ?? 0) / channels.length
    }
  }
  return output
}

function analyzeFrame(frame: Float32Array, startSeconds: number): AudioFeatureFrame {
  let sumSquares = 0
  let peak = 0
  let crossings = 0
  for (let index = 0; index < frame.length; index += 1) {
    const value = frame[index] ?? 0
    sumSquares += value * value
    peak = Math.max(peak, Math.abs(value))
    if (index > 0) {
      const previous = frame[index - 1] ?? 0
      if ((previous <= 0 && value > 0) || (previous >= 0 && value < 0)) crossings += 1
    }
  }
  return {
    startSeconds,
    rms: Math.sqrt(sumSquares / Math.max(1, frame.length)),
    peak,
    zeroCrossingRate: crossings / Math.max(1, frame.length - 1),
  }
}

function estimateBpm(onsets: readonly number[]): AudioFeatureSummary['estimatedBpm'] {
  if (onsets.length < 3) return undefined
  const intervals = onsets.slice(1)
    .map((onset, index) => onset - onsets[index]!)
    .filter((interval) => interval >= 0.2 && interval <= 2)
    .sort((left, right) => left - right)
  if (!intervals.length) return undefined
  const median = intervals[Math.floor(intervals.length / 2)]!
  let bpm = 60 / median
  while (bpm < 60) bpm *= 2
  while (bpm > 180) bpm /= 2
  return { value: Math.round(bpm * 10) / 10, confidence: clamp01(intervals.length / 12) * 0.55 }
}

export class LocalFeatureExtractorModule
implements PipelineModule<BrowserAudioDecoderOutput, LocalFeatureExtractorOutput> {
  readonly descriptor: ModuleDescriptor

  constructor(readonly frameSize = 2048, readonly hopSize = 1024) {
    this.descriptor = {
      moduleId: 'local-feature-extractor',
      moduleVersion: '1.0.0',
      inputSchema: 'decoded-pcm-f32@1',
      outputSchema: 'audio-feature-summary@1',
      configHash: `frame-${frameSize}-hop-${hopSize}`,
      supportsStreaming: true,
    }
  }

  async execute(
    input: BrowserAudioDecoderOutput,
    context: PipelineContext,
  ): Promise<ModuleResult<LocalFeatureExtractorOutput>> {
    try {
      const frames: AudioFeatureFrame[] = []
      const onsets: number[] = []
      let previousRms = 0
      let lastOnset = Number.NEGATIVE_INFINITY
      const length = input.decoded.channels[0]!.length
      for (let offset = 0; offset + this.frameSize <= length; offset += this.hopSize) {
        const frame = analyzeFrame(
          mixFrame(input.decoded.channels, offset, this.frameSize),
          offset / input.decoded.sampleRate,
        )
        frames.push(frame)
        const threshold = Math.max(0.012, previousRms * 1.32)
        if (frame.rms >= threshold && frame.startSeconds - lastOnset >= 0.08) {
          onsets.push(frame.startSeconds)
          lastOnset = frame.startSeconds
        }
        previousRms = frame.rms
      }
      const meanRms = frames.length
        ? frames.reduce((sum, frame) => sum + frame.rms, 0) / frames.length
        : 0
      const meanZcr = frames.length
        ? frames.reduce((sum, frame) => sum + frame.zeroCrossingRate, 0) / frames.length
        : 0
      const peak = frames.reduce((maximum, frame) => Math.max(maximum, frame.peak), 0)
      const energy = clamp01(meanRms * 4)
      const onsetDensity = onsets.length / Math.max(0.001, input.decoded.durationSeconds)
      const styleValue = energy < 0.28 && onsetDensity < 1.5
        ? 'ambient'
        : onsetDensity > 2.5
          ? 'rhythmic'
          : 'organic'
      const moodValue = energy > 0.62 ? 'energetic' : energy < 0.3 ? 'calm' : 'balanced'
      const producer = producerFromDescriptor(this.descriptor)
      const estimatedBpm = estimateBpm(onsets)
      const summary: AudioFeatureSummary = {
        featureId: createId('feature'),
        sourceId: input.source.sourceId,
        schemaVersion: '1.0.0',
        producer,
        durationSeconds: input.decoded.durationSeconds,
        frameSize: this.frameSize,
        hopSize: this.hopSize,
        sampleRate: input.decoded.sampleRate,
        frameCount: frames.length,
        meanRms,
        peak,
        meanZeroCrossingRate: meanZcr,
        onsetTimesSeconds: onsets,
        onsetDensityPerSecond: onsetDensity,
        styleHints: [{ value: styleValue, confidence: 0.3, source: 'local-heuristic-fallback' }],
        moodHints: [{ value: moodValue, confidence: 0.32, source: 'local-heuristic-fallback' }],
        analysisMode: 'local-heuristic-fallback',
      }
      if (estimatedBpm !== undefined) summary.estimatedBpm = estimatedBpm
      const artifact = await context.artifacts.putJson({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'features.summary',
        schemaVersion: summary.schemaVersion,
        mediaType: 'application/vnd.opc.audio-feature-summary+json',
        producer,
        inputs: [input.decodedArtifact, input.sourceArtifact],
      }, summary)
      return { ok: true, value: { summary, artifact, frames }, artifacts: [artifact], warnings: [] }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'INFERENCE_FAILED',
          code: 'LOCAL_FEATURE_EXTRACTION_FAILED',
          stage: 'extract-local-features',
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
