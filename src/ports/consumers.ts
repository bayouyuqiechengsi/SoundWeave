import type {
  AudioFrame,
  AudioSource,
  BackgroundProfile,
  ScoreEvents,
} from '../contracts/index.js'
import type { DomainEvent } from '../events/domainEventBus.js'

export interface AudioSourceAdapter {
  readonly kind: AudioSource['kind']
  open(): Promise<AudioSource>
  frames(signal: AbortSignal): AsyncIterable<AudioFrame>
  close(): Promise<void>
}

export interface PlaybackClockSnapshot {
  currentTimeSeconds: number
  durationSeconds?: number
  playbackRate: number
  state: 'idle' | 'playing' | 'paused' | 'seeking' | 'ended'
}

export interface PlaybackClock {
  snapshot(): PlaybackClockSnapshot
  play(): Promise<void>
  pause(): void
  seek(seconds: number): void
  subscribe(listener: (snapshot: PlaybackClockSnapshot) => void): () => void
}

export interface ScoreRendererAdapter {
  readonly rendererId: string
  load(score: ScoreEvents, source: AudioSource): Promise<void>
  update(clock: PlaybackClockSnapshot): void
  seek(seconds: number): void
  dispose(): void
}

export interface BackgroundRendererAdapter {
  readonly rendererId: string
  load(profile: BackgroundProfile, source: AudioSource): Promise<void>
  pushAudioFrame?(frame: AudioFrame): void
  update(clock: PlaybackClockSnapshot): void
  seek(seconds: number): void
  dispose(): void
}

export interface DownstreamConsumer {
  readonly consumerId: string
  accepts(event: DomainEvent): boolean
  consume(event: DomainEvent, signal: AbortSignal): Promise<void>
}
