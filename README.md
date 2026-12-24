# 《异界入侵》（Rift Invasion）

基于 **Three.js + React + TypeScript + Vite** 开发的移动端浏览器 **AR 体感射击游戏原型**。

开启手机后置摄像头将现实空间作为背景，通过 **DeviceOrientation API** 实现真实 3DoF 体感转向（水平 360°、抬头低头、手机倾斜），在玩家周围的三维空间中生成程序化异界怪物。玩家必须真实转动手机寻找、瞄准并击杀逼近的怪物，坚持生存 60 秒。

---

## 一、快速启动

```bash
cd /Users/qf-fe/code/rift-invasion
npm install

# 1. 桌面端开发启动（HTTP）
npm run dev

# 2. 手机真机 HTTPS 测试启动（内置自签名证书）
npm run dev:https

# 3. 生产构建
npm run build
```

---

## 二、桌面调试方法

在电脑浏览器访问 `http://localhost:5173`，点击首页的 **「启动桌面调试模式（鼠标拖动视角）」**：

- **鼠标左键按住拖动**：水平 360° 转向 + 抬头/低头观察。
- **鼠标左键点击画面** 或 **点击/长按右下角射击按钮**：开火射击（长按支持连发）。
- **R 键** 或 **换弹按钮**：手动换弹。
- **C 键** 或 **右上角 `⌖` 按钮**：重新校准朝向。
- **D 键** 或 **右上角 `⚙` 按钮**：打开/关闭开发调试面板。
- **Esc 键** 或 **右上角 `⏸` 按钮**：暂停 / 继续游戏。
- **桌面摄像头测试**：首页可勾选「桌面模式同时开启摄像头背景测试」，或在调试面板中随时切换。
- **第一阶段固定靶验证模式**：在调试面板中开启「固定靶测试」，会在前、后、左、右、左上、右上六个方向生成 6 个静止怪物靶标，方便验证 360° 空间坐标与体感朝向。

---

## 三、手机 HTTPS 真机测试方法

手机浏览器调用后置摄像头（`getUserMedia`）和方向传感器（`DeviceOrientationEvent`）**必须在 HTTPS 安全上下文中运行**。

### 方式 A：内置局域网 HTTPS（推荐快速测试）

1. 确保手机与开发机处于同一局域网（同一 Wi-Fi）。
2. 运行：
   ```bash
   npm run dev:https
   ```
3. 终端会输出类似 `https://192.168.x.x:5173/` 的局域网地址。
4. 在手机浏览器（iOS Safari / Android Chrome）打开该地址。
5. 首次访问会提示自签名证书不受信任：
   - **iOS Safari**：点击「显示详细信息」→「访问此网站」。
   - **Android Chrome**：点击「高级」→「继续前往…（不安全）」。
6. 点击页面中的 **「启动 AR 体感模式（手机推荐）」**，依次允许摄像头与动作传感器权限。

### 方式 B：内网穿透（免证书弹窗，推荐多人/长期真机测试）

使用 `ngrok`、`cloudflared` 或 `localtunnel` 将本地 5173 端口暴露为正式 HTTPS 域名：

```bash
npm run dev
# 另开终端
npx cloudflared tunnel --url http://localhost:5173
```

---

## 四、iOS 与 Android 权限处理说明

### iOS Safari (iOS 13+)

- **方向传感器权限**：iOS Safari 强制要求调用 `DeviceOrientationEvent.requestPermission()`，且**必须在用户主动点击事件（click/tap）中触发**。本项目在点击「启动 AR 体感模式」时同步触发该请求。
- **摄像头权限**：通过 `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })` 请求后置摄像头；`<video>` 元素已配置 `playsInline`、`muted`、`autoplay` 与 `webkit-playsinline` 以满足 iOS 自动播放策略。
- **音频解锁**：Web Audio API `AudioContext` 在用户点击开始按钮或操作射击键时自动 `resume()` 解锁。
- **若误点了拒绝**：在 iOS Safari 中关闭当前标签页并重新打开，或前往「设置 → Safari 浏览器 → 摄像头 / 动作与方向访问」重新开启。

### Android Chrome

- **方向传感器权限**：Android Chrome 在 HTTPS 下无需显式弹窗，直接监听 `deviceorientation` 事件即可获取 `alpha / beta / gamma`。
- **摄像头权限**：首次点击开始时弹出系统摄像头授权弹窗，选择允许即可。
- **自动降级**：若摄像头或方向传感器被拒绝/不支持，界面会展示清晰错误提示，并允许自动回退到拖动视角与虚拟战术空间，保证原型依然可玩。

