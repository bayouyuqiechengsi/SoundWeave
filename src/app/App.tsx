import { Pulse } from '@phosphor-icons/react/Pulse'
import { ChartDonut } from '@phosphor-icons/react/ChartDonut'
import { Camera } from '@phosphor-icons/react/Camera'
import { Pause } from '@phosphor-icons/react/Pause'
import { Play } from '@phosphor-icons/react/Play'
import { SlidersHorizontal } from '@phosphor-icons/react/SlidersHorizontal'
import { UploadSimple } from '@phosphor-icons/react/UploadSimple'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BackgroundProfile } from '../contracts/background.js'
import type { PipelineObservation } from '../contracts/observability.js'
import type { ScoreEvents } from '../contracts/score.js'
import { downloadScoreAsMidi } from '../export/midi.js'
import { downloadElementAsPng } from '../export/screenshot.js'
import { analyzeBrowserFile } from '../runtime/analyzeBrowserFile.js'
import { IndexedDbRepository } from '../storage/indexedDbRepository.js'
import { ControlPanel, type PanelId } from './components/ControlPanel.js'
import { IconButton } from './components/IconButton.js'
import { demoProfile, demoScore } from './demoData.js'
import { TuneSproutCanvas } from './tuneSprout/TuneSproutCanvas.js'
import { MusicScene, type CameraView } from './visual/MusicScene.js'
import {
  createVisualTuningConfig,
  parseStoredVisualTuning,
  type VisualTuningConfig,
} from './visual/config.js'

// Bump the storage namespace whenever the shipped visual baseline changes.
// This prevents an older local edit from silently overriding a newly fixed preset.
const VISUAL_CONFIG_KEY = 'soundweave.visual-tuning.v4'
const PRESET_FILE_NAME = 'SoundWeave Demo'

