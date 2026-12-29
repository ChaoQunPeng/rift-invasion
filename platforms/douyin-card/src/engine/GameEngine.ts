import type { ScopedThreejs, ThreeScene, ThreePerspectiveCamera } from '@open-dy/threejs'
import { createCombat, endlessWave, MAX_HEALTH, MAGAZINE_SIZE, type RadarBlip, type EdgeIndicator } from './shared'

// 页面只接收战局快照，不持有模型、相机或射线对象。
export const initialHud = {
  health: MAX_HEALTH, ammo: MAGAZINE_SIZE, reload: false, seconds: 0, wave: 1,
  kills: 0, score: 0, hurt: false, hit: false, mode: '手动',
  blips: [] as RadarBlip[], indicators: [] as (EdgeIndicator & { left: number; top: number })[],
}
export type Hud = typeof initialHud

// 由平台的唯一画布循环驱动；核心只接收场景、姿态和秒数。
export function createEndless(three: ScopedThreejs, scene: ThreeScene, camera: ThreePerspectiveCamera,
  publish: (state: Hud) => void) {
  const core = createCombat(three)
  const enemies = new core.EnemyManager(scene)
  const weapon = new core.WeaponSystem(camera)
  const particles = new core.ParticleSystem(scene)
  particles.setQuality('medium')
  const radar = new core.RadarSystem()
  const modes = ['手动', '辅助', '自动']
  const settings = { aimAssist: false, autoFire: false, levels: core.emptyLevels }
  let mode = 0
  let health = MAX_HEALTH
  let elapsed = 0
  let kills = 0
  let score = 0
  let hurt = 0
  let hit = 0
  let hudTime = 0
  let pendingShot = false
  let pressed = false

  // 雷达与命中读取同一相机；方向在引擎内换算为屏幕位置。
  function sync() {
    hudTime = 0
    const { blips, indicators } = radar.compute(camera, enemies.getEnemies())
    const arrows = indicators.map(item => ({
      ...item, left: 50 + 43 * Math.sin(item.angle), top: 50 - 26 * Math.cos(item.angle),
    }))
    publish({ blips, indicators: arrows, health, kills, score, wave: endlessWave(elapsed),
      seconds: Math.floor(elapsed), ammo: weapon.getAmmo(), reload: weapon.getIsReloading(),
      hurt: hurt > 0, hit: hit > 0, mode: modes[mode] })
  }

  // 切后台、死亡及重开时取消未消费的短按和持续开火。
  function release() {
    pressed = false
    pendingShot = false
    weapon.setTriggerHeld(false)
  }

  // 保留玩家的开火偏好，复用场景和粒子池。
  function restart() {
    release()
    enemies.reset()
    particles.clear()
    weapon.reset(0x1e1b4b)
    health = MAX_HEALTH
    elapsed = kills = score = hit = hurt = 0
    sync()
  }
  restart()

  // 沿用 H5 每 20 秒一波的曲线。致命攻击立即结算，避免死亡帧继续射击。
  function update(dt: number) {
    if (!health) return
    elapsed += dt
    hudTime += dt
    hurt = Math.max(0, hurt - dt)
    hit = Math.max(0, hit - dt)
    const events = enemies.update(dt, Math.min(1, (endlessWave(elapsed) - 1) / 8), null)
    for (const spawn of events.spawns) particles.spawnRift(spawn.position, spawn.giant)
    for (const attack of events.attacks) {
      health = Math.max(0, health - attack.damage)
      hurt = 0.32
    }
    if (!health) {
      release()
      return sync()
    }
    // 先刷新敌人碰撞体矩阵，再用本帧准星射线检测。
    scene.updateMatrixWorld()
    const held = pendingShot
    pendingShot = false
    if (held) weapon.setTriggerHeld(true)
    const { shot } = weapon.update(dt, enemies, settings)
    if (held && !pressed) weapon.setTriggerHeld(false)
    if (shot) {
      if (shot.missPoint) particles.spawnBeam(shot.muzzlePos, shot.missPoint, false)
      for (const impact of shot.impacts) {
        hit = 0.16
        particles.spawnBeam(impact.origin, impact.point, true)
        particles.spawnHitSparks(impact.point)
        if (impact.isKill) {
          kills++
          score += impact.enemy.config.scoreValue
          particles.spawnDeathExplosion(impact.enemy.root.position)
        }
      }
    }
    particles.updateRifts(dt)
    particles.update(dt)
    if (hudTime >= 0.1) sync()
  }

  return {
    update, release, restart,
    // 两帧之间已松开的轻触也能发射一次，取消触摸时由 release 清空。
    trigger(value: boolean) {
      pressed = value
      if (value && health) pendingShot = true
      weapon.setTriggerHeld(value && health > 0)
    },
    reload() { if (health) weapon.startReload() },
    // 手动优先，自动模式由原武器系统判定有效目标。
    cycleMode() {
      mode = (mode + 1) % modes.length
      settings.aimAssist = mode === 1
      settings.autoFire = mode === 2
      sync()
    },
    // 先释放实例，再释放场景共享资源。
    dispose() {
      release()
      particles.dispose()
      weapon.dispose()
      enemies.dispose()
      core.disposeBugArmor()
    },
  }
}
