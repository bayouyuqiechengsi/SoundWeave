import assert from 'node:assert/strict'
import test from 'node:test'
import { decodePlanarPcmF32, encodePlanarPcmF32 } from '../src/adapters/audio/pcmContainer.js'
import type { AudioDecodeBackend, DecodedAudioData } from '../src/modules/browserAudioDecoder.js'
import { PipelineOrchestrator } from '../src/pipeline/graph.js'
import { createPipelineContext } from '../src/runtime/createRuntime.js'
import { analyzeBrowserFile } from '../src/runtime/analyzeBrowserFile.js'
import {
  createLocalFileAnalysisGraph,
  localFileBundleFromOutputs,
} from '../src/runtime/localFileAnalysisGraph.js'
import { InMemoryRepository } from '../src/storage/inMemoryRepository.js'

function syntheticAudio(sampleRate = 8_000, durationSeconds = 2): DecodedAudioData {
  const length = sampleRate * durationSeconds
  const channel = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    const time = index / sampleRate
    const pulse = time % 0.5 < 0.12 ? 1 : 0.08
    channel[index] = Math.sin(2 * Math.PI * 220 * time) * pulse * 0.7
  }
  return { sampleRate, durationSeconds, channels: [channel] }
}

class SyntheticDecoder implements AudioDecodeBackend {
  constructor(readonly output: DecodedAudioData) {}
  async decode(): Promise<DecodedAudioData> {
    return this.output
  }
}

test('encodes and decodes the portable float32 PCM container', () => {
  const input = syntheticAudio(8_000, 0.25)
  const encoded = encodePlanarPcmF32(input)
  const decoded = decodePlanarPcmF32(encoded)
  assert.equal(decoded.sampleRate, input.sampleRate)
  assert.equal(decoded.channels.length, 1)
  assert.equal(decoded.channels[0]?.length, input.channels[0]?.length)
  assert.ok(Math.abs((decoded.channels[0]?.[123] ?? 0) - (input.channels[0]?.[123] ?? 0)) < 1e-6)
})

test('runs a local uploaded file through decode, features, fallback score, profile and bundle', async () => {
  const repository = new InMemoryRepository()
  const context = createPipelineContext({
    projectId: 'project_local_audio',
    runId: 'run_local_audio',
    traceId: 'trace_local_audio',
    repository,
  })
  const graph = createLocalFileAnalysisGraph({ decoder: new SyntheticDecoder(syntheticAudio()) })
  const result = await new PipelineOrchestrator().run(graph, {
    blob: new Blob(['encoded-audio'], { type: 'audio/wav' }),
    fileName: 'synthetic.wav',
    allowRemoteProcessing: false,
  }, context)

  assert.equal(result.status, 'complete')
  const bundleOutput = localFileBundleFromOutputs(result.outputs)
  if (!bundleOutput) throw new Error('Expected local file analysis bundle')
  assert.equal(bundleOutput.bundle.status, 'complete')

  const scoreOutput = result.outputs.get('normalize-score') as {
    score: { quality: { noteCount: number } }
  }
  assert.ok(scoreOutput.score.quality.noteCount > 0)

  const profileOutput = result.outputs.get('build-background-profile') as {
    profile: { genres: Array<{ source?: string }> }
  }
  assert.equal(profileOutput.profile.genres[0]?.source, 'local-heuristic-fallback')
  assert.equal((await repository.listByRun(context.runId)).length, 7)
  assert.equal((await repository.listEnvelopesByRun(context.runId)).length, 9)
})

test('rejects unsupported uploaded files and records the failure', async () => {
  const repository = new InMemoryRepository()
  const context = createPipelineContext({
    projectId: 'project_bad_file',
    runId: 'run_bad_file',
    traceId: 'trace_bad_file',
    repository,
  })
  const result = await new PipelineOrchestrator().run(
    createLocalFileAnalysisGraph({ decoder: new SyntheticDecoder(syntheticAudio()) }),
    { blob: new Blob(['not audio'], { type: 'text/plain' }), fileName: 'notes.txt' },
    context,
  )

  assert.equal(result.status, 'failed')
  assert.equal(result.errors[0]?.code, 'AUDIO_FILE_INGEST_FAILED')
  assert.ok((await repository.listByRun(context.runId)).length >= 1)
})

test('exposes the complete local workflow through the browser file API', async () => {
  const repository = new InMemoryRepository()
  const file = new File(['encoded-audio'], 'upload.wav', { type: 'audio/wav' })
  const progress: string[] = []
  const result = await analyzeBrowserFile(file, {
    projectId: 'project_browser_api',
    repository,
    decoder: new SyntheticDecoder(syntheticAudio()),
    onEvent: (event) => { progress.push(event.type) },
  })

  assert.equal(result.status, 'complete')
  assert.ok(result.bundle)
  assert.equal(result.observations.length, 7)
  assert.ok(progress.includes('audio.decoded'))
  assert.ok(progress.includes('analysis.bundle.published'))
})
