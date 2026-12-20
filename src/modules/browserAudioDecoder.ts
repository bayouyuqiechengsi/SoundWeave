import type { ArtifactRef, AudioSource } from '../contracts/index.js'
import { encodePlanarPcmF32 } from '../adapters/audio/pcmContainer.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import type { FileAudioIngestOutput } from './fileAudioIngest.js'

export interface DecodedAudioData {
  sampleRate: number
  durationSeconds: number
  channels: Float32Array[]
}

export interface AudioDecodeBackend {
  decode(encoded: ArrayBuffer): Promise<DecodedAudioData>
}

export class WebAudioDecodeBackend implements AudioDecodeBackend {
  async decode(encoded: ArrayBuffer): Promise<DecodedAudioData> {
    const audioGlobal = globalThis as typeof globalThis & {
      webkitAudioContext?: typeof AudioContext
    }
    const AudioContextConstructor = audioGlobal.AudioContext ?? audioGlobal.webkitAudioContext
    if (!AudioContextConstructor) throw new Error('Web Audio API is unavailable')
    const audioContext = new AudioContextConstructor()
    try {
      const buffer = await audioContext.decodeAudioData(encoded.slice(0))
      return {
        sampleRate: buffer.sampleRate,
        durationSeconds: buffer.duration,
        channels: Array.from(
          { length: buffer.numberOfChannels },
          (_, index) => new Float32Array(buffer.getChannelData(index)),
        ),
      }
    } finally {
      await audioContext.close()
    }
  }
}

export interface BrowserAudioDecoderOutput {
  source: AudioSource
  sourceArtifact: ArtifactRef
  decodedArtifact: ArtifactRef
  decoded: DecodedAudioData
}

export class BrowserAudioDecoderModule
implements PipelineModule<FileAudioIngestOutput, BrowserAudioDecoderOutput> {
  readonly descriptor: ModuleDescriptor = {
    moduleId: 'browser-audio-decoder',
    moduleVersion: '1.0.0',
    inputSchema: 'audio-source@1',
    outputSchema: 'decoded-pcm-f32@1',
    configHash: 'browser-audio-decoder-opcm-v1',
    supportsStreaming: false,
  }

  constructor(readonly backend: AudioDecodeBackend = new WebAudioDecodeBackend()) {}

  async execute(
    input: FileAudioIngestOutput,
    context: PipelineContext,
  ): Promise<ModuleResult<BrowserAudioDecoderOutput>> {
    try {
      const encoded = await (await context.artifacts.getBlob(input.source.original)).arrayBuffer()
      const decoded = await this.backend.decode(encoded)
      if (!Number.isInteger(decoded.sampleRate) || decoded.sampleRate <= 0) {
        throw new Error('Decoder returned an invalid sample rate')
      }
      if (!decoded.channels.length || decoded.channels.some((channel) => !channel.length)) {
        throw new Error('Decoder returned empty audio channels')
      }
      const frameCount = decoded.channels[0]!.length
      if (decoded.channels.some((channel) => channel.length !== frameCount)) {
        throw new Error('Decoder returned channels with different lengths')
      }
      const durationSeconds = frameCount / decoded.sampleRate
      const normalized: DecodedAudioData = { ...decoded, durationSeconds }
      const producer = producerFromDescriptor(this.descriptor)
      const pcm = encodePlanarPcmF32(normalized)
      const decodedArtifact = await context.artifacts.putBlob({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'audio.decoded',
        schemaVersion: '1.0.0',
        mediaType: 'application/vnd.opc.pcm-f32',
        producer,
        inputs: [input.source.original, input.sourceArtifact],
      }, new Blob([pcm], { type: 'application/vnd.opc.pcm-f32' }))
      const source: AudioSource = {
        ...input.source,
        decoded: decodedArtifact,
        media: {
          ...input.source.media,
          durationSeconds,
          sampleRate: decoded.sampleRate,
          channels: decoded.channels.length,
        },
        timeBase: {
          sampleRate: decoded.sampleRate,
          originSeconds: 0,
          originSample: 0,
        },
      }
      const sourceArtifact = await context.artifacts.putJson({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'audio.source',
        schemaVersion: '1.1.0',
        mediaType: 'application/vnd.opc.audio-source+json',
        producer,
        inputs: [input.sourceArtifact, decodedArtifact],
      }, source)
      return {
        ok: true,
        value: { source, sourceArtifact, decodedArtifact, decoded: normalized },
        artifacts: [decodedArtifact, sourceArtifact],
        warnings: [],
      }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'DECODE_FAILED',
          code: 'AUDIO_DECODE_FAILED',
          stage: 'decode-audio',
          retryable: false,
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
