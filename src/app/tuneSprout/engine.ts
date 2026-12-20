/**
 * Persistent line-world renderer adapted from ydna564/Tune-Sprout (MIT).
 * Original: https://github.com/ydna564/Tune-Sprout
 * This module keeps the orthographic expansion model while accepting OPC's
 * deterministic score events instead of owning the audio input pipeline.
 */
import * as THREE from 'three'
import type { CameraPresetConfig } from '../visual/config.js'
import { syncBackgroundCameraToScore, tuneSproutWorldScale } from './cameraProjection.js'
import { viewHeightAt } from './events.js'
import { TUNE_SPROUT_MODES } from './modes.js'
import type { ResolvedTuneSproutMode, TuneSproutVisualEvent } from './types.js'

interface RenderedElement {
  event: TuneSproutVisualEvent
  line: THREE.LineSegments
  material: THREE.LineBasicMaterial
  segmentCount: number
  baseRotation: number
  sway: number
}

export interface TuneSproutEngineOptions {
  mode: ResolvedTuneSproutMode
  intensity: number
  motionSpeed: number
  events: TuneSproutVisualEvent[]
  energy: number
  camera: CameraPresetConfig
}

const TAU = Math.PI * 2

function seeded(seed: number): () => number {
  let state = seed || 1
  return () => {
    state = Math.imul(state ^ state >>> 15, 1 | state)
    state ^= state + Math.imul(state ^ state >>> 7, 61 | state)
    return ((state ^ state >>> 14) >>> 0) / 4294967296
  }
}

function between(next: () => number, min: number, max: number): number {
  return min + (max - min) * next()
}

function segment(target: number[], ax: number, ay: number, bx: number, by: number): void {
  target.push(ax, ay, 0, bx, by, 0)
}

function polyline(target: number[], points: Array<[number, number]>): void {
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    if (previous && current) segment(target, previous[0], previous[1], current[0], current[1])
  }
}

function ellipse(target: number[], rx: number, ry: number, rotation: number, segments = 48): void {
  const points: Array<[number, number]> = []
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  for (let index = 0; index <= segments; index += 1) {
    const angle = index / segments * TAU
    const x = Math.cos(angle) * rx
    const y = Math.sin(angle) * ry
    points.push([x * cosine - y * sine, x * sine + y * cosine])
  }
  polyline(target, points)
}

function buildPlume(size: number, next: () => number): number[] {
  const positions: number[] = []
  const spine: Array<[number, number]> = []
  const curl = between(next, -0.28, 0.28)
  const steps = 26
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps
    spine.push([curl * size * (t * t + Math.sin(t * Math.PI) * 0.2), size * t])
  }
  polyline(positions, spine)
  for (let index = 2; index < spine.length - 1; index += 1) {
    const point = spine[index]
    const previous = spine[index - 1]
    if (!point || !previous) continue
    const t = index / steps
    const width = size * Math.pow(Math.sin(t * Math.PI), 0.7) * between(next, 0.28, 0.48)
    const dx = point[0] - previous[0]
    const dy = point[1] - previous[1]
    const length = Math.hypot(dx, dy) || 1
    for (const side of [-1, 1]) {
      const tipX = point[0] + (-dy / length * side + dx / length * 0.55) * width
      const tipY = point[1] + (dx / length * side + dy / length * 0.55) * width
      const middleX = point[0] * 0.55 + tipX * 0.45 + side * size * 0.025
      const middleY = point[1] * 0.55 + tipY * 0.45
      segment(positions, point[0], point[1], middleX, middleY)
      segment(positions, middleX, middleY, tipX, tipY)
    }
  }
  return positions
}

function petalOutline(target: number[], angle: number, inner: number, outer: number, halfWidth: number, points = 8): void {
  const outline: Array<[number, number]> = []
  for (let index = 0; index <= points; index += 1) {
    const t = index / points
    const radius = inner + (outer - inner) * t
    const offset = Math.sin(t * Math.PI) * halfWidth
    outline.push([Math.cos(angle) * radius - Math.sin(angle) * offset, Math.sin(angle) * radius + Math.cos(angle) * offset])
  }
  for (let index = points; index >= 0; index -= 1) {
    const t = index / points
    const radius = inner + (outer - inner) * t
    const offset = -Math.sin(t * Math.PI) * halfWidth
    outline.push([Math.cos(angle) * radius - Math.sin(angle) * offset, Math.sin(angle) * radius + Math.cos(angle) * offset])
  }
  polyline(target, outline)
}

