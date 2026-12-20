# SoundWeave

一个本地优先、模块化的音乐识别与环形谱面可视化原型。界面参考 Orbitone 的沉浸式组织方式：画面常驻元素只有顶部导航和底部播放键，其余上传、分析、观测和播放设置均收进折叠面板。

当前包含：

- `AudioSource`、`ScoreEvents`、`BackgroundProfile`、`AnalysisBundle` 标准契约。
- 可替换的 Pipeline Module、Artifact Store、Observation Sink、Module Cache 接口。
- 支持并行分支、失败隔离和部分成功的 DAG 流水线编排器。
- 业务结果与链路观测分离的记录体系。
- 内存和浏览器 IndexedDB 两种本地存储适配器。
- 标准领域事件总线，供 Orbitone、Tune Sprout 和后续下游订阅。
- 播放时钟漂移监控。
- 谱面标准化、背景配置生成和最终 Bundle 组装示例模块。
- React + Three.js 环形谱面、播放头、语义配色和独立 Tune Sprout 生长引擎。
- 桌面端右上角浮层与移动端底部抽屉式控制面板。
- 上传本地音频后，播放时钟直接驱动谱面和面板内进度。
- 每个相机预设可编辑名称、位置、注视点和 FOV；每条乐器轨可独立调整音符颜色、大小、线宽和透明度。
- 环形谱面和 Tune Sprout 生长背景均可调；背景支持 Auto、Plumes、Blossoms、Cosmos、Lotus、Waves、Peony，参数自动保存在本地并可复制为 JSON 回传固定。
- 分析结果可直接导出 Standard MIDI File Type 1，包含速度、拍号、分轨、音高、力度和时值。

## 本地运行

```bash
npm install
npm run dev
```

浏览器打开终端给出的本地地址。公开版本不内置音乐文件；上传音频后会切换到真实音频与本地分析结果。

## GitHub Pages

仓库包含 `.github/workflows/deploy.yml`。推送到 `main` 后，GitHub Actions 会完成检查、构建并发布 `dist/`。首次发布时，在仓库的 `Settings → Pages → Build and deployment` 中将 Source 设为 `GitHub Actions`。

## 验证

```bash
npm install
npm run typecheck
npm test
npm run build
```

更完整的边界与存储说明见 [`docs/architecture.md`](./docs/architecture.md)。

## 浏览器文件分析入口

```ts
import { analyzeBrowserFile } from './src/index.js'

const input = document.querySelector<HTMLInputElement>('input[type="file"]')!

input.addEventListener('change', async () => {
  const file = input.files?.[0]
  if (!file) return

  const result = await analyzeBrowserFile(file, {
    persistOriginal: true,
    allowRemoteProcessing: false,
    onEvent: (event) => console.log(event.type),
  })

  console.log(result.bundle, result.observations)
})
```

当前默认分析器明确标记为 `local-heuristic-fallback`，只用于打通产品链路，不冒充专业分轨或多乐器转谱模型。

视觉参数的 TypeScript 契约和默认值位于 [`src/app/visual/config.ts`](./src/app/visual/config.ts)，MIDI 编码器位于 [`src/export/midi.ts`](./src/export/midi.ts)。

界面入口见 [`src/app/App.tsx`](./src/app/App.tsx)，WebGL 谱面见 [`src/app/visual/MusicScene.tsx`](./src/app/visual/MusicScene.tsx)。

Tune Sprout 背景渲染的正交扩张、持久化线条与视觉世界设计适配自 [ydna564/Tune-Sprout](https://github.com/ydna564/Tune-Sprout)（MIT）；本项目以标准化 `ScoreEvents` 生成可 seek 的确定性视觉事件，后续可替换为实时音频特征输入。许可证信息见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。
