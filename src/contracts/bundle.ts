import type { AudioSource } from './audio.js'
import type { ArtifactRef, ISODateTime, QualityWarning, UUID } from './common.js'

export interface AnalysisBundle {
  bundleId: UUID
  projectId: UUID
  runId: UUID
  schemaVersion: string
  createdAt: ISODateTime
  audioSource: AudioSource
  score?: ArtifactRef
  backgroundProfile?: ArtifactRef
  stems?: Record<string, ArtifactRef>
  exports?: {
    midi?: ArtifactRef
    musicXml?: ArtifactRef
  }
  status: 'complete' | 'partial' | 'failed'
  missingOutputs: string[]
  warnings: QualityWarning[]
}
