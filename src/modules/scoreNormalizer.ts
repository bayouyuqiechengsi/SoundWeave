import type {
  AudioTimeBase,
  MusicalRole,
  ProducerInfo,
  QualityWarning,
  ScoreEvent,
  ScoreEvents,
  UUID,
} from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import type { ArtifactWrite } from '../ports/storage.js'
import { createId } from '../utils/id.js'

export interface RawNoteEvent {
  id?: string
  startSeconds: number
  endSeconds?: number
  durationSeconds?: number
  midi?: number
  frequencyHz?: number
  velocity?: number
  confidence?: number
  type?: ScoreEvent['type']
}

export interface RawScoreTrack {
  id?: string
  name: string
  role: MusicalRole
  instrumentName?: string
  instrumentFamily?: string
  instrumentConfidence?: number
  events: RawNoteEvent[]
}

export interface ScoreNormalizationInput {
  sourceId: UUID
  inputArtifacts?: import('../contracts/index.js').ArtifactRef[]
  durationSeconds: number
  timeBase: AudioTimeBase
  tracks: RawScoreTrack[]
  tempo?: { bpm: number; confidence: number }
  meter?: { numerator: number; denominator: number; confidence: number }
}

export interface ScoreNormalizationOutput {
  score: ScoreEvents
  artifact: import('../contracts/index.js').ArtifactRef
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}

function mean(values: readonly number[], fallback = 0): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback
}

export class ScoreNormalizerModule implements PipelineModule<ScoreNormalizationInput, ScoreNormalizationOutput> {
  readonly descriptor: ModuleDescriptor = {
    moduleId: 'score-normalizer',
    moduleVersion: '1.0.0',
    inputSchema: 'raw-score@1',
    outputSchema: 'score-events@1',
    configHash: 'score-normalizer-default-v1',
    supportsStreaming: false,
  }

  async execute(
    input: ScoreNormalizationInput,
    context: PipelineContext,
  ): Promise<ModuleResult<ScoreNormalizationOutput>> {
    try {
      if (!(input.durationSeconds > 0)) throw new Error('Audio duration must be greater than zero')
      const warnings: QualityWarning[] = []
      const producer: ProducerInfo = producerFromDescriptor(this.descriptor)
      const tracks = input.tracks.map((rawTrack) => {
        const trackId = rawTrack.id ?? createId('track')
        const events: ScoreEvent[] = []
        for (const rawEvent of rawTrack.events) {
          const endSeconds = rawEvent.endSeconds
            ?? rawEvent.startSeconds + (rawEvent.durationSeconds ?? 0.1)
          const midi = rawEvent.midi
          if (!Number.isFinite(rawEvent.startSeconds) || rawEvent.startSeconds < 0 || endSeconds <= rawEvent.startSeconds) {
            warnings.push({
              code: 'INVALID_EVENT_TIME',
              severity: 'warning',
              message: `Dropped event with invalid time in ${rawTrack.name}`,
              moduleId: this.descriptor.moduleId,
            })
            continue
          }
          if (midi !== undefined && (!Number.isFinite(midi) || midi < 0 || midi > 127)) {
            warnings.push({
              code: 'PITCH_OUT_OF_RANGE',
              severity: 'warning',
              message: `Dropped event with MIDI pitch ${midi}`,
              moduleId: this.descriptor.moduleId,
              expectedRange: [0, 127],
              actualValue: midi,
            })
            continue
          }
          const event: ScoreEvent = {
            eventId: rawEvent.id ?? createId('note'),
            trackId,
            type: rawEvent.type ?? 'note',
            startSeconds: rawEvent.startSeconds,
            endSeconds: Math.min(input.durationSeconds, endSeconds),
            startSample: Math.round(rawEvent.startSeconds * input.timeBase.sampleRate),
            endSample: Math.round(Math.min(input.durationSeconds, endSeconds) * input.timeBase.sampleRate),
            velocity: clamp(rawEvent.velocity ?? 0.7, 0, 1),
            confidence: clamp(rawEvent.confidence ?? 0.5, 0, 1),
          }
          if (midi !== undefined || rawEvent.frequencyHz !== undefined) {
            const pitch: NonNullable<ScoreEvent['pitch']> = {
              midi: midi ?? Math.round(69 + 12 * Math.log2(rawEvent.frequencyHz! / 440)),
            }
            if (rawEvent.frequencyHz !== undefined) pitch.frequencyHz = rawEvent.frequencyHz
            event.pitch = pitch
          }
          events.push(event)
        }
        events.sort((left, right) => left.startSeconds - right.startSeconds)
        const confidences = events.map((event) => event.confidence)
        const instrument: NonNullable<import('../contracts/index.js').ScoreTrack['instrument']> = {
          confidence: clamp(rawTrack.instrumentConfidence ?? 0.5, 0, 1),
        }
        if (rawTrack.instrumentFamily !== undefined) instrument.family = rawTrack.instrumentFamily
        if (rawTrack.instrumentName !== undefined) instrument.name = rawTrack.instrumentName
        return {
          trackId,
          name: rawTrack.name,
          role: rawTrack.role,
          instrument,
          events,
          confidenceSummary: {
            overall: mean(confidences),
            pitch: mean(confidences),
            timing: mean(confidences),
            instrument: clamp(rawTrack.instrumentConfidence ?? 0.5, 0, 1),
          },
        }
      })

      const allEvents = tracks.flatMap((track) => track.events)
      const pitchValues = allEvents.flatMap((event) => event.pitch ? [event.pitch.midi] : [])
      const coveredSeconds = allEvents.reduce(
        (sum, event) => sum + Math.max(0, event.endSeconds - event.startSeconds),
        0,
      )
      const quality: ScoreEvents['quality'] = {
        overallConfidence: mean(allEvents.map((event) => event.confidence)),
        noteCount: allEvents.length,
        lowConfidenceEventCount: allEvents.filter((event) => event.confidence < 0.5).length,
        timingCoverage: clamp(coveredSeconds / input.durationSeconds, 0, 1),
      }
      if (pitchValues.length) quality.pitchRange = [Math.min(...pitchValues), Math.max(...pitchValues)]
      const score: ScoreEvents = {
        scoreId: createId('score'),
        sourceId: input.sourceId,
        schemaVersion: '1.0.0',
        producer,
        durationSeconds: input.durationSeconds,
        timeBase: input.timeBase,
        tempoMap: input.tempo ? [{ startSeconds: 0, ...input.tempo }] : [],
        meterMap: input.meter ? [{ startSeconds: 0, ...input.meter }] : [],
        tracks,
        quality,
      }
      const write: ArtifactWrite = {
        projectId: context.projectId,
        runId: context.runId,
        kind: 'score.events',
        schemaVersion: score.schemaVersion,
        mediaType: 'application/vnd.opc.score-events+json',
        producer,
        warnings,
      }
      if (input.inputArtifacts !== undefined) write.inputs = input.inputArtifacts
      const artifact = await context.artifacts.putJson(write, score)
      return { ok: true, value: { score, artifact }, artifacts: [artifact], warnings }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'OUTPUT_INVALID',
          code: 'SCORE_NORMALIZATION_FAILED',
          stage: 'normalize-score',
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
