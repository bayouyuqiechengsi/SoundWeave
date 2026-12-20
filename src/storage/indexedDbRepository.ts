import type {
  ArtifactEnvelope,
  ArtifactRef,
  PipelineObservation,
  UUID,
} from '../contracts/index.js'
import type { ArtifactWrite, LocalRepository } from '../ports/storage.js'
import { sha256Bytes } from '../utils/hash.js'
import { createId, nowIso } from '../utils/id.js'

const BLOBS = 'artifact-blobs'
const ENVELOPES = 'artifact-envelopes'
const OBSERVATIONS = 'pipeline-observations'
const CACHE = 'module-cache'

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

export class IndexedDbRepository implements LocalRepository {
  readonly #databaseName: string
  #databasePromise?: Promise<IDBDatabase>

  constructor(databaseName = 'opc-music-visualizer') {
    this.#databaseName = databaseName
  }

  async #database(): Promise<IDBDatabase> {
    this.#databasePromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.#databaseName, 1)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(BLOBS)) database.createObjectStore(BLOBS)
        if (!database.objectStoreNames.contains(ENVELOPES)) {
          const store = database.createObjectStore(ENVELOPES, { keyPath: 'artifactId' })
          store.createIndex('runId', 'runId')
        }
        if (!database.objectStoreNames.contains(OBSERVATIONS)) {
          const store = database.createObjectStore(OBSERVATIONS, { keyPath: 'observationId' })
          store.createIndex('runId', 'runId')
        }
        if (!database.objectStoreNames.contains(CACHE)) database.createObjectStore(CACHE)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return this.#databasePromise
  }

  async putBlob(write: ArtifactWrite, value: Blob): Promise<ArtifactRef> {
    const database = await this.#database()
    const artifactId = createId('artifact')
    const sha256 = await sha256Bytes(await value.arrayBuffer())
    const ref: ArtifactRef = {
      artifactId,
      kind: write.kind,
      uri: `idb://${this.#databaseName}/${BLOBS}/${artifactId}`,
      mediaType: write.mediaType,
      byteSize: value.size,
      sha256,
      schemaVersion: write.schemaVersion,
    }
    const envelope: ArtifactEnvelope = {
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
    }
    const transaction = database.transaction([BLOBS, ENVELOPES], 'readwrite')
    transaction.objectStore(BLOBS).put(value, artifactId)
    transaction.objectStore(ENVELOPES).put(envelope)
    await transactionDone(transaction)
    return ref
  }

  async putJson<T>(write: ArtifactWrite, value: T): Promise<ArtifactRef> {
    return this.putBlob(write, new Blob([JSON.stringify(value)], { type: write.mediaType }))
  }

  async getBlob(ref: ArtifactRef): Promise<Blob> {
    const database = await this.#database()
    const value = await requestValue(database.transaction(BLOBS).objectStore(BLOBS).get(ref.artifactId))
    if (!(value instanceof Blob)) throw new Error(`Artifact not found: ${ref.artifactId}`)
    return value
  }

  async getJson<T>(ref: ArtifactRef): Promise<T> {
    return JSON.parse(await (await this.getBlob(ref)).text()) as T
  }

  async has(ref: ArtifactRef): Promise<boolean> {
    const database = await this.#database()
    const key = await requestValue(database.transaction(BLOBS).objectStore(BLOBS).getKey(ref.artifactId))
    return key !== undefined
  }

  async saveEnvelope(envelope: ArtifactEnvelope): Promise<void> {
    const database = await this.#database()
    const transaction = database.transaction(ENVELOPES, 'readwrite')
    transaction.objectStore(ENVELOPES).put(envelope)
    await transactionDone(transaction)
  }

  async getEnvelope(artifactId: UUID): Promise<ArtifactEnvelope | undefined> {
    const database = await this.#database()
    return requestValue(database.transaction(ENVELOPES).objectStore(ENVELOPES).get(artifactId))
  }

  async listEnvelopesByRun(runId: UUID): Promise<ArtifactEnvelope[]> {
    const database = await this.#database()
    return requestValue(database.transaction(ENVELOPES).objectStore(ENVELOPES).index('runId').getAll(runId))
  }

  async record(observation: PipelineObservation): Promise<void> {
    const database = await this.#database()
    const transaction = database.transaction(OBSERVATIONS, 'readwrite')
    transaction.objectStore(OBSERVATIONS).put(observation)
    await transactionDone(transaction)
  }

  async listByRun(runId: UUID): Promise<PipelineObservation[]> {
    const database = await this.#database()
    return requestValue(
      database.transaction(OBSERVATIONS).objectStore(OBSERVATIONS).index('runId').getAll(runId),
    )
  }

  async get<T>(key: string): Promise<T | undefined> {
    const database = await this.#database()
    return requestValue(database.transaction(CACHE).objectStore(CACHE).get(key))
  }

  async set<T>(key: string, value: T): Promise<void> {
    const database = await this.#database()
    const transaction = database.transaction(CACHE, 'readwrite')
    transaction.objectStore(CACHE).put(value, key)
    await transactionDone(transaction)
  }

  async delete(key: string): Promise<void> {
    const database = await this.#database()
    const transaction = database.transaction(CACHE, 'readwrite')
    transaction.objectStore(CACHE).delete(key)
    await transactionDone(transaction)
  }
}
