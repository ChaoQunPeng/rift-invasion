import type { ScopedThreejs, ThreeScene, ThreePerspectiveCamera } from '@open-dy/threejs'
import { createCombat, endlessWave, MAX_HEALTH, MAGAZINE_SIZE, COMBO_SECONDS, comboMultiplier,
  emptyLevels, PULSE_COST, rateMatch, type bestiary,
  type RadarBlip, type EdgeIndicator } from './shared'

// 核心只发送战斗事件，宿主负责合成和播放。
export type SoundCue = 'shot' | 'hit' | 'crit' | 'kill' | 'reload' | 'ready' | 'hurt' | 'pulse' | 'death' | 'pickup' | 'block'
type Species = keyof typeof bestiary
type Phase = 'home' | 'playing' | 'paused' | 'archive' | 'dying' | 'result'
type Damage = { id: number; expires: number; x: number; y: number; text: string; kind: string }
export type Profile = { aimAssist: boolean; autoFire: boolean; record: number; longest: number; discovered: Species[] }
export const blankProfile: Profile = { aimAssist: false, autoFire: false, record: 0, longest: 0, discovered: [] }

// 只将可序列化的战局快照交给 Taro，避免跨层暴露 Three 对象。
export const initialHud = {
  phase: 'home' as Phase, profile: blankProfile, levels: emptyLevels,
  aimAssist: false, autoFire: false, health: MAX_HEALTH, ammo: MAGAZINE_SIZE,
  maxAmmo: MAGAZINE_SIZE, barriers: 0, attack: 0, pellets: 1, burst: 0, notice: '',
  reload: false, progress: 0, seconds: 0, wave: 1, kills: 0, score: 0, hurt: false,
  combo: 0, comboRatio: 0, multiplier: 1, bestCombo: 0, charge: 0, shots: 0, hits: 0, crits: 0,
  accuracy: 0, rating: rateMatch(false, 0, 0), marker: '', sequence: 0, pulse: 0,
  damage: [] as Damage[], blips: [] as RadarBlip[],
  indicators: [] as (EdgeIndicator & { left: number; top: number })[],
}
export type Hud = typeof initialHud

