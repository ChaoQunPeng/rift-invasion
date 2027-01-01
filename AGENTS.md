# AGENTS.md — 《异界入侵》（Rift Invasion）开发规范与架构红线

## 修改前的确认规则

本项目以本节替代全局第 2 条中默认直接修改的约定。

- 用户描述问题、反馈体验、提出想法或讨论需求时，只做只读检查、分析和方案讨论，不修改任何文件。
- 只有用户明确要求实施、修改、修复或执行，或明确确认执行具体方案后，才可在授权范围内修改。仅表示理解或认可（如“好的”）不视为授权执行。
- 涉及尚未明确的玩法机制、数值平衡、架构调整等设计决策，或执行中发现需要用户决定的问题时，先说明问题和建议，等待用户确认后再进行相关修改。

本项目当前处于 **H5 单工程快速迭代打磨阶段**，后续将拆分为 **H5 扫码即玩 + 微信小程序 + 抖音小程序** 三端发行（不做原生 App）。

所有后续功能开发、重构与优化，必须严格遵守以下架构红线，确保未来拆分三端时核心引擎可零成本复用。

---

## 一、核心架构红线（为三端拆分预留边界）

### 1. 游戏核心逻辑与 UI 彻底解耦
- 所有游戏玩法、物理运动、碰撞判定、怪物 AI、武器射击、数值平衡、粒子特效、雷达计算，**必须全部写在 `src/engine/` 中**。
- **严禁**在 React 组件（`src/components/`）中编写战斗逻辑、定时器刷怪、射线检测或直接操作 Three.js 场景对象。
- React UI 层只允许做两件事：
  1. 订阅 `src/state/GameState.ts` 的纯数据状态进行渲染。
  2. 调用 `GameEngine` 暴露的薄命令接口（如 `setTriggerHeld`、`triggerReload`、`recalibrate`）。

### 2. 平台相关 API 严格隔离在适配器层
未来移植微信/抖音小程序时，将只替换底层平台模块。因此：
- **严禁**在 `Enemy.ts`、`EnemyManager.ts`、`WeaponSystem.ts`、`ParticleSystem.ts`、`RadarSystem.ts` 等核心玩法模块中直接访问 `window`、`document`、`navigator`、`HTMLVideoElement` 或 `AudioContext`。
- 浏览器/设备特有 API 只允许存在于以下平台隔离文件中：
  - 摄像头流：`src/engine/CameraBackground.ts`（未来小程序替换为 `<camera>` / `VKSession`）
  - 陀螺仪/方向传感器：`src/engine/DeviceOrientationController.ts`（未来小程序替换为 `wx.startDeviceMotionListening` / `tt.startDeviceMotionListening`）
  - 音频引擎：`src/engine/AudioManager.ts`（未来小程序替换为 `wx.createWebAudioContext` / `tt.createWebAudioContext`）
  - 渲染器挂载与输入绑定：`src/engine/SceneManager.ts`、`src/engine/CameraController.ts`
  - 存储、震动、视口与生命周期：`src/engine/PlatformAdapter.ts`（未来小程序替换为 `wx.getStorageSync` / `wx.vibrateShort` / `wx.onHide` 等）

### 3. UI 保持极简、纯数据驱动，便于迁移至 WXML / TTML
- HUD 与弹窗仅依赖 `GameState` 的扁平字段，不引入重型桌面 UI 组件库或依赖复杂 DOM API 的第三方动效库。
- 避免大面积不透明卡片遮挡摄像头画面；所有界面必须适配手机竖屏与安全区域（`env(safe-area-inset-*)`）。

### 4. 3D 资源与渲染兼容性
- 优先使用 **Three.js 程序化建模、基础几何体、Shader 与粒子系统**；如引入外部模型，统一使用轻量 `.glb` 格式。
- 避免依赖仅桌面 WebGL2 支持的高级后处理管线，确保在低端手机 WebView 与微信/抖音小程序 WebGL 环境中可稳定运行。

---

## 二、移动端性能与状态管理约束

- **禁止每帧触发 React 重渲染**：高频计算（如雷达点位、边缘指示器、FPS 遥测）必须在 `GameEngine` 中节流后再同步到 `GameState`；血量、弹药、分数仅在数值变化时同步。
- **禁止在 `update(dt)` 主循环中频繁 `new THREE.Vector3/Quaternion/Euler`**：所有临时数学对象必须声明为类成员并复用。
- **复用几何体与材质**：同类怪物、弹道、裂缝应尽量共享 `BufferGeometry`，销毁对象时必须正确释放 `geometry`、`material`、`MediaStream`、事件监听与 `requestAnimationFrame`。
- **帧率无关**：所有移动、动画、冷却、倒计时必须基于 `deltaTime`（并做上限钳制，防止切后台回来瞬移）。
- **页面生命周期**：页面切后台（`visibilitychange`）时必须自动暂停游戏并松开开火状态。

---

## 三、开发与验证约定

- 桌面调试模式（鼠标拖动 + 点击射击 + `R` 换弹 + `D` 调试面板 + 固定靶测试）与手机真实 AR 体感模式必须**共用同一套 `GameEngine` 逻辑**，禁止为桌面端单独写一套假玩法。
- 每次修改完成后需确保 `npm run build`（`tsc && vite build`）零报错通过。
