# Orbitone-style UI QA

日期：2026-12-19

## 视觉依据

- 参考页面：<https://orbitone.itsjaydesu.com/>
- 实现页面：<http://127.0.0.1:4173/>
- 桌面主界面截图：[`orbit-layout.png`](./orbit-layout.png)
- 桌面设置面板截图：[`settings-panel.png`](./settings-panel.png)
- 移动端主界面截图：[`mobile-main.png`](./mobile-main.png)
- 移动端设置抽屉截图：[`mobile-settings.png`](./mobile-settings.png)

## 验收结论

- 常驻 UI 仅包含顶部导航与底部中央播放键。
- 上传、分析结果、流水线观测、播放位置、音量和画面设置均已折叠。
- 桌面端面板锚定右上角，移动端切换为底部抽屉。
- 谱面采用 Orbitone 式环形五线/轨道、音符事件、播放头和深色空间背景。
- 播放后按钮由“播放”变为“暂停”，面板内进度从 `0:00` 连续更新。
- 浏览器运行时错误列表为空。

## 自动化验证

- TypeScript 类型检查：通过。
- Node 测试：10/10 通过。
- Vite 生产构建：通过。
- 可访问性树可识别全部四个导航入口与唯一播放按钮。

## 已知后续优化

- Three.js 相关生产 chunk 约 1.34 MB（gzip 约 378 KB）；可在后续通过延迟加载渲染器与场景拆包优化首屏。
- 当前转谱仍是 `local-heuristic-fallback`，界面和数据接口已为 Demucs、MuScriptor/dettato 等真实模型保留替换边界。
