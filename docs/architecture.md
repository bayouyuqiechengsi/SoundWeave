# 模块边界与本地记录策略

## 数据与观测分离

- 业务 Artifact 保存音频、模型原始输出、`ScoreEvents`、`BackgroundProfile` 和 `AnalysisBundle`。
- `PipelineObservation` 只保存 Artifact 引用、模块/模型/配置版本、耗时、错误和质量摘要。
- 大数据不进入事件总线；事件只发布引用和小型结构。

## Artifact 生命周期

必须长期保留：原始音频（用户可关闭）、标准化谱面、背景配置、最终 Bundle、版本、错误和质量警告。

可按配额清理：解码 PCM、分轨、逐帧频谱、embedding 和成功运行的详细调试数据。

只在内存流转：当前 AudioFrame、GPU buffer、活动音符索引、粒子状态和麦克风 Ring Buffer。

## 推荐采样

- 业务结果、失败、超时、低置信度记录：100%。
- 模块级 Span：100%。
- 渲染帧和时钟数据：正常状态按秒聚合，异常状态完整保留。
- 实时 PCM：内存保留最近 10–30 秒；发生错误时固化错误前后窗口。

## 下游接入

下游实现 `DomainEventBus.subscribe()`，订阅 `score.events.published`、`background.profile.published` 或 `analysis.bundle.published`。Orbitone 和 Tune Sprout 只消费标准 Artifact，不导入识别模型代码。

## 下一阶段适配器

已完成：浏览器文件接入、Web Audio 解码、可移植 Float32 PCM Artifact、低层特征摘要和明确标记的本地 fallback 转谱。

后续适配顺序：

1. `MicrophoneAudioSourceAdapter` 与 AudioWorklet Ring Buffer。
2. Demucs 服务端分轨适配器。
3. MuScriptor/dettato 转谱适配器。
4. 正式音频风格与情绪模型适配器。
5. Orbitone `ScoreEvents` 渲染适配器。
6. Tune Sprout `BackgroundProfile` 渲染适配器。
