import { createJellyGallery } from './jelly'
import { createScopedThreejs, type MiniappCanvas, type MiniappRuntimeApi } from '@open-dy/threejs'

export interface CanvasInfo { node: MiniappCanvas; width: number; height: number; left: number; top: number }

// 推广页首屏沿用开局蓝色果冻，点击按顺序预览全家族。
const lineup = ['sky', 'spark', 'flame', 'sprout', 'prism'] as const

/** 仅展示果冻和头饰，护盾、碰撞及 AI 由战斗页管理。 */
export function mountWisp(api: MiniappRuntimeApi, info: CanvasInfo) {
  const { node, width, height, left, top } = info
  const THREE = createScopedThreejs(node, { api, displaySize: { width, height, left, top } })
  // 侧边栏预览缩小绘制缓冲区并关闭多重采样，战斗页保持原画质。
  const renderer = new THREE.WebGLRenderer({ antialias: false })
  renderer.setPixelRatio(Math.min(THREE.pixelRatio, 1.5))
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x09132b)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 20)
  const ghost = new THREE.Group()
  scene.add(ghost)
  const gallery = createJellyGallery(THREE)
  const models = new Map<number, ReturnType<typeof gallery.buildJellyFamily>>()
  // 同一造型只创建一次，切换时移除旧模型，避免重复绘制。
  function modelAt(index: number) {
    const cached = models.get(index)
    if (cached) return cached
    const model = gallery.buildJellyFamily(lineup[index], 0)
    models.set(index, model)
    return model
  }
  let index = 0
  let model = modelAt(index)
  ghost.add(model.root)
  let elapsed = 0
  let previous = 0
  let pulse = 0
  // 为上下浮动和点按回弹预留空间，避免光环和触角碰到画布边缘。
  camera.position.z = 3.35 * Math.max(1, height / width)
  function frame(now: number) {
    const dt = Math.min((now - previous) / 1000, 0.05)
    previous = now
    elapsed += dt
    pulse = Math.max(0, pulse - dt * 2)
    model.bodyMat.uniforms.uTime.value = elapsed
    model.handMat.uniforms.uTime.value = elapsed
    model.pose(elapsed, false)
    const blink = Math.min(1, (elapsed % 3.4) / 0.18)
    for (const eye of model.eyes) eye.scale.y = model.eyeScale * (1 - 0.92 * Math.sin(blink * Math.PI))
    ghost.position.y = -0.11 + Math.sin(elapsed * 2) * 0.065
    ghost.rotation.y = Math.sin(elapsed * 1.3) * 0.39
    ghost.rotation.z = Math.sin(elapsed * 1.8) * 0.07
    ghost.scale.setScalar(1 + Math.sin(pulse * Math.PI * 2) * pulse * 0.12)
    renderer.render(scene, camera)
  }
  frame(0)
  renderer.setAnimationLoop(frame)
  return {
    // 点按只切换展示造型，开始游戏仍由独立按钮触发。
    tap() {
      ghost.remove(model.root)
      index = (index + 1) % lineup.length
      model = modelAt(index)
      ghost.add(model.root)
      pulse = 1
    },
    // 每只果冻独有的材质和画布共享资源分别释放。
    dispose() {
      renderer.setAnimationLoop(null)
      for (const member of models.values()) {
        member.bodyMat.dispose()
        member.handMat.dispose()
        member.trim.dispose()
      }
      models.clear()
      gallery.disposeSharedJellyAssets()
      renderer.dispose()
      THREE.dispose()
    },
  }
}