function initialVisualConfig(): VisualTuningConfig {
  try {
    return createVisualTuningConfig(demoScore, parseStoredVisualTuning(localStorage.getItem(VISUAL_CONFIG_KEY)))
  } catch {
    return createVisualTuningConfig(demoScore)
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  return '音频分析失败，请换一个文件后重试。'
}

export function App() {
  const repository = useMemo(() => new IndexedDbRepository(), [])
  const appRef = useRef<HTMLElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const objectUrlRef = useRef<string | undefined>(undefined)

  const [panel, setPanel] = useState<PanelId | null>(null)
  const [score, setScore] = useState<ScoreEvents>(demoScore)
  const [profile, setProfile] = useState<BackgroundProfile>(demoProfile)
  const [observations, setObservations] = useState<PipelineObservation[]>([])
  const [progress, setProgress] = useState<string[]>([])
  const [fileName, setFileName] = useState(PRESET_FILE_NAME)
  const [audioUrl, setAudioUrl] = useState<string>()
  const [analyzing, setAnalyzing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(demoScore.durationSeconds)
  const [volume, setVolume] = useState(0.82)
  const [cameraView, setCameraView] = useState<CameraView>('orbit')
  const [exportNotice, setExportNotice] = useState<string>()
  const [backgroundEnabled, setBackgroundEnabled] = useState(true)
  const [showTitle, setShowTitle] = useState(false)
  const [visualConfig, setVisualConfig] = useState<VisualTuningConfig>(initialVisualConfig)

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume, audioUrl])

  useEffect(() => {
    try {
      localStorage.setItem(VISUAL_CONFIG_KEY, JSON.stringify(visualConfig))
    } catch {
      // Private browsing or a full quota must not interrupt rendering.
    }
  }, [visualConfig])

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
  }, [])

  const togglePanel = (next: PanelId) => {
    setPanel((active) => active === next ? null : next)
  }

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current
    if (!audio) {
      setErrorMessage('公开版本未内置音乐，请先上传一个音频文件。')
      setPanel('project')
      return
    }
    if (audio.paused) {
      void audio.play().then(() => setIsPlaying(true)).catch((error: unknown) => {
        setErrorMessage(errorText(error))
        setPanel('project')
      })
    } else {
      audio.pause()
      setIsPlaying(false)
    }
  }, [])

  const exportScreenshot = useCallback(() => {
    const app = appRef.current
    if (!app) return
    void downloadElementAsPng(app, `SoundWeave-${fileName.replace(/\.[^.]+$/, '')}`)
      .then(() => {
        setExportNotice('界面截图已导出')
        window.setTimeout(() => setExportNotice(undefined), 2_400)
      })
      .catch((error: unknown) => {
        setErrorMessage(errorText(error))
        setPanel('project')
      })
  }, [fileName])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null)
      if (event.code === 'Space' && event.target === document.body) {
        event.preventDefault()
        togglePlayback()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [togglePlayback])

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setPanel('project')
    setAnalyzing(true)
    setProgress([])
    setObservations([])
    setErrorMessage(undefined)
    setFileName(file.name)
    setIsPlaying(false)
    audioRef.current?.pause()

    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    const nextUrl = URL.createObjectURL(file)
    objectUrlRef.current = nextUrl
    setAudioUrl(nextUrl)
    setCurrentTime(0)

    try {
      const result = await analyzeBrowserFile(file, {
        repository,
        persistOriginal: true,
        allowRemoteProcessing: false,
        onEvent: (domainEvent) => {
          setProgress((items) => items.includes(domainEvent.type) ? items : [...items, domainEvent.type])
        },
      })
      setObservations(result.observations)
      if (!result.bundle?.score || !result.bundle.backgroundProfile) {
        throw new Error(result.errors[0]?.message ?? '分析没有生成完整的谱面与背景数据。')
      }
      const [nextScore, nextProfile] = await Promise.all([
        repository.getJson<ScoreEvents>(result.bundle.score),
        repository.getJson<BackgroundProfile>(result.bundle.backgroundProfile),
      ])
      setScore(nextScore)
      setProfile(nextProfile)
      setDuration(nextScore.durationSeconds)
      setVisualConfig((current) => createVisualTuningConfig(nextScore, current))
    } catch (error) {
      setErrorMessage(errorText(error))
    } finally {
      setAnalyzing(false)
      event.target.value = ''
    }
  }

  const seek = (seconds: number) => {
    const next = Math.max(0, Math.min(seconds, duration))
    if (audioRef.current) audioRef.current.currentTime = next
    setCurrentTime(next)
  }

  const changeVolume = (next: number) => {
    setVolume(next)
    if (audioRef.current) audioRef.current.volume = next
  }

  const progressAngle = `${Math.min(100, currentTime / Math.max(0.01, duration) * 100)}%`

  return (
    <main className="app-shell" ref={appRef}>
      <div className="scene-layer" aria-label="环形音乐谱面可视化">
        {backgroundEnabled ? (
          <TuneSproutCanvas
            score={score}
            profile={profile}
            currentTime={currentTime}
            playing={isPlaying}
            tuning={visualConfig.background}
            camera={visualConfig.cameras[cameraView]}
          />
        ) : null}
        <MusicScene
          score={score}
          currentTime={currentTime}
          cameraView={cameraView}
          playing={isPlaying}
          visualConfig={visualConfig}
        />
      </div>

      <header className="top-navigation">
        <button className="brand" type="button" onClick={() => setPanel(null)} aria-label="SoundWeave 首页">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <span>SoundWeave</span>
        </button>
        <nav className="nav-actions" aria-label="项目工具">
          <IconButton icon={UploadSimple} label="上传音乐" active={panel === 'project'} busy={analyzing} onClick={() => togglePanel('project')} />
          <IconButton icon={ChartDonut} label="分析结果" active={panel === 'analysis'} onClick={() => togglePanel('analysis')} />
          <IconButton icon={Pulse} label="观测记录" active={panel === 'observations'} onClick={() => togglePanel('observations')} />
          <IconButton icon={Camera} label="导出界面截图" onClick={exportScreenshot} />
          <IconButton icon={SlidersHorizontal} label="播放与画面设置" active={panel === 'settings'} onClick={() => togglePanel('settings')} />
        </nav>
      </header>

      {showTitle ? (
        <div className="track-title">
          <span>NOW VISUALIZING</span>
          <strong>{fileName}</strong>
        </div>
      ) : null}

      {panel ? (
        <ControlPanel
          panel={panel}
          progress={progress}
          analyzing={analyzing}
          score={score}
          profile={profile}
          observations={observations}
          cameraView={cameraView}
          backgroundEnabled={backgroundEnabled}
          showTitle={showTitle}
          volume={volume}
          currentTime={currentTime}
          duration={duration}
          visualConfig={visualConfig}
          onClose={() => setPanel(null)}
          onFile={(event) => { void handleFile(event) }}
          onCamera={setCameraView}
          onBackground={setBackgroundEnabled}
          onShowTitle={setShowTitle}
          onVolume={changeVolume}
          onSeek={seek}
          onVisualConfig={setVisualConfig}
          onExportMidi={() => downloadScoreAsMidi(score, fileName)}
          fileName={fileName}
          {...(errorMessage !== undefined ? { errorMessage } : {})}
        />
      ) : null}

      <button
        className="play-control"
        type="button"
        onClick={togglePlayback}
        aria-label={isPlaying ? '暂停' : '播放'}
        style={{ '--play-progress': progressAngle } as React.CSSProperties}
      >
        <span>{isPlaying ? <Pause size={22} weight="fill" /> : <Play size={22} weight="fill" />}</span>
      </button>

      {exportNotice ? <div className="export-toast" role="status">{exportNotice}</div> : null}

      {audioUrl ? (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(event) => {
            const nextDuration = event.currentTarget.duration
            if (Number.isFinite(nextDuration)) setDuration(nextDuration)
          }}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
        />
      ) : null}
    </main>
  )
}
