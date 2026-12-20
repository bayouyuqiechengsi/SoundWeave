import { Check } from '@phosphor-icons/react/Check'
import { CopySimple } from '@phosphor-icons/react/CopySimple'
import { useState } from 'react'
import type { BackgroundProfile } from '../../contracts/background.js'
import type {
  BackgroundVisualTuning,
  CameraPresetConfig,
  CameraView,
  StaffVisualStyle,
  TrackVisualStyle,
  Vector3Tuple,
  VisualTuningConfig,
} from '../visual/config.js'
import { CAMERA_VIEWS } from '../visual/config.js'
import { TUNE_SPROUT_MODE_OPTIONS } from '../tuneSprout/modes.js'
import { resolveTuneSproutMode, TUNE_SPROUT_MODES } from '../tuneSprout/modes.js'

interface VisualSettingsEditorProps {
  config: VisualTuningConfig
  cameraView: CameraView
  profile: BackgroundProfile
  onCamera(view: CameraView): void
  onChange(config: VisualTuningConfig): void
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.append(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange(value: number): void
}) {
  return (
    <label className="compact-range">
      <span>{label}<output>{Number(value.toFixed(step < 0.1 ? 2 : 1))}</output></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  )
}

function VectorEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: Vector3Tuple
  onChange(value: Vector3Tuple): void
}) {
  return (
    <div className="vector-editor">
      <span>{label}</span>
      {(['X', 'Y', 'Z'] as const).map((axis, index) => (
        <label key={axis}>
          <b>{axis}</b>
          <input
            type="number"
            step="0.1"
            value={value[index]}
            onChange={(event) => {
              const next = Number(event.target.value)
              if (!Number.isFinite(next)) return
              const vector: Vector3Tuple = [...value]
              vector[index] = next
              onChange(vector)
            }}
          />
        </label>
      ))}
    </div>
  )
}

