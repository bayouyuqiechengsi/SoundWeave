import { CheckCircle } from '@phosphor-icons/react/CheckCircle'
import { DownloadSimple } from '@phosphor-icons/react/DownloadSimple'
import { FileAudio } from '@phosphor-icons/react/FileAudio'
import { UploadSimple } from '@phosphor-icons/react/UploadSimple'
import { WarningCircle } from '@phosphor-icons/react/WarningCircle'
import { X } from '@phosphor-icons/react/X'
import type { ChangeEvent, ReactNode } from 'react'
import type { BackgroundProfile } from '../../contracts/background.js'
import type { PipelineObservation } from '../../contracts/observability.js'
import type { ScoreEvents } from '../../contracts/score.js'
import type { CameraView } from '../visual/MusicScene.js'
import type { VisualTuningConfig } from '../visual/config.js'
import { VisualSettingsEditor } from './VisualSettingsEditor.js'

export type PanelId = 'project' | 'analysis' | 'observations' | 'settings'

interface ControlPanelProps {
  panel: PanelId
  fileName?: string
  progress: string[]
  analyzing: boolean
  score: ScoreEvents
  profile: BackgroundProfile
  observations: PipelineObservation[]
  cameraView: CameraView
  backgroundEnabled: boolean
  showTitle: boolean
  volume: number
  currentTime: number
  duration: number
  visualConfig: VisualTuningConfig
  errorMessage?: string
  onClose(): void
  onFile(event: ChangeEvent<HTMLInputElement>): void
  onCamera(view: CameraView): void
  onBackground(value: boolean): void
  onShowTitle(value: boolean): void
  onVolume(value: number): void
  onSeek(value: number): void
  onVisualConfig(config: VisualTuningConfig): void
  onExportMidi(): void
}

const EVENT_LABELS: Record<string, string> = {
  'audio.source.created': '读取音频',
  'audio.decoded': '解码 PCM',
  'score.raw.published': '提取音符',
  'score.events.published': '整理谱面',
  'background.profile.published': '生成背景',
  'analysis.bundle.published': '完成分析',
}

function PanelHeader({ children, onClose }: { children: ReactNode; onClose(): void }) {
  return (
    <div className="panel-header">
      <h2>{children}</h2>
      <button type="button" className="panel-close" onClick={onClose} aria-label="关闭面板">
        <X size={18} />
      </button>
    </div>
  )
}

function Toggle({ checked, onChange }: { checked: boolean; onChange(value: boolean): void }) {
  return (
    <button
      type="button"
      className={`toggle${checked ? ' is-on' : ''}`}
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
    >
      <span>{checked ? 'ON' : 'OFF'}</span>
    </button>
  )
}

function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  return `${Math.floor(safe / 60)}:${Math.floor(safe % 60).toString().padStart(2, '0')}`
}

