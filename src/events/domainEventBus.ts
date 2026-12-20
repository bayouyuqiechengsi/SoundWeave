import type { ISODateTime, UUID } from '../contracts/index.js'
import { createId, nowIso } from '../utils/id.js'

export type DomainEventType =
  | 'audio.source.created'
  | 'audio.decoded'
  | 'stem.published'
  | 'score.raw.published'
  | 'score.events.published'
  | 'background.profile.published'
  | 'analysis.bundle.published'
  | 'pipeline.failed'
  | 'pipeline.completed'
  | 'playback.clock.drift'

export interface DomainEvent<T = unknown> {
  eventId: UUID
  type: DomainEventType
  projectId: UUID
  runId: UUID
  traceId: UUID
  occurredAt: ISODateTime
  schemaVersion: string
  payload: T
}

export type DomainEventListener = (event: DomainEvent) => void | Promise<void>
export type DomainEventFailureHandler = (error: unknown, event: DomainEvent) => void | Promise<void>

export interface DomainEventBus {
  publish<T>(event: DomainEvent<T>): Promise<void>
  subscribe(type: DomainEventType | '*', listener: DomainEventListener): () => void
}

export class LocalDomainEventBus implements DomainEventBus {
  readonly #listeners = new Map<DomainEventType | '*', Set<DomainEventListener>>()
  readonly #onFailure: DomainEventFailureHandler | undefined

  constructor(onFailure?: DomainEventFailureHandler) {
    this.#onFailure = onFailure
  }

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    const listeners = [
      ...(this.#listeners.get(event.type) ?? []),
      ...(this.#listeners.get('*') ?? []),
    ]
    const results = await Promise.allSettled(
      listeners.map((listener) => Promise.resolve().then(() => listener(event))),
    )
    for (const result of results) {
      if (result.status === 'rejected') {
        // A downstream consumer must never break the producer pipeline.
        try {
          await this.#onFailure?.(result.reason, event)
        } catch (handlerError) {
          console.error('Domain event failure handler failed', handlerError)
        }
      }
    }
  }

  subscribe(type: DomainEventType | '*', listener: DomainEventListener): () => void {
    const listeners = this.#listeners.get(type) ?? new Set<DomainEventListener>()
    listeners.add(listener)
    this.#listeners.set(type, listeners)
    return () => listeners.delete(listener)
  }
}

export function createDomainEvent<T>(
  input: Omit<DomainEvent<T>, 'eventId' | 'occurredAt'>,
): DomainEvent<T> {
  return {
    ...input,
    eventId: createId('event'),
    occurredAt: nowIso(),
  }
}
