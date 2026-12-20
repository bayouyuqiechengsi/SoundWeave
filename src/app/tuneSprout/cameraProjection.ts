import * as THREE from 'three'
import type { Vector3Tuple } from '../visual/config.js'

export interface ScoreCameraProjection {
  position: Vector3Tuple
  target: Vector3Tuple
  fov: number
}

const ORIGIN = new THREE.Vector3(0, 0, 0)
export const SCORE_OUTER_RADIUS = 4.7

export function scorePlaneCenterNdc(preset: ScoreCameraProjection, aspect: number): THREE.Vector2 {
  const camera = new THREE.PerspectiveCamera(preset.fov, aspect, 0.1, 60)
  camera.position.set(...preset.position)
  camera.up.set(0, 1, 0)
  camera.lookAt(new THREE.Vector3(...preset.target))
  camera.updateMatrixWorld(true)
  const projected = ORIGIN.clone().project(camera)
  return new THREE.Vector2(projected.x, projected.y)
}

export function syncBackgroundCameraToScore(
  camera: THREE.PerspectiveCamera,
  preset: ScoreCameraProjection,
  aspect: number,
): void {
  camera.position.set(...preset.position)
  camera.aspect = aspect
  camera.fov = preset.fov
  camera.up.set(0, 1, 0)
  camera.lookAt(new THREE.Vector3(...preset.target))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
}

export function tuneSproutWorldScale(
  viewHeight: number,
  scoreRadius = SCORE_OUTER_RADIUS,
): number {
  return scoreRadius * 2 / Math.max(0.001, viewHeight)
}
