import type {
  ArtifactEnvelope,
  ArtifactRef,
  PipelineObservation,
  UUID,
} from '../contracts/index.js'
import type { ArtifactWrite, LocalRepository } from '../ports/storage.js'
import { sha256Bytes } from '../utils/hash.js'
import { createId, nowIso } from '../utils/id.js'

export class InMemoryRepository implements LocalRepository {
  readonly #blobs = new Map<UUID, Blob>()
  readonly #envelopes = new Map<UUID, ArtifactEnvelope>()
  readonly #observations: PipelineObservation[] = []
  readonly #cache = new Map<string, unknown>()

  async putBlob(write: ArtifactWrite, value: Blob): Promise<ArtifactRef> {
    const artifactId = createId('artifact')
    const sha256 = await sha256Bytes(await value.arrayBuffer())
    const ref: ArtifactRef = {
      artifactId,
      kind: write.kind,
      uri: `memory://artifacts/${artifactId}`,
      mediaType: write.mediaType,
      byteSize: value.size,
      sha256,
      schemaVersion: write.schemaVersion,
    }
    this.#blobs.set(artifactId, value)
    this.#envelopes.set(artifactId, {
      artifactId,
      projectId: write.projectId,
      runId: write.runId,
      kind: write.kind,
      schemaVersion: write.schemaVersion,
      createdAt: nowIso(),
      producer: write.producer,
      inputs: [...(write.inputs ?? [])],
      contentRef: ref,
      warnings: [...(write.warnings ?? [])],
    })
    return ref
  }

  async putJson<T>(write: ArtifactWrite, value: T): Promise<ArtifactRef> {
    return this.putBlob(write, new Blob([JSON.stringify(value)], { type: write.mediaType }))
  }

  async getBlob(ref: ArtifactRef): Promise<Blob> {
    const blob = this.#blobs.get(ref.artifactId)
    if (!blob) throw new Error(`Artifact not found: ${ref.artifactId}`)
    return blob
  }

  async getJson<T>(ref: ArtifactRef): Promise<T> {
    return JSON.parse(await (await this.getBlob(ref)).text()) as T
  }

  async has(ref: ArtifactRef): Promise<boolean> {
    return this.#blobs.has(ref.artifactId)
  }

  async saveEnvelope(envelope: ArtifactEnvelope): Promise<void> {
    this.#envelopes.set(envelope.artifactId, structuredClone(envelope))
  }

  async getEnvelope(artifactId: UUID): Promise<ArtifactEnvelope | undefined> {
    const envelope = this.#envelopes.get(artifactId)
    return envelope ? structuredClone(envelope) : undefined
  }

  async listEnvelopesByRun(runId: UUID): Promise<ArtifactEnvelope[]> {
    return [...this.#envelopes.values()]
      .filter((envelope) => envelope.runId === runId)
      .map((envelope) => structuredClone(envelope))
  }

  async record(observation: PipelineObservation): Promise<void> {
    this.#observations.push(structuredClone(observation))
  }

  async listByRun(runId: UUID): Promise<PipelineObservation[]> {
    return this.#observations
      .filter((observation) => observation.runId === runId)
      .map((observation) => structuredClone(observation))
  }

  async get<T>(key: string): Promise<T | undefined> {
    const value = this.#cache.get(key)
    return value === undefined ? undefined : structuredClone(value as T)
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.#cache.set(key, structuredClone(value))
  }

  async delete(key: string): Promise<void> {
    this.#cache.delete(key)
  }
}
