export type TuneSproutMode = 'auto' | 'plumes' | 'blossoms' | 'cosmos' | 'lotus' | 'waves' | 'peony'
export type ResolvedTuneSproutMode = Exclude<TuneSproutMode, 'auto'>

export interface TuneSproutVisualEvent {
  id: string
  time: number
  seed: number
  centroid: number
  velocity: number
  growthRate: number
  x: number
  y: number
  angle: number
  size: number
  frontier: number
  viewHeight: number
}

export interface TuneSproutModeDefinition {
  id: ResolvedTuneSproutMode
  label: string
  background: string
  fleck: string
  palette: readonly string[]
  sizeScale: number
  spawnRate: number
}
