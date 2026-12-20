import assert from 'node:assert/strict'
import test from 'node:test'
import { ClockSyncMonitor } from '../src/clock/clockSyncMonitor.js'
import { createPipelineContext } from '../src/runtime/createRuntime.js'
import { InMemoryRepository } from '../src/storage/inMemoryRepository.js'

test('records clock drift only after the warning threshold', async () => {
  const repository = new InMemoryRepository()
  const context = createPipelineContext({
    projectId: 'project_clock',
    repository,
    runId: 'run_clock',
    traceId: 'trace_clock',
  })
  const monitor = new ClockSyncMonitor(context)
  const normal = await monitor.sample({
    audioTimeSeconds: 1,
    renderTimeSeconds: 1.01,
    playbackRate: 1,
    frameIndex: 60,
    droppedFrames: 0,
    audioContextState: 'running',
  })
  assert.equal(normal, undefined)

  const drift = await monitor.sample({
    audioTimeSeconds: 2,
    renderTimeSeconds: 2.08,
    playbackRate: 1,
    frameIndex: 120,
    droppedFrames: 2,
    audioContextState: 'running',
  })
  if (!drift) throw new Error('Expected a clock drift observation')
  assert.ok(Math.abs(drift.driftMs - 80) < 0.001)
  assert.ok(Math.abs((drift.correctionAppliedMs ?? 0) + 80) < 0.001)
  assert.equal((await repository.listByRun(context.runId)).length, 1)
})
