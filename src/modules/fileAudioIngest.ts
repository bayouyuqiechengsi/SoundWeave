import type { ArtifactRef, AudioSource } from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import { createId, nowIso } from '../utils/id.js'

export interface FileAudioInput {
  blob: Blob
  fileName: string
  lastModified?: number
  persistOriginal?: boolean
  allowRemoteProcessing?: boolean
}

export interface FileAudioIngestOutput {
  source: AudioSource
  sourceArtifact: ArtifactRef
}

const SUPPORTED_EXTENSIONS = /\.(mp3|wav|wave|m4a|aac|ogg|flac)$/i

function containerFromName(fileName: string): string | undefined {
  return fileName.match(/\.([^.]+)$/)?.[1]?.toLowerCase()
}

export class FileAudioIngestModule implements PipelineModule<FileAudioInput, FileAudioIngestOutput> {
  readonly descriptor: ModuleDescriptor = {
    moduleId: 'file-audio-ingest',
    moduleVersion: '1.0.0',
    inputSchema: 'browser-file@1',
    outputSchema: 'audio-source@1',
    configHash: 'file-audio-ingest-v1',
    supportsStreaming: false,
  }

  constructor(readonly maxBytes = 250 * 1024 * 1024) {}

  async execute(input: FileAudioInput, context: PipelineContext): Promise<ModuleResult<FileAudioIngestOutput>> {
    try {
      if (!input.blob.size) throw new Error('Audio file is empty')
      if (input.blob.size > this.maxBytes) throw new Error(`Audio file exceeds ${this.maxBytes} bytes`)
      if (!input.blob.type.startsWith('audio/') && !SUPPORTED_EXTENSIONS.test(input.fileName)) {
        throw new Error('Unsupported audio file type')
      }
      const producer = producerFromDescriptor(this.descriptor)
      const original = await context.artifacts.putBlob({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'audio.original',
        schemaVersion: '1.0.0',
        mediaType: input.blob.type || 'application/octet-stream',
        producer,
      }, input.blob)
      const media: AudioSource['media'] = {
        fileName: input.fileName,
        fileSize: input.blob.size,
      }
      const container = containerFromName(input.fileName)
      if (container !== undefined) media.container = container
      const source: AudioSource = {
        sourceId: createId('source'),
        projectId: context.projectId,
        kind: 'file',
        createdAt: nowIso(),
        original,
        media,
        timeBase: { sampleRate: 0, originSeconds: 0, originSample: 0 },
        contentHash: original.sha256,
        privacy: {
          persistOriginal: input.persistOriginal ?? true,
          allowRemoteProcessing: input.allowRemoteProcessing ?? false,
        },
      }
      const sourceArtifact = await context.artifacts.putJson({
        projectId: context.projectId,
        runId: context.runId,
        kind: 'audio.source',
        schemaVersion: '1.0.0',
        mediaType: 'application/vnd.opc.audio-source+json',
        producer,
        inputs: [original],
      }, source)
      return {
        ok: true,
        value: { source, sourceArtifact },
        artifacts: [original, sourceArtifact],
        warnings: [],
      }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'INPUT_INVALID',
          code: 'AUDIO_FILE_INGEST_FAILED',
          stage: 'ingest-file',
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
