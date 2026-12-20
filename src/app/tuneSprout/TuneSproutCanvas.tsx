import { memo, useEffect, useMemo, useRef } from 'react'
import type { BackgroundProfile } from '../../contracts/background.js'
import type { ScoreEvents } from '../../contracts/score.js'
import type { BackgroundVisualTuning, CameraPresetConfig } from '../visual/config.js'
import { TuneSproutEngine } from './engine.js'
import { generateTuneSproutEvents } from './events.js'
import { resolveTuneSproutMode } from './modes.js'

interface TuneSproutCanvasProps {
  score: ScoreEvents
  profile: BackgroundProfile
  currentTime: number
  playing: boolean
  tuning: BackgroundVisualTuning
  camera: CameraPresetConfig
}

export const TuneSproutCanvas = memo(function TuneSproutCanvas({
  score,
  profile,
  currentTime,
  playing,
  tuning,
  camera,
}: TuneSproutCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<TuneSproutEngine | undefined>(undefined)
  const mode = resolveTuneSproutMode(tuning.worldMode, profile)
  const events = useMemo(
    () => generateTuneSproutEvents(score, profile, mode, tuning.density, tuning.sizeScale),
    [mode, profile, score, tuning.density, tuning.sizeScale],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = new TuneSproutEngine(canvas, {
      mode,
      intensity: tuning.intensity,
      motionSpeed: tuning.motionSpeed,
      events,
      energy: profile.globalEnergy,
      camera,
    })
    engineRef.current = engine
    return () => {
      engineRef.current = undefined
      engine.dispose()
    }
  }, [events, mode, profile.globalEnergy, tuning.intensity, tuning.motionSpeed])

  useEffect(() => {
    engineRef.current?.setPlayback(currentTime, playing)
  }, [currentTime, playing])

  useEffect(() => {
    engineRef.current?.setCameraPreset(camera)
  }, [camera])

  return <canvas ref={canvasRef} className="tune-sprout-canvas" aria-hidden="true" />
})