export function ControlPanel(props: ControlPanelProps) {
  if (props.panel === 'project') {
    return (
      <aside className="control-panel" aria-label="上传与项目">
        <PanelHeader onClose={props.onClose}>音乐项目</PanelHeader>
        <label className="upload-drop">
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" onChange={props.onFile} />
          <UploadSimple size={25} />
          <strong>{props.analyzing ? '正在分析…' : '上传音乐'}</strong>
          <span>MP3、WAV、M4A、OGG 或 FLAC</span>
        </label>
        {props.fileName ? (
          <div className="file-row">
            <FileAudio size={19} />
            <div><strong>{props.fileName}</strong><span>原始音频在本地处理</span></div>
          </div>
        ) : null}
        {props.errorMessage ? (
          <div className="analysis-error" role="alert">
            <WarningCircle size={17} weight="fill" />
            <span>{props.errorMessage}</span>
          </div>
        ) : null}
        <div className="stage-list">
          {Object.entries(EVENT_LABELS).map(([type, label]) => {
            const complete = props.progress.includes(type)
            return (
              <div className={`stage-row${complete ? ' is-complete' : ''}`} key={type}>
                {complete ? <CheckCircle size={16} weight="fill" /> : <span className="stage-dot" />}
                <span>{label}</span>
              </div>
            )
          })}
        </div>
      </aside>
    )
  }

  if (props.panel === 'analysis') {
    return (
      <aside className="control-panel" aria-label="分析结果">
        <PanelHeader onClose={props.onClose}>分析结果</PanelHeader>
        <div className="summary-grid">
          <div><span>事件</span><strong>{props.score.quality.noteCount}</strong></div>
          <div><span>速度</span><strong>{Math.round(props.profile.bpm?.value ?? 0)}</strong><small>BPM</small></div>
          <div><span>谱面置信度</span><strong>{Math.round(props.score.quality.overallConfidence * 100)}</strong><small>%</small></div>
          <div><span>背景能量</span><strong>{Math.round(props.profile.globalEnergy * 100)}</strong><small>%</small></div>
        </div>
        <div className="section-label">声部</div>
        <div className="track-list">
          {props.score.tracks.map((track) => (
            <div className="track-row" key={track.trackId}>
              <span
                className={`track-color role-${track.role}`}
                style={{ backgroundColor: props.visualConfig.tracks[track.trackId]?.color }}
              />
              <div><strong>{track.name}</strong><span>{track.role}</span></div>
              <b>{track.events.length}</b>
            </div>
          ))}
        </div>
        <div className="section-label">背景语义</div>
        <p className="profile-copy">
          {[...props.profile.genres, ...props.profile.moods].map((tag) => tag.value).join(' · ') || '等待分析'}
        </p>
        <button type="button" className="analysis-export" onClick={props.onExportMidi}>
          <DownloadSimple size={17} />
          导出分析 MIDI
          <span>Type 1 · {props.score.tracks.length} 轨</span>
        </button>
      </aside>
    )
  }

  if (props.panel === 'observations') {
    return (
      <aside className="control-panel observations-panel" aria-label="观测记录">
        <PanelHeader onClose={props.onClose}>观测记录</PanelHeader>
        <p className="panel-intro">本次运行的模块、耗时、版本和异常，均保存在本地。</p>
        <div className="observation-list">
          {props.observations.length ? props.observations.map((item) => (
            <div className="observation-row" key={item.observationId}>
              {item.status === 'failed'
                ? <WarningCircle size={16} weight="fill" className="status-error" />
                : <CheckCircle size={16} weight="fill" className="status-ok" />}
              <div><strong>{item.operation}</strong><span>{item.producer.moduleVersion}</span></div>
              <time>{Math.round(item.metrics?.totalMs ?? 0)} ms</time>
            </div>
          )) : <div className="empty-panel">上传音乐后显示完整链路记录</div>}
        </div>
      </aside>
    )
  }

  return (
    <aside className="control-panel" aria-label="设置">
      <PanelHeader onClose={props.onClose}>设置</PanelHeader>
      <div className="setting-row"><span>显示标题</span><Toggle checked={props.showTitle} onChange={props.onShowTitle} /></div>
      <div className="setting-row"><span>生成背景</span><Toggle checked={props.backgroundEnabled} onChange={props.onBackground} /></div>
      <label className="range-control">
        <span><b>播放位置</b><output>{formatTime(props.currentTime)} / {formatTime(props.duration)}</output></span>
        <input
          type="range"
          min="0"
          max={Math.max(0.01, props.duration)}
          step="0.01"
          value={Math.min(props.currentTime, props.duration)}
          onChange={(event) => props.onSeek(Number(event.target.value))}
        />
      </label>
      <label className="range-control">
        <span><b>音量</b><output>{Math.round(props.volume * 100)}%</output></span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={props.volume}
          onChange={(event) => props.onVolume(Number(event.target.value))}
        />
      </label>
      <VisualSettingsEditor
        config={props.visualConfig}
        cameraView={props.cameraView}
        profile={props.profile}
        onCamera={props.onCamera}
        onChange={props.onVisualConfig}
      />
    </aside>
  )
}
