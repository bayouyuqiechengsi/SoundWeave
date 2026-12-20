import type {
  BackgroundProfile,
  BackgroundSection,
  BackgroundVisualSettings,
  ConfidenceValue,
  FeatureSeriesRef,
  UUID,
} from '../contracts/index.js'
import { toPipelineError } from '../observability/errors.js'
import type { ModuleDescriptor, ModuleResult, PipelineContext, PipelineModule } from '../ports/pipeline.js'
import { producerFromDescriptor } from '../ports/pipeline.js'
import type { ArtifactWrite } from '../ports/storage.js'
import { createId } from '../utils/id.js'

export interface StyleSectionInput {
  startSeconds: number
  endSeconds: number
  label?: BackgroundSection['label']
  energy: number
  valence?: number
  arousal?: number
  styleTags?: Array<ConfidenceValue<string>>
}

export interface BackgroundProfileInput {
  sourceId: UUID
  inputArtifacts?: import('../contracts/index.js').ArtifactRef[]
  durationSeconds: number
  bpm?: ConfidenceValue<number>
  key?: ConfidenceValue<string>
  meter?: ConfidenceValue<string>
  genres: Array<ConfidenceValue<string>>
  moods: Array<ConfidenceValue<string>>
  instruments?: Array<ConfidenceValue<string>>
  globalEnergy: number
  sections?: StyleSectionInput[]
  featureSeries?: FeatureSeriesRef[]
}

export interface BackgroundProfileOutput {
  profile: BackgroundProfile
  artifact: import('../contracts/index.js').ArtifactRef
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function visualFor(input: BackgroundProfileInput): BackgroundVisualSettings {
  const tags = [...input.genres, ...input.moods].map((tag) => tag.value.toLowerCase())
  if (tags.some((tag) => /ambient|dream|calm|空灵|氛围|舒缓/.test(tag))) {
    return {
      worldPreset: 'celestial-garden',
      palette: ['#081025', '#6f75ff', '#e5c8ff'],
      backgroundColor: '#030711',
      geometry: 'filament',
      density: 0.42,
      motionSpeed: 0.25,
      turbulence: 0.24,
      glow: 0.72,
      persistence: 0.84,
      cameraPreset: 'slow-orbit',
    }
  }
  if (tags.some((tag) => /electronic|techno|dance|电子|舞曲/.test(tag))) {
    return {
      worldPreset: 'electric-crystal',
      palette: ['#02040c', '#00d8ff', '#ff4fd8'],
      backgroundColor: '#010207',
      geometry: 'crystal',
      density: 0.68,
      motionSpeed: 0.65,
      turbulence: 0.55,
      glow: 0.88,
      persistence: 0.56,
      cameraPreset: 'forward-drift',
    }
  }
  return {
    worldPreset: 'organic-garden',
    palette: ['#07120f', '#e9c46a', '#73c8a9'],
    backgroundColor: '#040806',
    geometry: 'garden',
    density: 0.35 + clamp01(input.globalEnergy) * 0.35,
    motionSpeed: 0.2 + clamp01(input.globalEnergy) * 0.45,
    turbulence: 0.2 + clamp01(input.globalEnergy) * 0.3,
    glow: 0.62,
    persistence: 0.75,
    cameraPreset: 'slow-orbit',
  }
}

function confidenceMean(values: readonly ConfidenceValue<unknown>[], fallback = 0): number {
  return values.length
    ? values.reduce((sum, value) => sum + clamp01(value.confidence), 0) / values.length
    : fallback
}

export class BackgroundProfileBuilderModule
implements PipelineModule<BackgroundProfileInput, BackgroundProfileOutput> {
  readonly descriptor: ModuleDescriptor = {
    moduleId: 'background-profile-builder',
    moduleVersion: '1.0.0',
    inputSchema: 'style-analysis@1',
    outputSchema: 'background-profile@1',
    configHash: 'background-profile-default-v1',
    supportsStreaming: true,
  }

  async execute(
    input: BackgroundProfileInput,
    context: PipelineContext,
  ): Promise<ModuleResult<BackgroundProfileOutput>> {
    try {
      if (!(input.durationSeconds > 0)) throw new Error('Audio duration must be greater than zero')
      const producer = producerFromDescriptor(this.descriptor)
      const sections: BackgroundSection[] = (input.sections?.length ? input.sections : [{
        startSeconds: 0,
        endSeconds: input.durationSeconds,
        energy: input.globalEnergy,
        styleTags: input.genres,
      }]).map((section) => {
        const normalized: BackgroundSection = {
          sectionId: createId('section'),
          startSeconds: Math.max(0, section.startSeconds),
          endSeconds: Math.min(input.durationSeconds, section.endSeconds),
          energy: clamp01(section.energy),
          styleTags: [...(section.styleTags ?? input.genres)],
        }
        if (section.label !== undefined) normalized.label = section.label
        if (section.valence !== undefined) normalized.valence = clamp01(section.valence)
        if (section.arousal !== undefined) normalized.arousal = clamp01(section.arousal)
        return normalized
      })
      const styleConfidence = confidenceMean([...input.genres, ...input.moods])
      const profile: BackgroundProfile = {
        profileId: createId('profile'),
        sourceId: input.sourceId,
        schemaVersion: '1.0.0',
        producer,
        genres: [...input.genres],
        moods: [...input.moods],
        instruments: [...(input.instruments ?? [])],
        globalEnergy: clamp01(input.globalEnergy),
        visual: visualFor(input),
        sections,
        featureSeries: [...(input.featureSeries ?? [])],
        confidenceSummary: {
          overall: (styleConfidence + confidenceMean(sections.flatMap((section) => section.styleTags))) / 2,
          style: styleConfidence,
          structure: input.sections?.length ? 0.75 : 0.25,
          tempo: input.bpm?.confidence ?? 0,
        },
      }
      if (input.bpm !== undefined) profile.bpm = input.bpm
      if (input.key !== undefined) profile.key = input.key
      if (input.meter !== undefined) profile.meter = input.meter
      const write: ArtifactWrite = {
        projectId: context.projectId,
        runId: context.runId,
        kind: 'background.profile',
        schemaVersion: profile.schemaVersion,
        mediaType: 'application/vnd.opc.background-profile+json',
        producer,
      }
      if (input.inputArtifacts !== undefined) write.inputs = input.inputArtifacts
      const artifact = await context.artifacts.putJson(write, profile)
      return { ok: true, value: { profile, artifact }, artifacts: [artifact], warnings: [] }
    } catch (error) {
      return {
        ok: false,
        error: toPipelineError(error, this.descriptor, {
          category: 'OUTPUT_INVALID',
          code: 'BACKGROUND_PROFILE_BUILD_FAILED',
          stage: 'build-background-profile',
        }),
        partialArtifacts: [],
        warnings: [],
      }
    }
  }
}
