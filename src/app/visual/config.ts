import type { ScoreEvents, ScoreTrack } from '../../contracts/score.js'
import type { TuneSproutMode } from '../tuneSprout/types.js'

export type CameraView = 'orbit' | 'front' | 'side' | 'zenith'
export type Vector3Tuple = [number, number, number]

export interface CameraPresetConfig {
  id: CameraView
  name: string
  position: Vector3Tuple
  target: Vector3Tuple
  fov: number
}

export interface TrackVisualStyle {
  trackId: string
  label: string
  color: string
  noteSize: number
  lineWidth: number
  opacity: number
}

export interface StaffVisualStyle {
  primaryColor: string
  secondaryColor: string
  lineWidth: number
  opacity: number
}

export interface BackgroundVisualTuning {
  worldMode: TuneSproutMode
  intensity: number
  density: number
  motionSpeed: number
  sizeScale: number
}

export interface VisualTuningConfig {
  schemaVersion: '1.2.0'
  cameras: Record<CameraView, CameraPresetConfig>
  tracks: Record<string, TrackVisualStyle>
  staff: StaffVisualStyle
  background: BackgroundVisualTuning
}

const ROLE_COLORS: Record<ScoreTrack['role'], string> = {
  lead: '#d8b36b',
  counter_melody: '#9b78d0',
  harmony: '#d7c58b',
  bass: '#7f6dc1',
  rhythm: '#b6905d',
  percussion: '#c89263',
  vocal: '#e1c987',
  texture: '#4faaa2',
  unknown: '#d6d2c8',
}

export const CAMERA_VIEWS: CameraView[] = ['orbit', 'front', 'side', 'zenith']

const DEFAULT_BACKGROUND: BackgroundVisualTuning = {
  worldMode: 'auto',
  intensity: 0.7,
  density: 0.9,
  motionSpeed: 0.45,
  sizeScale: 1.7,
}

export const DEFAULT_CAMERAS: Record<CameraView, CameraPresetConfig> = {
  orbit: { id: 'orbit', name: '30度平面视角', position: [0, 4.8, 7.6], target: [0, 0, 0], fov: 42 },
  front: { id: 'front', name: '半圆视角', position: [1.2, 7.7, 0.11], target: [3.3, 0, 0], fov: 43 },
  side: { id: 'side', name: '四分之一', position: [5.3, 2.5, -1.8], target: [3.4, 0, 0], fov: 42 },
  zenith: { id: 'zenith', name: '俯视满圆', position: [0.4, 10.2, 0.01], target: [0, -1.4, 0], fov: 53 },
}

function trackLabel(track: ScoreTrack): string {
  return track.instrument?.name ?? track.instrument?.family ?? track.name
}

function defaultTrackStyle(track: ScoreTrack): TrackVisualStyle {
  return {
    trackId: track.trackId,
    label: track.role,
    color: ROLE_COLORS[track.role],
    noteSize: 0.055,
    lineWidth: 0.9,
    opacity: 0.95,
  }
}

export function createVisualTuningConfig(
  score: ScoreEvents,
  previous?: VisualTuningConfig,
): VisualTuningConfig {
  const tracks = Object.fromEntries(score.tracks.map((track) => {
    const saved = previous?.tracks[track.trackId]
    return [track.trackId, saved ? { ...saved, label: trackLabel(track) } : defaultTrackStyle(track)]
  }))
  return {
    schemaVersion: '1.2.0',
    cameras: previous?.cameras ?? structuredClone(DEFAULT_CAMERAS),
    tracks,
    staff: previous?.staff ?? {
      primaryColor: '#dcd4c7',
      secondaryColor: '#989286',
      lineWidth: 0.6,
      opacity: 1,
    },
    background: { ...DEFAULT_BACKGROUND, ...previous?.background },
  }
}

export function parseStoredVisualTuning(value: string | null): VisualTuningConfig | undefined {
  if (!value) return undefined
  try {
    const parsed = JSON.parse(value) as Partial<VisualTuningConfig>
    if (parsed.schemaVersion !== '1.2.0' || !parsed.cameras || !parsed.staff || !parsed.background) {
      return undefined
    }
    return parsed as VisualTuningConfig
  } catch {
    return undefined
  }
}
