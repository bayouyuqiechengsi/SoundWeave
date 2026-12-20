import assert from 'node:assert/strict'
import test from 'node:test'
import type { AudioSource } from '../src/contracts/index.js'
import { createAnalysisGraph, analysisBundleFromOutputs } from '../src/runtime/analysisGraph.js'
import { createPipelineContext } from '../src/runtime/createRuntime.js'
import { PipelineOrchestrator } from '../src/pipeline/graph.js'
import { InMemoryRepository } from '../src/storage/inMemoryRepository.js'

async function fixture() {
  const repository = new InMemoryRepository()
  const projectId = 'project_test'
  const context = createPipelineContext({ projectId, repository, runId: 'run_test', traceId: 'trace_test' })
  const original = await repository.putBlob({
    projectId,
    runId: context.runId,
    kind: 'audio.original',
    schemaVersion: '1.0.0',
    mediaType: 'audio/wav',
    producer: { moduleId: 'test', moduleVersion: '1', configHash: 'test' },
  }, new Blob(['audio']))
  const audioSource: AudioSource = {
    sourceId: 'source_test',
    projectId,
    kind: 'file',
    createdAt: new Date().toISOString(),
    original,
    media: { durationSeconds: 8, sampleRate: 48_000, channels: 2, fileName: 'test.wav' },
    timeBase: { sampleRate: 48_000, originSeconds: 0, originSample: 0 },
    contentHash: original.sha256,
    privacy: { persistOriginal: true, allowRemoteProcessing: false },
  }
  return { repository, context, audioSource }
}

test('runs score and background branches, publishes a bundle, and records every module', async () => {
  const { repository, context, audioSource } = await fixture()
  const events: string[] = []
  context.events.subscribe('*', (event) => { events.push(event.type) })
  const result = await new PipelineOrchestrator().run(createAnalysisGraph(), {
    audioSource,
    rawScore: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      timeBase: audioSource.timeBase,
      tempo: { bpm: 92, confidence: 0.86 },
      tracks: [{
        name: 'Lead',
        role: 'lead',
        instrumentName: 'vocal',
        instrumentConfidence: 0.8,
        events: [
          { startSeconds: 0.5, durationSeconds: 0.7, midi: 64, velocity: 0.8, confidence: 0.9 },
          { startSeconds: 1.4, durationSeconds: 0.6, midi: 67, velocity: 0.75, confidence: 0.82 },
        ],
      }],
    },
    styleAnalysis: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      bpm: { value: 92, confidence: 0.86 },
      genres: [{ value: 'ambient-electronic', confidence: 0.82 }],
      moods: [{ value: 'dreamy', confidence: 0.8 }],
      globalEnergy: 0.42,
    },
  }, context)

  assert.equal(result.status, 'complete')
  const bundleOutput = analysisBundleFromOutputs(result.outputs)
  if (!bundleOutput) throw new Error('Expected analysis bundle output')
  assert.equal(bundleOutput.bundle.status, 'complete')
  assert.ok(bundleOutput.bundle.score)
  assert.ok(bundleOutput.bundle.backgroundProfile)
  assert.equal((await repository.listByRun(context.runId)).length, 3)
  assert.deepEqual(events, [
    'score.events.published',
    'background.profile.published',
    'analysis.bundle.published',
    'pipeline.completed',
  ])
})

test('drops invalid notes as quality warnings without failing the whole run', async () => {
  const { context, audioSource } = await fixture()
  const result = await new PipelineOrchestrator().run(createAnalysisGraph(), {
    audioSource,
    rawScore: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      timeBase: audioSource.timeBase,
      tracks: [{
        name: 'Lead',
        role: 'lead',
        events: [{ startSeconds: 1, durationSeconds: 1, midi: 300 }],
      }],
    },
    styleAnalysis: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      genres: [],
      moods: [],
      globalEnergy: 0.5,
    },
  }, context)

  assert.equal(result.status, 'complete')
  assert.ok(result.warnings.some((warning) => warning.code === 'PITCH_OUT_OF_RANGE'))
})

test('publishes a partial bundle when score normalization fails but background analysis succeeds', async () => {
  const { repository, context, audioSource } = await fixture()
  const result = await new PipelineOrchestrator().run(createAnalysisGraph(), {
    audioSource,
    rawScore: {
      sourceId: audioSource.sourceId,
      durationSeconds: 0,
      timeBase: audioSource.timeBase,
      tracks: [],
    },
    styleAnalysis: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      genres: [{ value: 'ambient', confidence: 0.8 }],
      moods: [{ value: 'calm', confidence: 0.85 }],
      globalEnergy: 0.3,
    },
  }, context)

  assert.equal(result.status, 'partial')
  const bundleOutput = analysisBundleFromOutputs(result.outputs)
  if (!bundleOutput) throw new Error('Expected a partial analysis bundle')
  assert.equal(bundleOutput.bundle.status, 'partial')
  assert.deepEqual(bundleOutput.bundle.missingOutputs, ['score'])
  assert.equal((await repository.listByRun(context.runId)).length, 3)
  assert.equal(result.errors[0]?.code, 'SCORE_NORMALIZATION_FAILED')
})

test('fails the run and records every stage when neither analysis branch produces output', async () => {
  const { repository, context, audioSource } = await fixture()
  const result = await new PipelineOrchestrator().run(createAnalysisGraph(), {
    audioSource,
    rawScore: {
      sourceId: audioSource.sourceId,
      durationSeconds: 0,
      timeBase: audioSource.timeBase,
      tracks: [],
    },
    styleAnalysis: {
      sourceId: audioSource.sourceId,
      durationSeconds: 0,
      genres: [],
      moods: [],
      globalEnergy: 0,
    },
  }, context)

  assert.equal(result.status, 'failed')
  assert.equal(result.errors.length, 3)
  const observations = await repository.listByRun(context.runId)
  assert.equal(observations.length, 3)
  assert.ok(observations.every((observation) => observation.status === 'failed'))
})

test('isolates and records downstream consumer failures', async () => {
  const { repository, context, audioSource } = await fixture()
  context.events.subscribe('score.events.published', () => {
    throw new Error('renderer crashed')
  })
  const result = await new PipelineOrchestrator().run(createAnalysisGraph(), {
    audioSource,
    rawScore: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      timeBase: audioSource.timeBase,
      tracks: [],
    },
    styleAnalysis: {
      sourceId: audioSource.sourceId,
      durationSeconds: 8,
      genres: [],
      moods: [],
      globalEnergy: 0.3,
    },
  }, context)

  assert.equal(result.status, 'complete')
  const observations = await repository.listByRun(context.runId)
  const consumerFailure = observations.find((observation) => (
    observation.error?.code === 'DOWNSTREAM_CONSUMER_FAILED'
  ))
  assert.ok(consumerFailure)
  assert.equal(consumerFailure.operation, 'deliver:score.events.published')
})
