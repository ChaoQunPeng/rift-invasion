import { LIVE_CAMERA_ENABLED } from './cardScene'
import { createStarfield } from './starfield'
import { createScopedThreejs, type MiniappCanvas, type MiniappRuntimeApi } from '@open-dy/threejs'

export interface CanvasInfo { node: MiniappCanvas; width: number; height: number; left: number; top: number }

import { createEndless, type Hud, type Profile, type SoundCue } from './GameEngine'

// 兴趣卡专用 Canvas V2 挂载点，星空与战场共用观察视角。
export function mountWisp(api: MiniappRuntimeApi, info: CanvasInfo, publish: (state: Hud) => void, profile: Profile, save: (value: Profile) => void,
  sound: (cue: SoundCue) => void) {
  const { node, width, height, left, top } = info
  const THREE = createScopedThreejs(node, { api, displaySize: { width, height, left, top } })
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: LIVE_CAMERA_ENABLED })
  renderer.setPixelRatio(Math.min(THREE.pixelRatio, 2))
  renderer.setSize(width, height, false)
  // 虚拟模式使用不透明深蓝底，不需要与原生图层合成。
  renderer.setClearColor(0x060923, LIVE_CAMERA_ENABLED ? 0 : 1)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(65, width / height, 0.05, 120)
  const key = new THREE.DirectionalLight(0xffffff, 1.55)
  key.position.set(6, 12, 8)
  // 与原版相同的紫色轮廓光让枪身与暗色背景分离。
  const rim = new THREE.DirectionalLight(0xe879f9, 1.05)
  rim.position.set(-8, -4, -10)
  scene.add(camera, rim, key, new THREE.HemisphereLight(0xbdf6ff, 0x4c1d95, 1.15))
  const game = createEndless(THREE, scene, camera, publish, profile, save, sound)
  // 首次进入战斗才创建星空，首页不占用额外显存。
  let sky: ReturnType<typeof createStarfield> | undefined
  // 准星由 HUD 统一绘制，避免与 WebGL 白色圆环重叠。
  let previous = 0
  let yaw = 0
  let pitch = 0
  let paused = true
  // 同一分辨率复用纹理，最新相机帧在下一次渲染时上传 GPU。
  function newTexture(data: Uint8Array, w: number, h: number) {
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.flipY = true
    tex.magFilter = tex.minFilter = THREE.LinearFilter
    const crop = (width / height) / (w / h)
    tex.repeat.set(Math.min(1, crop), Math.min(1, 1 / crop))
    tex.offset.set((1 - tex.repeat.x) / 2, (1 - tex.repeat.y) / 2)
    return tex
  }
  let texture: ReturnType<typeof newTexture> | undefined
  // 停止摄像头时立即丢弃实景数据，普通射击仍可继续。
  function clearCamera() {
    scene.background = null
    texture?.dispose()
    texture = undefined
  }
  // 位移以弧度表示，拖动与陀螺仪共用同一视角。
  function aim(dx: number, dy: number) {
    yaw += dx
    pitch = Math.max(-1.45, Math.min(1.45, pitch + dy))
    camera.rotation.set(pitch, yaw, 0, 'YXZ')
  }
  // 恢复首帧清空时间差，后台时长不计入波次和冷却。
  function frame(now: number) {
    if (paused) return
    const dt = previous ? Math.min(0.05, Math.max(0, (now - previous) / 1000)) : 0
    previous = now
    sky?.update(dt)
    game.update(dt)
    renderer.render(scene, camera)
  }
  return {
    ...game,
    // 隐藏保留本局，卸载才销毁整个画布。
    pause() {
      paused = true
      game.release()
      renderer.setAnimationLoop(null)
    },
    resume() {
      if (!paused) return
      if (!LIVE_CAMERA_ENABLED && !sky) sky = createStarfield(THREE, scene)
      previous = 0
      paused = false
      renderer.setAnimationLoop(frame)
    },
    aim, clearCamera,
    // 帧格式来自 CameraContext.onCameraFrame，按中心裁切保持比例。
    receive(data: ArrayBuffer, w: number, h: number) {
      if (!LIVE_CAMERA_ENABLED) return
      const pixels = new Uint8Array(data)
      if (!texture || texture.image.width !== w || texture.image.height !== h) {
        texture?.dispose()
        texture = newTexture(pixels, w, h)
        scene.background = texture
      } else {
        texture.image.data = pixels
      }
      texture.needsUpdate = true
    },
    // 校准只改变观察方向，不移动战场内目标。
    reset() {
      yaw = pitch = 0
      aim(0, 0)
    },
    // 退出页面时释放场景及相机纹理。
    dispose() {
      renderer.setAnimationLoop(null)
      clearCamera()
      sky?.dispose()
      game.dispose()
      renderer.dispose()
      THREE.dispose()
    },
  }
}