// 引擎独占战斗状态。读写档案由平台适配器注入，换局不销毁共享资源。
export function createEndless(three: ScopedThreejs, scene: ThreeScene, camera: ThreePerspectiveCamera,
  publish: (state: Hud) => void, profile: Profile, save: (value: Profile) => void, sound: (cue: SoundCue) => void) {
  const core = createCombat(three)
  const enemies = new core.EnemyManager(scene)
  // 道具和怪物在同一画布逐帧移动，HUD 只接收中文提示。
  const pickups = new core.PickupRenderer(scene)
  const weapon = new core.WeaponSystem(camera, pickups.targets)
  const particles = new core.ParticleSystem(scene)
  particles.setQuality('medium')
  const radar = new core.RadarSystem()
  // 枪口光只创建一次，每次开火复用并按秒衰减。
  const flash = new three.PointLight(0x67e8f9, 0, 12, 1.5)
  scene.add(flash)
  let state: Hud = { ...initialHud, profile, aimAssist: profile.aimAssist, autoFire: profile.autoFire }
  let previousPhase: Phase = 'home'
  let elapsed = 0, hurt = 0, hit = 0, comboTime = 0, hudTime = 0, damageId = 0
  // 单独计时，阵亡后不再增加生存时长。
  let deathTime = 0
  let pendingShot = false
  let pressed = false

  // 雷达按 10Hz 刷新，转场、命中和生命变化即时同步。
  function sync() {
    hudTime = 0
    const { blips, indicators } = radar.compute(camera, enemies.getEnemies())
    state.damage = state.damage.filter(item => item.expires > elapsed)
    publish({ ...state, maxAmmo: weapon.getMaxAmmo(),
      burst: pickups.seconds, notice: pickups.message, blips, indicators: indicators.map(item => ({
      ...item, left: 50 + 43 * Math.sin(item.angle), top: 50 - 39 * Math.cos(item.angle),
    })), wave: endlessWave(elapsed), seconds: elapsed, ammo: weapon.getAmmo(),
      reload: weapon.getIsReloading(), progress: weapon.getReloadProgress(),
      hurt: hurt > 0, marker: hit > 0 ? state.marker : '',
      multiplier: comboMultiplier(state.combo), comboRatio: comboTime / COMBO_SECONDS })
  }

  // 任何弹层都要清掉尚未消费的轻触，防止恢复时误射。
  function release() {
    pressed = pendingShot = false
    weapon.setTriggerHeld(false)
  }
  // 阶段切换时丢弃上一个画面的瞬时反馈。
  function enter(phase: Phase) {
    release()
    state.phase = phase
    state.pulse = 0
    state.damage = []
    hit = hurt = 0
    sync()
  }

  // 换局保留射击偏好和档案，新解锁枪身在下一局生效。
  function restart() {
    const { profile, aimAssist, autoFire } = state
    state = { ...initialHud, profile, aimAssist, autoFire }
    enemies.reset()
    pickups.reset()
    weapon.setInfiniteAmmo(false)
    particles.clear()
    weapon.reset(profile.discovered.includes('lord') ? 0xc084fc : profile.discovered.length ? 0xfbbf24 : 0x1e1b4b)
    flash.intensity = 0
    elapsed = comboTime = 0
    // 战斗与原生取景并行启动，首只眼怪由刷怪系统直接展示。
    enter('playing')
  }

  // 脉冲与子弹共用击杀、暴击、图鉴和回血规则，脉冲自身不充能。
  function resolve(impacts: ReturnType<typeof weapon.pulse>, pulse: boolean) {
    if (!impacts.length) return
    const before = state.kills
    const crits = state.crits
    for (const impact of impacts) {
      const { enemy, point, isCrit, shieldHit, damage } = impact
      const color = shieldHit ? 0xf9a8d4 : isCrit ? 0xfacc15 : 0x22d3ee
      if (!pulse) particles.spawnBeam(impact.origin, point, true, weapon.beamWidthScale, color)
      particles.spawnHitSparks(point, color)
      if (isCrit) state.crits++
      if (impact.visible) state.damage = [...state.damage, {
        id: ++damageId, expires: elapsed + 0.7, x: impact.screenX, y: impact.screenY,
        kind: shieldHit ? 'shield' : isCrit ? 'crit' : '',
        text: shieldHit === 'break' ? '破盾' : (shieldHit ? '盾 ' : '') + damage + (isCrit ? '!' : ''),
      }]
      if (!impact.isKill) continue
      state.kills++
      // 多目标命中逐个结算击杀回血，最多回满。
      state.health = Math.min(MAX_HEALTH, state.health + 1)
      state.combo++
      comboTime = COMBO_SECONDS
      state.bestCombo = Math.max(state.bestCombo, state.combo)
      state.score += Math.round(enemy.config.scoreValue * comboMultiplier(state.combo))
      if (!pulse) state.charge = Math.min(PULSE_COST, state.charge + 1)
      const species = enemy.role === 'normal' ? enemy.type : enemy.role
      if (!state.profile.discovered.includes(species)) {
        state.profile = { ...state.profile, discovered: [...state.profile.discovered, species] }
        save(state.profile)
      }
      particles.spawnDeathExplosion(enemy.root.position, enemy.burstColor)
    }
    // 多目标脉冲统一播一次反馈，击杀优先于暴击和普通命中。
    const marker = state.kills > before ? 'kill' : state.crits > crits ? 'crit' : 'hit'
    state.marker = marker
    sound(marker)
    state.sequence++
    hit = 0.16
  }

  // 先结算受伤，再处理武器。死亡帧不再触发自动开火。
  function update(dt: number) {
    // 保留致命一击的场景，只慢放模型和粒子，停止刷怪、射击和计分。
    if (state.phase === 'dying') {
      deathTime += dt
      if (deathTime <= 0.8) {
        const slowDt = dt * 0.25
        for (const enemy of enemies.getEnemies()) enemy.animateAfterDefeat(slowDt)
        particles.update(slowDt)
        particles.updateRifts(slowDt)
      }
      if (deathTime >= 3.1) enter('result')
      return
    }
    if (state.phase !== 'playing') return
    flash.intensity = Math.max(0, flash.intensity - dt * 32)
    elapsed += dt
    // 只在余辉结束时清除标记，避免恢复游戏时重播震动。
    if (state.pulse && elapsed >= state.pulse) state.pulse = 0
    hudTime += dt
    hurt = Math.max(0, hurt - dt)
    hit = Math.max(0, hit - dt)
    comboTime = Math.max(0, comboTime - dt)
    if (!comboTime) state.combo = 0
    // 掉落计时独立于波次，暂停时两个时钟一起冻结。
    // 体感旋转刚刚更新，先刷新相机逆矩阵再判断光球是否对准。
    camera.updateMatrixWorld()
    pickups.update(dt, camera, state.barriers, weapon, false, state.charge >= PULSE_COST)
    // 兴趣卡单独按波次控制刷怪，沿用原有的速度与怪物种类成长曲线。
    const wave = endlessWave(elapsed)
    const events = enemies.update(dt, Math.min(1, (wave - 1) / 8), null, wave)
    for (const spawn of events.spawns) particles.spawnRift(spawn.position, spawn.giant)
    // 同一帧先逐次抵挡，只有穿过屏障的攻击才触发受伤反馈。
    if (events.attacks.length > state.barriers) sound('hurt')
    else if (events.attacks.length) sound('block')
    for (const attack of events.attacks) {
      if (state.barriers) {
        state.barriers--
        continue
      }
      state.health = Math.max(0, state.health - attack.damage)
      hurt = 0.32
    }
    if (!state.health) {
      state.accuracy = state.shots ? Math.round(state.hits * 100 / state.shots) : 0
      state.rating = rateMatch(false, state.accuracy, state.bestCombo)
      state.profile = { ...state.profile, record: Math.max(state.profile.record, state.score),
        longest: Math.max(state.profile.longest, elapsed) }
      save(state.profile)
      // 先保存最终成绩，再进入不可操作的防线失守过场。
      deathTime = 0
      flash.intensity = 0
      sound('death')
      return enter('dying')
    }
    scene.updateMatrixWorld()
    const held = pendingShot
    pendingShot = false
    if (held) weapon.setTriggerHeld(true)
    const { shot, reloadStarted, reloadCompleted } = weapon.update(dt, enemies, state)
    if (held && !pressed) weapon.setTriggerHeld(false)
    // 只在武器实际出弹时发声，自动射击和点射共享同一路径。
    if (reloadStarted) sound('reload')
    if (reloadCompleted) sound('ready')
    if (shot) {
      sound('shot')
      flash.position.copy(shot.muzzlePos)
      flash.intensity = 4.5
      // 道具命中只结算一次，不影响对敌命中率。
      if (shot.pickup) {
        const item = pickups.collect(shot.pickup)
        const { barriersAdded, fillPulse } = pickups.applyEffect(weapon)
        state.barriers += barriersAdded
        if (fillPulse) state.charge = PULSE_COST
        state.attack = weapon.attackBonus
        state.pellets = weapon.pelletsPerShot
        particles.spawnHitSparks(shot.pickup.position, parseInt(item.color.slice(1), 16))
        sound('pickup')
      } else state.shots++
      if (shot.sideMisses) {
        for (const end of shot.sideMisses) particles.spawnBeam(shot.muzzlePos, end, false, weapon.beamWidthScale)
      }
      if (shot.impacts.length) state.hits++
      if (shot.missPoint) particles.spawnBeam(shot.muzzlePos, shot.missPoint, false, weapon.beamWidthScale)
      resolve(shot.impacts, false)
    }
    particles.updateRifts(dt)
    particles.update(dt)
    if (hudTime >= 0.1 || shot || reloadCompleted || events.attacks.length) sync()
  }

  return {
    update, release, restart,
    // 后台恢复保持暂停，不改变结算状态。
    suspend() {
      // 后台会停帧，阵亡途中切走直接保留结算，避免返回时卡住。
      if (state.phase === 'dying') return enter('result')
      // 在战局图鉴中切后台，关闭图鉴后仍应先回暂停页。
      if (state.phase === 'archive' && previousPhase === 'playing') previousPhase = 'paused'
      if (state.phase === 'playing') enter('paused')
    },
    play() { if (state.phase === 'paused') enter('playing') },
    home() { enter('home') },
    archive() {
      if (state.phase === 'archive') return enter(previousPhase)
      previousPhase = state.phase
      enter('archive')
    },
    // 暂停菜单只允许切换辅助瞄准，并保存到本机。
    toggle(key: 'aimAssist') {
      state[key] = !state[key]
      state.profile = { ...state.profile, [key]: state[key] }
      save(state.profile)
      sync()
    },
    // 蓄满后一次释放，命中多只敌人仍只消费一次能量。
    pulse() {
      if (state.phase !== 'playing' || state.charge < PULSE_COST) return
      state.charge = 0
      sound('pulse')
      state.pulse = elapsed + 1
      resolve(weapon.pulse(enemies.getEnemies()), true)
      sync()
    },
    // 两帧之间的短按也能发射一次。
    trigger(value: boolean) {
      if (state.phase !== 'playing') return
      pressed = value
      if (value) pendingShot = true
      weapon.setTriggerHeld(value)
    },
    // 手动换弹立即显示进度，避免等待下一次雷达同步。
    reload() {
      if (state.phase !== 'playing' || !weapon.startReload()) return
      sound('reload')
      sync()
    },
    // 销毁实例后再清除当前画布的共享材质。
    dispose() {
      release()
      pickups.dispose()
      scene.remove(flash)
      particles.dispose()
      weapon.dispose()
      enemies.dispose()
      core.disposeBugArmor()
    },
  }
}
