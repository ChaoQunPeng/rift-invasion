import Taro from '@tarojs/taro'
import type { mountWisp } from './wisp'

type Model = ReturnType<typeof mountWisp>
type Sample = { x: number; y: number; t: number; result: number }
type Frame = { data: ArrayBuffer; width: number; height: number }
type Listener = { start(): void; stop(): void }

// 兴趣卡的陀螺仪间隔是毫秒，回调 t 也是毫秒，与通用 Taro 类型有差异。
const device = Taro as unknown as {
  startGyroscope(options: { interval: number; success(): void; fail(error: {errMsg: string}): void }): void
  onGyroscopeChange(fn: (sample: Sample) => void): void
  offGyroscopeChange(fn: (sample: Sample) => void): void
  stopGyroscope(): void
  createCameraContext(): { onCameraFrame(fn: (frame: Frame) => void): Listener }
}

// 按竖屏手机局部角速度积分，丢弃宿主报告无效的样本，校准时重置视角。
export function trackMotion(model: Model, report: (s: string) => void, fail: (s: string) => void) {
  let active = true
  let last = 0
  let received = false
  function sample(s: Sample) {
    if (!active || s.result === -1) return
    if (last) {
      const dt = Math.min(100, Math.max(0, s.t - last)) / 1000
      model.aimMotion(s.y * dt, s.x * dt)
    }
    // 只在收到首个有效样本时点亮状态，避免周期性刷新 HUD。
    if (!received) {
      received = true
      report('体感已连接')
    }
    last = s.t
  }
  device.onGyroscopeChange(sample)
  device.startGyroscope({
    // 抖音陀螺仪最小采样间隔为 50ms，低于该值会启动失败。视角由渲染循环逐帧平滑更新。
    interval: 50,
    success() { if (!active) device.stopGyroscope() },
    fail(error) {
      if (active) fail(error.errMsg)
    },
  })
  // 取消对应监听，避免返回页面后叠加旋转。
  return () => {
    active = false
    device.offGyroscopeChange(sample)
    device.stopGyroscope()
  }
}

// 仅合成模式订阅相机帧并向 WebGL 上传纹理。
export function trackFrames(model: Model, report: (s: string) => void, fail: (s: string) => void) {
  let active = true
  let received = false
  const listener = device.createCameraContext().onCameraFrame(({ data, width, height }) => {
    if (!active) return
    try {
      model.receive(data, width, height)
      if (!received) {
        received = true
        report('实时帧 · ' + width + '×' + height)
      }
    } catch (error) {
      fail(String(error))
    }
  })
  listener.start()
  // 停止后不保留最后一帧。
  return () => {
    active = false
    model.clearCamera()
    listener.stop()
  }
}