function buildBlossom(size: number, next: () => number): number[] {
  const positions: number[] = []
  const large = next() > 0.68
  const rings = large ? 4 : 1
  for (let ring = 1; ring <= rings; ring += 1) {
    const petals = large ? 7 + ring * 3 : 5 + Math.floor(next() * 4)
    const outer = size * (ring / rings)
    for (let index = 0; index < petals; index += 1) {
      const angle = index / petals * TAU + ring * 0.31
      petalOutline(positions, angle, outer * 0.12, outer, outer * between(next, 0.18, 0.3), 7)
      segment(positions, Math.cos(angle) * outer * 0.14, Math.sin(angle) * outer * 0.14, Math.cos(angle) * outer, Math.sin(angle) * outer)
    }
  }
  for (let index = 0; index < 12; index += 1) {
    const angle = next() * TAU
    const radius = size * 0.16 * Math.sqrt(next())
    segment(positions, 0, 0, Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  return positions
}

function buildCosmos(size: number, next: () => number): number[] {
  const positions: number[] = []
  const variant = next()
  if (variant < 0.43) {
    const rings = 1 + Math.floor(next() * 3)
    for (let index = 1; index <= rings; index += 1) ellipse(positions, size * index / rings, size * index / rings * between(next, 0.45, 1), next() * TAU, 56)
    for (let index = 0; index < 8; index += 1) {
      const angle = next() * TAU
      const radius = size * between(next, 0.4, 1)
      segment(positions, Math.cos(angle) * radius, Math.sin(angle) * radius, Math.cos(angle) * radius + size * 0.03, Math.sin(angle) * radius)
    }
  } else {
    const arms = 2 + Math.floor(next() * 3)
    for (let arm = 0; arm < arms; arm += 1) {
      const points: Array<[number, number]> = []
      for (let index = 0; index <= 42; index += 1) {
        const t = index / 42
        const angle = arm / arms * TAU + t * TAU * between(next, 1.6, 2.8)
        points.push([Math.cos(angle) * size * t, Math.sin(angle) * size * t])
      }
      polyline(positions, points)
    }
  }
  return positions
}

function buildLotus(size: number, next: () => number): number[] {
  const positions: number[] = []
  for (const [ring, petals] of [[0.56, 6], [1, 9]] as const) {
    for (let index = 0; index < petals; index += 1) {
      const angle = index / petals * TAU - Math.PI / 2 + (ring < 1 ? 0.26 : 0)
      const inner = size * ring * 0.06
      const outer = size * ring
      for (let fan = -3; fan <= 3; fan += 1) {
        const tipAngle = angle + fan * 0.06
        const tipRadius = outer * (1 - Math.abs(fan) * 0.035)
        segment(positions, Math.cos(angle) * inner, Math.sin(angle) * inner, Math.cos(tipAngle) * tipRadius, Math.sin(tipAngle) * tipRadius)
      }
      petalOutline(positions, angle, inner, outer, outer * 0.24, 8)
    }
  }
  if (next() < 0.16) ellipse(positions, size * 1.5, size * 0.7, next() * TAU, 72)
  return positions
}

function buildWaves(size: number, next: () => number): number[] {
  const positions: number[] = []
  const lines = 8 + Math.floor(next() * 7)
  const curl = between(next, -1.2, 1.2)
  for (let line = 0; line < lines; line += 1) {
    const points: Array<[number, number]> = []
    for (let index = 0; index <= 38; index += 1) {
      const t = index / 38
      const angle = t * curl + t * t * (curl < 0 ? -1.8 : 1.8)
      const radius = size * t
      const offset = (line / (lines - 1) - 0.5) * size * 0.48 * Math.sin(t * Math.PI)
      points.push([Math.cos(angle) * radius - Math.sin(angle) * offset, Math.sin(angle) * radius + Math.cos(angle) * offset])
    }
    polyline(positions, points)
  }
  return positions
}

function buildPeony(size: number, next: () => number): number[] {
  const positions: number[] = []
  const rings = 4 + Math.floor(next() * 3)
  for (let ring = 1; ring <= rings; ring += 1) {
    const radius = size * ring / rings
    const petals = 5 + ring * 3
    for (let index = 0; index < petals; index += 1) {
      const angle = index / petals * TAU + (ring % 2) * Math.PI / petals
      petalOutline(positions, angle, radius * 0.5, radius, radius * 0.22, 6)
    }
  }
  for (let index = 0; index < 18; index += 1) {
    const angle = next() * TAU
    const radius = size * 0.15 * Math.sqrt(next())
    segment(positions, 0, 0, Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  return positions
}

function buildGeometry(mode: ResolvedTuneSproutMode, event: TuneSproutVisualEvent): number[] {
  const next = seeded(event.seed)
  if (mode === 'plumes') return buildPlume(event.size, next)
  if (mode === 'blossoms') return buildBlossom(event.size, next)
  if (mode === 'cosmos') return buildCosmos(event.size, next)
  if (mode === 'lotus') return buildLotus(event.size, next)
  if (mode === 'waves') return buildWaves(event.size, next)
  return buildPeony(event.size, next)
}

export class TuneSproutEngine {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60)
  private readonly root = new THREE.Group()
  private readonly rendered: RenderedElement[] = []
  private readonly flecks: THREE.Points
  private readonly resizeObserver: ResizeObserver
  private animationFrame = 0
  private eventIndex = 0
  private time = 0
  private previousTime = 0
  private playing = false
  private width = 1
  private height = 1
  private disposed = false
  private readonly cameraPosition: THREE.Vector3
  private readonly cameraTarget: THREE.Vector3
  private readonly cameraPositionGoal: THREE.Vector3
  private readonly cameraTargetGoal: THREE.Vector3
  private cameraFov: number
  private cameraFovGoal: number
  private lastFrameAt = performance.now()

  constructor(private readonly canvas: HTMLCanvasElement, private readonly options: TuneSproutEngineOptions) {
    const definition = TUNE_SPROUT_MODES[options.mode]
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6))
    this.scene.background = new THREE.Color(definition.background)
    this.cameraPosition = new THREE.Vector3(...options.camera.position)
    this.cameraTarget = new THREE.Vector3(...options.camera.target)
    this.cameraPositionGoal = this.cameraPosition.clone()
    this.cameraTargetGoal = this.cameraTarget.clone()
    this.cameraFov = options.camera.fov
    this.cameraFovGoal = options.camera.fov
    // Tune Sprout is authored in XY. Rotate its whole world onto the same XZ
    // plane used by the orbital score, then view both planes from one direction.
    this.root.rotation.x = -Math.PI / 2
    this.scene.add(this.root)
    this.setCameraPreset(options.camera)

    const fleckCount = Math.min(5000, Math.max(900, options.events.length * 8))
    const fleckPositions = new Float32Array(fleckCount * 3)
    const next = seeded(options.events[0]?.seed ?? 23)
    const maxFrontier = Math.max(30, options.events.at(-1)?.frontier ?? 30)
    for (let index = 0; index < fleckCount; index += 1) {
      const angle = next() * TAU
      const radius = maxFrontier * Math.sqrt(next())
      fleckPositions[index * 3] = Math.cos(angle) * radius
      fleckPositions[index * 3 + 1] = Math.sin(angle) * radius
      fleckPositions[index * 3 + 2] = -3
    }
    const fleckGeometry = new THREE.BufferGeometry()
    fleckGeometry.setAttribute('position', new THREE.BufferAttribute(fleckPositions, 3))
    fleckGeometry.setDrawRange(0, 0)
    this.flecks = new THREE.Points(fleckGeometry, new THREE.PointsMaterial({
      color: definition.fleck,
      size: 1.8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.42 + options.intensity * 0.42,
    }))
    this.root.add(this.flecks)
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(canvas)
    this.resize()
    this.loop()
  }

  setPlayback(time: number, playing: boolean): void {
    this.time = Math.max(0, time)
    this.playing = playing
  }

  setCameraPreset(preset: CameraPresetConfig): void {
    this.cameraPositionGoal.set(...preset.position)
    this.cameraTargetGoal.set(...preset.target)
    this.cameraFovGoal = preset.fov
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect()
    this.width = Math.max(1, rect.width)
    this.height = Math.max(1, rect.height)
    this.renderer.setSize(this.width, this.height, false)
  }

  private clearElements(): void {
    for (const item of this.rendered) {
      this.root.remove(item.line)
      item.line.geometry.dispose()
      item.material.dispose()
    }
    this.rendered.length = 0
    this.eventIndex = 0
  }

  private add(event: TuneSproutVisualEvent): void {
    const definition = TUNE_SPROUT_MODES[this.options.mode]
    const positions = buildGeometry(this.options.mode, event)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setDrawRange(0, 0)
    const paletteIndex = Math.min(definition.palette.length - 1, Math.floor(event.centroid * definition.palette.length))
    const material = new THREE.LineBasicMaterial({
      color: definition.palette[paletteIndex] ?? definition.fleck,
      transparent: true,
      opacity: 0,
    })
    const line = new THREE.LineSegments(geometry, material)
    line.position.set(event.x, event.y, between(seeded(event.seed + 77), -1.4, 1.4))
    line.rotation.z = event.angle
    this.root.add(line)
    this.rendered.push({
      event,
      line,
      material,
      segmentCount: positions.length / 6,
      baseRotation: event.angle,
      sway: between(seeded(event.seed + 19), -0.04, 0.04),
    })
  }

  private update(): void {
    const now = performance.now()
    const delta = Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000))
    this.lastFrameAt = now
    if (this.time + 0.12 < this.previousTime) this.clearElements()
    while (this.eventIndex < this.options.events.length) {
      const event = this.options.events[this.eventIndex]
      if (!event || event.time > this.time) break
      this.add(event)
      this.eventIndex += 1
    }
    const maxTime = Math.max(0.001, this.options.events.at(-1)?.time ?? 1)
    const fleckCount = Math.floor((this.flecks.geometry.getAttribute('position').count) * Math.min(1, this.time / maxTime))
    this.flecks.geometry.setDrawRange(0, fleckCount)

    const viewHeight = viewHeightAt(this.time, this.options.energy)
    const aspect = this.width / this.height
    this.cameraPosition.lerp(this.cameraPositionGoal, Math.min(1, delta * 2.7))
    this.cameraTarget.lerp(this.cameraTargetGoal, Math.min(1, delta * 2.7))
    this.cameraFov = THREE.MathUtils.lerp(this.cameraFov, this.cameraFovGoal, Math.min(1, delta * 3.4))
    syncBackgroundCameraToScore(this.camera, {
      position: this.cameraPosition.toArray() as [number, number, number],
      target: this.cameraTarget.toArray() as [number, number, number],
      fov: this.cameraFov,
    }, aspect)
    // Tune Sprout's authored view is measured in tens of world units while the
    // score disc has a 4.7-unit radius. Map the current authored diameter onto
    // the score diameter so every camera preset keeps the growth beneath the
    // staff instead of collapsing it into a separate focal point.
    this.root.scale.setScalar(tuneSproutWorldScale(viewHeight))

    for (const item of this.rendered) {
      const age = Math.max(0, this.time - item.event.time)
      const progress = Math.min(1, age * item.event.growthRate * 1.7 + 0.05)
      item.line.geometry.setDrawRange(0, Math.floor(item.segmentCount * progress) * 2)
      item.material.opacity = Math.min(0.94, progress * (0.45 + this.options.intensity * 0.55))
      item.line.rotation.z = item.baseRotation + Math.sin(now * 0.0004 + item.baseRotation) * item.sway * this.options.motionSpeed
    }
    if (this.playing) this.root.rotation.z += 0.000025 * this.options.motionSpeed
    this.previousTime = this.time
  }

  private loop = (): void => {
    if (this.disposed) return
    this.update()
    this.renderer.render(this.scene, this.camera)
    this.animationFrame = requestAnimationFrame(this.loop)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.animationFrame)
    this.resizeObserver.disconnect()
    this.clearElements()
    this.flecks.geometry.dispose()
    if (this.flecks.material instanceof THREE.Material) this.flecks.material.dispose()
    this.renderer.dispose()
  }
}