function ColorEditor({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  return (
    <label className="color-editor">
      <span>{label}</span>
      <div>
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
        <input type="text" value={value} readOnly aria-label={`${label}十六进制值`} />
      </div>
    </label>
  )
}

export function VisualSettingsEditor({ config, cameraView, profile, onCamera, onChange }: VisualSettingsEditorProps) {
  const [copied, setCopied] = useState<string>()
  const camera = config.cameras[cameraView]
  const resolvedMode = resolveTuneSproutMode(config.background.worldMode, profile)

  const copyConfig = async (label: string, value: unknown) => {
    await copyText(JSON.stringify(value, null, 2))
    setCopied(label)
    window.setTimeout(() => setCopied((current) => current === label ? undefined : current), 1800)
  }

  const updateCamera = (patch: Partial<CameraPresetConfig>) => {
    onChange({
      ...config,
      cameras: { ...config.cameras, [cameraView]: { ...camera, ...patch } },
    })
  }

  const updateTrack = (trackId: string, patch: Partial<TrackVisualStyle>) => {
    const current = config.tracks[trackId]
    if (!current) return
    onChange({
      ...config,
      tracks: { ...config.tracks, [trackId]: { ...current, ...patch } },
    })
  }

  const updateStaff = (patch: Partial<StaffVisualStyle>) => {
    onChange({ ...config, staff: { ...config.staff, ...patch } })
  }

  const updateBackground = (patch: Partial<BackgroundVisualTuning>) => {
    onChange({ ...config, background: { ...config.background, ...patch } })
  }

  return (
    <div className="visual-editor">
      <details className="editor-section" open>
        <summary><span>相机预设</span><small>名称 · 位置 · 视场角</small></summary>
        <div className="editor-section-body">
          <div className="segmented-control camera-tabs">
            {CAMERA_VIEWS.map((view) => (
              <button type="button" className={cameraView === view ? 'is-selected' : ''} key={view} onClick={() => onCamera(view)}>
                {config.cameras[view].name}
              </button>
            ))}
          </div>
          <label className="text-field"><span>视角名称</span><input value={camera.name} onChange={(event) => updateCamera({ name: event.target.value })} /></label>
          <VectorEditor label="相机位置" value={camera.position} onChange={(position) => updateCamera({ position })} />
          <VectorEditor label="注视位置" value={camera.target} onChange={(target) => updateCamera({ target })} />
          <RangeField label="FOV" value={camera.fov} min={20} max={90} step={1} onChange={(fov) => updateCamera({ fov })} />
          <button type="button" className="copy-button" onClick={() => { void copyConfig('camera', camera) }}>
            {copied === 'camera' ? <Check size={15} /> : <CopySimple size={15} />}
            {copied === 'camera' ? '已复制相机参数' : '复制当前相机参数'}
          </button>
        </div>
      </details>

      <details className="editor-section">
        <summary><span>乐器音符</span><small>颜色 · 大小 · 线宽</small></summary>
        <div className="editor-section-body track-style-list">
          {Object.values(config.tracks).map((style) => (
            <details className="track-style-editor" key={style.trackId}>
              <summary><i style={{ backgroundColor: style.color }} /><span>{style.label}</span></summary>
              <div>
                <ColorEditor label="音符颜色" value={style.color} onChange={(color) => updateTrack(style.trackId, { color })} />
                <RangeField label="音符大小" value={style.noteSize} min={0.015} max={0.18} step={0.005} onChange={(noteSize) => updateTrack(style.trackId, { noteSize })} />
                <RangeField label="弧线粗细" value={style.lineWidth} min={0.2} max={4} step={0.1} onChange={(lineWidth) => updateTrack(style.trackId, { lineWidth })} />
                <RangeField label="透明度" value={style.opacity} min={0.1} max={1} step={0.05} onChange={(opacity) => updateTrack(style.trackId, { opacity })} />
              </div>
            </details>
          ))}
          <button type="button" className="copy-button" onClick={() => { void copyConfig('tracks', config.tracks) }}>
            {copied === 'tracks' ? <Check size={15} /> : <CopySimple size={15} />}
            {copied === 'tracks' ? '已复制乐器参数' : '复制全部乐器参数'}
          </button>
        </div>
      </details>

      <details className="editor-section">
        <summary><span>环形乐谱</span><small>轨道颜色 · 粗细</small></summary>
        <div className="editor-section-body">
          <ColorEditor label="主轨道颜色" value={config.staff.primaryColor} onChange={(primaryColor) => updateStaff({ primaryColor })} />
          <ColorEditor label="副轨道颜色" value={config.staff.secondaryColor} onChange={(secondaryColor) => updateStaff({ secondaryColor })} />
          <RangeField label="轨道粗细" value={config.staff.lineWidth} min={0.15} max={3} step={0.05} onChange={(lineWidth) => updateStaff({ lineWidth })} />
          <RangeField label="轨道透明度" value={config.staff.opacity} min={0.05} max={1} step={0.05} onChange={(opacity) => updateStaff({ opacity })} />
          <button type="button" className="copy-button" onClick={() => { void copyConfig('staff', config.staff) }}>
            {copied === 'staff' ? <Check size={15} /> : <CopySimple size={15} />}
            {copied === 'staff' ? '已复制谱面参数' : '复制谱面参数'}
          </button>
        </div>
      </details>

      <details className="editor-section">
        <summary><span>Tune Sprout 背景</span><small>世界 · 强度 · 持续生长</small></summary>
        <div className="editor-section-body">
          <label className="select-field">
            <span>视觉世界</span>
            <select value={config.background.worldMode} onChange={(event) => updateBackground({ worldMode: event.target.value as BackgroundVisualTuning['worldMode'] })}>
              {TUNE_SPROUT_MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === 'auto' ? `Auto · ${TUNE_SPROUT_MODES[resolvedMode].label}` : option.label}
                </option>
              ))}
            </select>
          </label>
          <RangeField label="可见强度" value={config.background.intensity} min={0.1} max={1} step={0.05} onChange={(intensity) => updateBackground({ intensity })} />
          <RangeField label="元素密度" value={config.background.density} min={0.1} max={1} step={0.05} onChange={(density) => updateBackground({ density })} />
          <RangeField label="运动速度" value={config.background.motionSpeed} min={0} max={2} step={0.05} onChange={(motionSpeed) => updateBackground({ motionSpeed })} />
          <RangeField label="世界尺寸" value={config.background.sizeScale} min={0.6} max={1.8} step={0.05} onChange={(sizeScale) => updateBackground({ sizeScale })} />
          <p className="editor-note">
            {config.background.worldMode === 'auto'
              ? `Auto 正在根据当前音乐的风格、能量和速度使用 ${TUNE_SPROUT_MODES[resolvedMode].label}。`
              : '当前为手动固定；选择 Auto 后会根据每次上传音乐的分析结果重新匹配。'}
          </p>
        </div>
      </details>

      <div className="config-footer">
        <span>参数已自动保存在本地</span>
        <button type="button" className="copy-button is-primary" onClick={() => { void copyConfig('all', config) }}>
          {copied === 'all' ? <Check size={15} /> : <CopySimple size={15} />}
          {copied === 'all' ? '全部参数已复制' : '复制全部参数用于回传固定'}
        </button>
      </div>
    </div>
  )
}
