import { Line, Text } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { memo, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ScoreEvents, ScoreEvent, ScoreTrack } from '../../contracts/score.js'
import type {
  CameraPresetConfig,
  CameraView,
  StaffVisualStyle,
  TrackVisualStyle,
  VisualTuningConfig,
} from './config.js'

export type { CameraView } from './config.js'

interface MusicSceneProps {
  score: ScoreEvents
  currentTime: number
  cameraView: CameraView
  playing: boolean
  visualConfig: VisualTuningConfig
}

function circlePoints(radius: number, y = 0, segments = 160): THREE.Vector3[] {
  return Array.from({ length: segments + 1 }, (_, index) => {
    const angle = index / segments * Math.PI * 2
    return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  })
}

function arcPoints(radius: number, start: number, length: number, y: number): THREE.Vector3[] {
  const segments = Math.max(5, Math.ceil(length * 32))
  return Array.from({ length: segments + 1 }, (_, index) => {
    const angle = start + length * index / segments
    return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  })
}

function CameraRig({ preset }: { preset: CameraPresetConfig }) {
  const camera = useThree((state) => state.camera)
  const position = useMemo(() => new THREE.Vector3(...preset.position), [preset.position])
  const target = useMemo(() => new THREE.Vector3(...preset.target), [preset.target])
  useFrame((_, delta) => {
    camera.position.lerp(position, Math.min(1, delta * 2.7))
    camera.lookAt(target)
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - preset.fov) > 0.01) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, preset.fov, Math.min(1, delta * 3.4))
      camera.updateProjectionMatrix()
    }
  })
  return null
}

function NoteGlyph({
  event,
  track,
  duration,
  currentTime,
  style,
}: {
  event: ScoreEvent
  track: ScoreTrack
  duration: number
  currentTime: number
  style: TrackVisualStyle
}) {
  const color = style.color
  const pitch = event.pitch?.midi ?? event.pitches?.[0]?.midi ?? 60
  const radius = 2.75 + ((pitch - 36) / 72) * 1.75
  const angle = event.startSeconds / Math.max(0.001, duration) * Math.PI * 2 - Math.PI / 2
  const eventDuration = Math.max(0.035, (event.endSeconds - event.startSeconds) / duration * Math.PI * 2)
  const active = currentTime >= event.startSeconds && currentTime <= event.endSeconds
  const passed = currentTime > event.endSeconds
  const position: [number, number, number] = [
    Math.cos(angle) * radius,
    0.035 + (track.role === 'counter_melody' ? 0.04 : 0),
    Math.sin(angle) * radius,
  ]
  return (
    <group>
      <Line
        points={arcPoints(radius, angle, eventDuration, 0.025)}
        color={color}
        transparent
        opacity={passed ? style.opacity * 0.2 : active ? Math.min(1, style.opacity + 0.15) : style.opacity * 0.7}
        lineWidth={active ? style.lineWidth * 2.2 : style.lineWidth}
      />
      <mesh position={position} scale={active ? 1.45 : 1}>
        <sphereGeometry args={[style.noteSize, 12, 12]} />
        <meshBasicMaterial color={color} transparent opacity={passed ? style.opacity * 0.24 : style.opacity} />
      </mesh>
      {track.role === 'lead' && event.eventId.endsWith('0') ? (
        <Text
          position={[position[0], 0.08, position[2]]}
          rotation={[-Math.PI / 2, 0, -angle]}
          fontSize={0.2}
          color={color}
          anchorX="center"
          anchorY="middle"
        >
          ♪
        </Text>
      ) : null}
    </group>
  )
}

function OrbitalScore({
  score,
  currentTime,
  playing,
  trackStyles,
  staffStyle,
}: Pick<MusicSceneProps, 'score' | 'currentTime' | 'playing'> & {
  trackStyles: Record<string, TrackVisualStyle>
  staffStyle: StaffVisualStyle
}) {
  const group = useRef<THREE.Group>(null)
  const staff = useMemo(
    () => Array.from({ length: 9 }, (_, index) => circlePoints(2.72 + index * 0.22)),
    [],
  )
  useFrame((state, delta) => {
    if (!group.current) return
    group.current.rotation.y += delta * (playing ? 0.025 : 0.008)
    group.current.position.y = Math.sin(state.clock.elapsedTime * 0.28) * 0.03 - 0.15
  })
  const progress = currentTime / Math.max(0.001, score.durationSeconds)
  const playheadAngle = progress * Math.PI * 2 - Math.PI / 2
  return (
    <group ref={group}>
      {staff.map((points, index) => (
        <Line
          key={index}
          points={points}
          color={index % 2 ? staffStyle.secondaryColor : staffStyle.primaryColor}
          transparent
          opacity={Math.min(1, staffStyle.opacity + index * 0.008)}
          lineWidth={staffStyle.lineWidth}
        />
      ))}
      {score.tracks.flatMap((track) => track.events.map((event) => (
        <NoteGlyph
          key={event.eventId}
          event={event}
          track={track}
          duration={score.durationSeconds}
          currentTime={currentTime}
          style={trackStyles[track.trackId] ?? {
            trackId: track.trackId,
            label: track.name,
            color: '#d6d2c8',
            noteSize: 0.062,
            lineWidth: 0.9,
            opacity: 0.95,
          }}
        />
      )))}
      <Line
        points={[
          new THREE.Vector3(Math.cos(playheadAngle) * 2.58, 0.07, Math.sin(playheadAngle) * 2.58),
          new THREE.Vector3(Math.cos(playheadAngle) * 4.7, 0.07, Math.sin(playheadAngle) * 4.7),
        ]}
        color="#f0e3c2"
        transparent
        opacity={0.72}
        lineWidth={1.2}
      />
      <mesh position={[Math.cos(playheadAngle) * 4.72, 0.07, Math.sin(playheadAngle) * 4.72]}>
        <sphereGeometry args={[0.06, 14, 14]} />
        <meshBasicMaterial color="#fff4d7" />
      </mesh>
    </group>
  )
}

function SceneContent(props: MusicSceneProps) {
  return (
    <>
      <CameraRig preset={props.visualConfig.cameras[props.cameraView]} />
      <ambientLight intensity={0.35} />
      <OrbitalScore
        score={props.score}
        currentTime={props.currentTime}
        playing={props.playing}
        trackStyles={props.visualConfig.tracks}
        staffStyle={props.visualConfig.staff}
      />
    </>
  )
}

export const MusicScene = memo(function MusicScene(props: MusicSceneProps) {
  return (
    <Canvas
      className="music-canvas"
      camera={{ position: [0, 4.8, 7.6], fov: 42, near: 0.1, far: 60 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
    >
      <SceneContent {...props} />
    </Canvas>
  )
})