---

## 五、架构说明

游戏逻辑与 React UI 彻底解耦，所有 3D 渲染、物理运动和传感器读取均运行在独立的 `src/engine/` 模块中：

```text
src/
├── types/game.ts                       # 公共类型定义
├── state/GameState.ts                  # Zustand 状态（仅在变化或节流时同步 UI）
├── engine/
│   ├── GameEngine.ts                   # 游戏主循环、deltaTime、后台暂停、自适应画质
│   ├── SceneManager.ts                 # Three.js 透明渲染器、灯光、桌面虚拟测试空间
│   ├── CameraBackground.ts             # 后置摄像头流管理与资源释放
│   ├── DeviceOrientationController.ts  # 真实 3DoF 传感器四元数转换、屏幕补偿、无跳变校准
│   ├── CameraController.ts             # AR 体感与桌面拖动视角统一控制 + 后坐力/受击震动
│   ├── Enemy.ts                        # 三种程序化 3D 怪物（浮游魔眼 / 虚空异虫 / 能量聚合体）
│   ├── EnemyManager.ts                 # 360° 空间生成、难度曲线、固定靶验证模式
│   ├── WeaponSystem.ts                 # 程序化能量武器、中心准星 Raycaster、弹匣与换弹
│   ├── ParticleSystem.ts               # 异次元裂缝、能量弹道、命中火花、死亡爆炸与溶解
│   ├── RadarSystem.ts                  # 360° 水平雷达与屏幕边缘红色方向指示器
│   └── AudioManager.ts                 # Web Audio API 程序化音效 + HRTF 3D 空间音频
├── components/
│   ├── HomeScreen.tsx                  # 首页、权限状态、操作指南与安全提示
│   ├── HUD.tsx                         # 科幻战术 HUD（血量/倒计时/准星/雷达/射击键）
│   ├── PauseModal.tsx                  # 暂停弹窗与重新校准入口
│   ├── ResultScreen.tsx                # 胜利/失败结算与战斗统计
│   └── DebugPanel.tsx                  # 开发调试与传感器原始数据面板
└── styles/game.css                     # 科幻 HUD 样式与移动端安全区适配
```

---

## 六、核心功能验收清单

### 已在代码与桌面构建中完成并验证

- [x] 三层渲染结构：底层 `<video>` 摄像头画面 + 中层透明 Three.js 场景 + 顶层科幻 HUD。
- [x] 后置摄像头调用、宽高比保持（`object-fit: cover`）、无镜像拉伸、异常提示、离开游戏时释放 Track。
- [x] `DeviceOrientationController`：基于四元数的 `alpha / beta / gamma` 转换、屏幕方向补偿、无 0°/360° 跳变的水平朝向校准、指数平滑插值、iOS `requestPermission` 流程。
- [x] 三种程序化怪物（浮游魔眼、虚空异虫、能量聚合体），独立世界坐标、独立生命值/移速/伤害、受击闪烁、死亡动画。
- [x] 第一人称射击系统：固定中心准星、点击/长按连发、射速限制、30 发弹匣、自动与手动换弹、命中提示、浮动伤害数字、后坐力、能量弹道、枪口闪光。
- [x] 空间感知辅助：360° 小型雷达、屏幕边缘红色危险方向箭头、Web Audio HRTF 3D 空间音效。
- [x] 60 秒限时生存循环、难度递增、胜利/失败结算统计、后台切出自动暂停、帧率自适应降质。
- [x] 桌面调试模式（鼠标拖动、点击射击、R 换弹、FPS/方向/传感器原始数据面板、6 方向固定靶验证模式）。
- [x] TypeScript 严格检查与 Vite 生产构建通过。

### 仍需在手机真机上实际验证的项目

- [ ] **iOS Safari 真机验证**：确认 HTTPS 下 `DeviceOrientationEvent.requestPermission()` 授权弹窗、后置摄像头 `playsInline` 自动播放及 `AudioContext` 解锁行为。
- [ ] **Android Chrome 真机验证**：确认不同机型（华为/小米/Pixel 等）后置主摄选取及水平 360° 转向流畅度。
- [ ] **真实 3DoF 空间一致性验证**：在调试面板开启「固定靶测试」，向右转 90°/180° 确认前方目标离开视野、转回原方向重新出现、跨越 0°/360° 无跳变，以及横竖屏切换补偿。
- [ ] **移动端长时性能验证**：在主流手机上连续游玩 2~3 局，确认帧率表现（目标 60 FPS）、发热控制与自适应画质降级策略。
