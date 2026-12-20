import type { ClockSyncObservation, PipelineObservation } from '../contracts/index.js'
import { createDomainEvent } from '../events/domainEventBus.js'
import type { PipelineContext } from '../ports/pipeline.js'
import { createId, nowIso } from '../utils/id.js'

export interface ClockSample {
  audioTimeSeconds: number
  renderTimeSeconds: number
  expectedTimeSeconds?: number
  playbackRate: number
  frameIndex: number
  droppedFrames: number
  audioContextState: AudioContextState
}

export interface ClockSyncPolicy {
  warningMs: number
  correctionMs: number
  hardResyncMs: number
}

export class ClockSyncMonitor {
  readonly #context: PipelineContext
  readonly #policy: ClockSyncPolicy

  constructor(context: PipelineContext, policy: ClockSyncPolicy = {
    warningMs: 20,
    correctionMs: 50,
    hardResyncMs: 100,
  }) {
    this.#context = context
    this.#policy = policy
  }

  async sample(sample: ClockSample): Promise<ClockSyncObservation | undefined> {
    const expectedTimeSeconds = sample.expectedTimeSeconds ?? sample.audioTimeSeconds
    const driftMs = (sample.renderTimeSeconds - expectedTimeSeconds) * 1000
    if (Math.abs(driftMs) < this.#policy.warningMs) return undefined

    const correctionAppliedMs = Math.abs(driftMs) >= this.#policy.correctionMs ? -driftMs : undefined
    const sync: ClockSyncObservation = {
      projectId: this.#context.projectId,
      runId: this.#context.runId,
      traceId: this.#context.traceId,
      audioTimeSeconds: sample.audioTimeSeconds,
      renderTimeSeconds: sample.renderTimeSeconds,
      expectedTimeSeconds,
      driftMs,
      playbackRate: sample.playbackRate,
      frameIndex: sample.frameIndex,
      droppedFrames: sample.droppedFrames,
      audioContextState: sample.audioContextState,
    }
    if (correctionAppliedMs !== undefined) sync.correctionAppliedMs = correctionAppliedMs

    const timestamp = nowIso()
    const observation: PipelineObservation = {
      observationId: createId('observation'),
      projectId: this.#context.projectId,
      runId: this.#context.runId,
      traceId: this.#context.traceId,
      spanId: createId('span'),
      moduleId: 'playback-clock',
      operation: 'clock-sync-sample',
      status: Math.abs(driftMs) >= this.#policy.hardResyncMs ? 'failed' : 'partial',
      startedAt: timestamp,
      endedAt: timestamp,
      producer: {
        moduleId: 'playback-clock',
        moduleVersion: '1.0.0',
        configHash: JSON.stringify(this.#policy),
      },
      inputArtifacts: [],
      outputArtifacts: [],
      metrics: { totalMs: 0, outputStats: { driftMs, droppedFrames: sample.droppedFrames } },
      warnings: [{
        code: 'PLAYBACK_CLOCK_DRIFT',
        severity: Math.abs(driftMs) >= this.#policy.hardResyncMs ? 'error' : 'warning',
        message: `Playback clock drifted by ${driftMs.toFixed(2)}ms`,
        moduleId: 'playback-clock',
        actualValue: driftMs,
      }],
      debug: {
        frameIndex: sample.frameIndex,
        audioContextState: sample.audioContextState,
        correctionAppliedMs: correctionAppliedMs ?? 0,
      },
    }
    await this.#context.observations.record(observation)
    await this.#context.events.publish(createDomainEvent({
      type: 'playback.clock.drift',
      projectId: this.#context.projectId,
      runId: this.#context.runId,
      traceId: this.#context.traceId,
      schemaVersion: '1.0.0',
      payload: sync,
    }))
    return sync
  }
}
