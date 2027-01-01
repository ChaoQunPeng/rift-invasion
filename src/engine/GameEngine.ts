import { PickupRenderer } from './pickups/PickupRenderer';
import { discover, endlessWave } from '../state/GameState';
import { disposeBugArmor } from './BugArmor';
import { matchDuration, GAME_DURATION, MAX_HEALTH, useGameStore } from '../state/GameState';
import type { ControlMode, QualityLevel } from '../types/game';
import { AudioManager } from './AudioManager';
import { CameraBackground } from './CameraBackground';
import { CameraController } from './CameraController';
import { EnemyManager } from './EnemyManager';
import { ParticleSystem } from './ParticleSystem';
import {
  getViewportAspect,
  onViewportResize,
  onVisibilityChange,
  vibrate,
} from './PlatformAdapter';
import { RadarSystem } from './RadarSystem';
import { SceneManager } from './SceneManager';
import { COMBO_SECONDS, comboMultiplier, offerUpgrades, PULSE_COST, type Upgrade } from './Progression';
import { type Impact, type ShotOutcome, WeaponSystem } from './WeaponSystem';

/**
 * Main game engine coordinating the Three.js render loop, real AR sensors,
 * camera background, monsters, weapon, VFX, radar, spatial audio, and adaptive performance.
 * Completely decoupled from React rendering.
 */
export class GameEngine {
  private readonly sceneManager: SceneManager;
  private readonly cameraController: CameraController;
  private readonly cameraBg: CameraBackground;
  private readonly enemyManager: EnemyManager;
  private readonly weaponSystem: WeaponSystem;
  private readonly particles: ParticleSystem;
  private readonly radarSystem: RadarSystem;
  private readonly audio: AudioManager;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsedTotal = 0;
  private isDisposed = false;

  // Match runtime state (synced to Zustand only on changes / throttled)
  private readonly pickups: PickupRenderer;
  // 过场用时不计入生存时间。
  private deathElapsed = 0;
  private health = MAX_HEALTH;
  private timeRemaining = GAME_DURATION;
  private comboRemaining = 0;

  // Throttlers & adaptive FPS monitor
  private radarAccum = 0;
  private reloadHudAccum = 0;
  private telemetryAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private lowFpsDuration = 0;
  private readonly unbindResize: () => void;
  private readonly unbindVisibility: () => void;

  constructor() {
    this.sceneManager = new SceneManager();
    this.cameraController = new CameraController(getViewportAspect());
    this.sceneManager.scene.add(this.cameraController.camera);

    this.cameraBg = new CameraBackground();
    this.enemyManager = new EnemyManager(this.sceneManager.scene);
    this.pickups = new PickupRenderer(this.sceneManager.scene);
    this.weaponSystem = new WeaponSystem(this.cameraController.camera, this.pickups.targets);
    this.particles = new ParticleSystem(this.sceneManager.scene);
    this.radarSystem = new RadarSystem();
    this.audio = new AudioManager();

    this.unbindResize = onViewportResize(this.onResize);
    this.unbindVisibility = onVisibilityChange(this.onVisibilityChange);
  }

  public mount(canvasContainer: HTMLElement, videoElement: HTMLVideoElement | null): void {
    this.sceneManager.mount(canvasContainer);
    this.cameraBg.attachVideoElement(videoElement);
    this.cameraController.attachInput(canvasContainer);
    this.onResize();
    this.startLoop();
  }

  public attachVideoElement(videoElement: HTMLVideoElement | null): void {
    this.cameraBg.attachVideoElement(videoElement);
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public async requestPermissionsAndStart(
    mode: ControlMode,
    useCameraInDesktop: boolean
  ): Promise<void> {
    this.audio.unlock();
    const store = useGameStore.getState();
    store.setControlMode(mode);
    this.cameraController.setMode(mode);

    // 1. Request DeviceOrientation permission in AR mode (must be inside click handler for iOS)
    if (mode === 'ar') {
      const oriRes = await this.cameraController.orientation.requestPermission();
      store.setOrientationStatus(oriRes.status, oriRes.error ?? null);
      if (oriRes.status === 'granted') {
        this.cameraController.orientation.start();
      }
    } else {
      store.setOrientationStatus('prompt', null);
    }

    // 2. Request rear camera in AR mode (or desktop if user opted in)
    const shouldEnableCamera = mode === 'ar' || useCameraInDesktop;
    if (shouldEnableCamera) {
      const camRes = await this.cameraBg.start();
      store.setCameraStatus(camRes.status, camRes.active, camRes.error ?? null);
      this.sceneManager.setDesktopEnvVisible(!camRes.active);
    } else {
      this.cameraBg.stop();
      store.setCameraStatus('prompt', false, null);
      this.sceneManager.setDesktopEnvVisible(true);
    }

    this.startNewMatch();
  }

  public async toggleDesktopCamera(enable: boolean): Promise<void> {
    const store = useGameStore.getState();
    store.setUseCameraInDesktop(enable);
    if (enable) {
      const res = await this.cameraBg.start();
      store.setCameraStatus(res.status, res.active, res.error ?? null);
      this.sceneManager.setDesktopEnvVisible(!res.active);
    } else {
      this.cameraBg.stop();
      store.setCameraStatus('prompt', false, null);
      this.sceneManager.setDesktopEnvVisible(true);
    }
  }

  public setControlModeLive(mode: ControlMode): void {
    useGameStore.getState().setControlMode(mode);
    this.cameraController.setMode(mode);
    if (mode === 'ar') {
      this.cameraController.orientation.start();
    }
  }

  public setDebugNoReload(enabled: boolean): void {
    useGameStore.getState().setDebugNoReload(enabled);
    this.weaponSystem.setInfiniteAmmo(enabled || this.pickups.seconds > 0);
    if (enabled) {
      useGameStore.getState().updateHudMetrics({
        ammo: this.weaponSystem.getAmmo(),
        isReloading: false,
        reloadProgress: 0,
      });
    }
  }

  public startNewMatch(): void {
    const store = useGameStore.getState();
    store.resetMatch();

    this.health = MAX_HEALTH;
    this.timeRemaining = matchDuration(store);
    this.comboRemaining = 0;

    this.enemyManager.reset();
    this.pickups.reset();
    this.weaponSystem.reset(store.violet ? 0xc084fc : store.gold ? 0xfbbf24 : 0x1e1b4b);
    this.weaponSystem.setInfiniteAmmo(store.debugNoReload);
    this.reloadHudAccum = 0;
    this.particles.clear();
    this.cameraController.recalibrate();

    const isTargetMode = store.mode === 'training';
    this.enemyManager.setDebugTargetMode(isTargetMode);
    if (isTargetMode) {
      const positions = this.enemyManager.spawnVerificationTargets();
      positions.forEach((p) => this.particles.spawnRift(p));
    }

    store.setPhase('playing');
  }

  /** 强化选择独占一个阶段，暂停键和切回前台都不能跳过选择。 */
  private openSupply(fixed: boolean): void {
    this.weaponSystem.setTriggerHeld(false);
    useGameStore.setState({
      phase: 'upgrading',
      choices: offerUpgrades(useGameStore.getState().levels, fixed),
      damageNumbers: [],
    });
  }

  /** 只接受本轮提供的选项。恢复时丢弃弹窗期间的帧间隔。 */
  public chooseUpgrade(key: Upgrade): void {
    const store = useGameStore.getState();
    if (store.phase !== 'upgrading' || !store.choices.includes(key)) return;
    const levels = { ...store.levels, [key]: store.levels[key] + 1 };
    this.lastFrameTime = performance.now();
    useGameStore.setState({
      levels, choices: [], phase: 'playing',
      shieldActive: store.shieldActive || key === 'shield',
    });
  }

  /** 满能量才可释放，脉冲击杀享受连杀和回血，但不为下次脉冲充能。 */
  public releasePulse(): void {
    const store = useGameStore.getState();
    if (store.phase !== 'playing' || store.mode === 'training' || store.pulseCharge < PULSE_COST) return;
    this.audio.playPulse();
    useGameStore.setState({ pulseCharge: 0, pulseAt: performance.now() });
    this.resolveImpacts(this.weaponSystem.pulse(this.enemyManager.getEnemies()), true);
  }

  public pause(): void {
    const store = useGameStore.getState();
    if (store.phase !== 'playing') return;
    this.weaponSystem.setTriggerHeld(false);
    store.setPhase('paused');
  }

  public resume(): void {
    const store = useGameStore.getState();
    if (store.phase !== 'paused') return;
    this.audio.unlock();
    this.lastFrameTime = performance.now();
    store.setPhase('playing');
  }

  public returnToHome(): void {
    this.weaponSystem.setTriggerHeld(false);
    this.enemyManager.reset();
    this.pickups.reset();
    this.particles.clear();
    this.cameraBg.stop();
    this.cameraController.orientation.stop();
    this.sceneManager.setDesktopEnvVisible(false);

    const store = useGameStore.getState();
    store.setCameraStatus(store.cameraPermission, false, null);
    store.setPhase('home');
  }

  public recalibrate(): void {
    this.cameraController.recalibrate();
    useGameStore.getState().triggerRecalibrated();
  }

  public setTriggerHeld(held: boolean): void {
    if (useGameStore.getState().phase !== 'playing') {
      this.weaponSystem.setTriggerHeld(false);
      return;
    }
    this.weaponSystem.setTriggerHeld(held);
    // 按下立即点射，短于一帧的轻触也能响应。后续连发由主循环处理。
    if (held) this.fireManualShot();
  }

  public fireOnceFromDesktopClick(): void {
    if (useGameStore.getState().phase !== 'playing') return;
    if (this.cameraController.wasRecentDrag()) return;
    this.fireManualShot();
  }

  /** 手机射击键与桌面点射采用相同的辅助设置。 */
  private fireManualShot(): void {
    this.audio.unlock();
    const { aimAssist, levels } = useGameStore.getState();
    const { shot, reloadStarted } = this.weaponSystem.tryFireOnce(
      this.enemyManager,
      aimAssist ? 'assisted' : 'manual',
      levels
    );
    if (reloadStarted) {
      this.audio.playReload();
    }
    if (shot) {
      this.handleShotOutcome(shot);
    }
  }

  public triggerReload(): void {
    if (useGameStore.getState().phase !== 'playing') return;
    this.audio.unlock();
    if (this.weaponSystem.startReload()) {
      this.reloadHudAccum = 0;
      this.audio.playReload();
      useGameStore.getState().updateHudMetrics({
        isReloading: true,
        reloadProgress: 0,
      });
    }
  }

  public dispose(): void {
    this.isDisposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindResize();
    this.unbindVisibility();

    this.cameraBg.dispose();
    this.cameraController.dispose();
    this.enemyManager.dispose();
    disposeBugArmor();
    this.pickups.dispose();
    this.weaponSystem.dispose();
    this.particles.dispose();
    this.sceneManager.dispose();
    this.audio.dispose();
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      if (this.isDisposed) return;
      this.rafId = requestAnimationFrame(tick);

      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      // 帧率统计使用实际耗时，避免物理步长的 50ms 上限掩盖低于 20 FPS 的卡顿。
      this.updateFpsAndQuality(rawDt);
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.elapsedTotal += dt;

      this.step(dt, now);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private step(dt: number, now: number): void {
    const store = useGameStore.getState();
    const phase = store.phase;

    // 脉冲只驱动画面层，离开战斗或余辉结束即清除，避免下次释放无法重播。
    if (store.pulseAt && (phase !== 'playing' || now - store.pulseAt >= 1000)) {
      useGameStore.setState({ pulseAt: 0 });
    }

    // 阵亡后跳过战斗循环，仅保留余震、模型和粒子慢放。
    if (phase === 'dying') {
      this.deathElapsed += dt;
      if (this.deathElapsed <= 0.6) {
        const slowDt = dt * 0.25;
        this.cameraController.update(dt);
        for (const enemy of this.enemyManager.getEnemies()) {
          enemy.animateAfterDefeat(slowDt);
        }
        this.particles.update(slowDt);
        this.particles.updateRifts(slowDt);
      }
      this.sceneManager.render(this.cameraController.camera);
      // 长鸣结束后由面板完成最后 400ms 淡入。
      if (this.deathElapsed >= 1.8) this.finishMatch(false);
      return;
    }

    // Always update camera orientation when in game view so looking around feels responsive
    if (phase === 'playing' || phase === 'paused') {
      this.cameraController.update(dt);
      // 雷达投影和开火射线要读取同一帧的摄像机矩阵。
      this.cameraController.camera.updateMatrixWorld();
      this.audio.updateListener(this.cameraController.camera);
    }

    if (phase === 'playing') {
      // 连杀窗口只消耗战斗时间。暂停、后台和强化面板均不推进计时。
      if (this.comboRemaining > 0) {
        this.comboRemaining = Math.max(0, this.comboRemaining - dt);
        if (this.comboRemaining === 0) useGameStore.setState({ combo: 0, comboRemaining: 0 });
      }
      // 无尽正计时与限时倒计时共用暂停时钟。
      const endless = store.mode === 'endless';
      const tick = endless ? Math.floor : Math.ceil;
      const prevSec = tick(this.timeRemaining);
      this.timeRemaining = endless ? this.timeRemaining + dt : Math.max(0, this.timeRemaining - dt);
      const nextSec = tick(this.timeRemaining);
      if (nextSec !== prevSec) {
        store.updateHudMetrics({ timeRemaining: this.timeRemaining });
      }

      if (!endless && this.timeRemaining <= 0) {
        this.finishMatch(store.mode !== 'classic');
      } else {
        const duration = matchDuration(store);
        // 每波提高刷怪密度，第九波起维持生存模式最高强度。
        const progress = endless ? Math.min(1, (endlessWave(nextSec) - 1) / 8) : 1 - this.timeRemaining / duration;
        const classicTime = store.mode === 'classic' ? duration - this.timeRemaining : null;
        // 生存模式不清场，跨过第 20、40 秒时先停表，保留战场上正在攻击的敌人。
        // 无尽模式持续掉落，只有生存模式沿用定时三选一。
        if (endless) {
          this.pickups.update(dt, this.cameraController.camera, store.barriers, this.weaponSystem, store.debugNoReload, store.pulseCharge >= PULSE_COST);
          const burstSeconds = this.pickups.seconds;
          const pickupMessage = this.pickups.message;
          if (burstSeconds !== store.burstSeconds || pickupMessage !== store.pickupMessage) {
            useGameStore.setState({ burstSeconds, pickupMessage });
          }
        }
        if (store.mode === 'survival' && nextSec !== prevSec &&
            (nextSec === 20 || nextSec === 40)) {
          this.openSupply(false);
          return;
        }
        this.sceneManager.adaptLight(this.cameraBg.lighting(dt), dt, this.cameraBg.isActive());

        // 相机局部 +Z 是视线反向，投影到水平面得到绕 Y 轴的转角，避免俯仰改变刷怪高度。
        const cameraWorld = this.cameraController.camera.matrixWorld.elements;
        const spawnYaw = Math.atan2(cameraWorld[8], cameraWorld[10]);
        const enemyEvents = this.enemyManager.update(dt, progress, classicTime, spawnYaw);
        const lord = this.enemyManager.lord;
        if (lord && lord.body.state !== 'spawning') {
          const boss = lord.status();
          const last = store.boss;
          if (!last || last.hp !== boss.hp || last.left !== boss.left || last.right !== boss.right || last.hint !== boss.hint) {
            store.updateHudMetrics({ boss });
          }
        }
        if (enemyEvents.clearRifts) this.particles.clearRifts();
        for (const { position, giant } of enemyEvents.spawns) {
          this.particles.spawnRift(position, giant);
          this.audio.playEnemySpawn(position);
        }
        // 经典模式先执行清场和裂隙切换，再停在补给或领主预警的起点。
        if (enemyEvents.supply) {
          store.updateSpatialAwareness([], []);
          this.sceneManager.render(this.cameraController.camera);
          this.openSupply(enemyEvents.supply === 'fixed');
          return;
        }
        if (enemyEvents.bossPhasePos) {
          this.audio.playBossPhase(enemyEvents.bossPhasePos);
        }
        if (enemyEvents.laserWarningPos) {
          this.audio.playLaserWarning(enemyEvents.laserWarningPos);
        }
        let damage = 0;
        for (const attack of enemyEvents.attacks) {
          this.audio.playEnemyAttack(attack.position);
          // 同帧多次攻击逐次扣除屏障，其他模式仍使用一次性护盾。
          const { barriers, shieldActive } = useGameStore.getState();
          if (barriers > 0) {
            useGameStore.setState({ barriers: barriers - 1 });
            this.audio.playShieldHit(true);
          } else if (shieldActive) {
            useGameStore.setState({ shieldActive: false });
            this.audio.playShieldHit(true);
          } else {
            damage += attack.damage;
          }
        }
        if (damage > 0) {
          this.applyPlayerDamage(damage);
          // 本帧若已进入阵亡过场，不再执行自动射击或改写结算数据。
          if (this.health <= 0) return;
        }

        // Update weapon
        const { shot, reloadStarted, reloadCompleted } = this.weaponSystem.update(
          dt,
          this.enemyManager,
          store
        );
        if (reloadStarted) {
          this.reloadHudAccum = 0;
          this.audio.playReload();
        }
        if (shot) {
          this.handleShotOutcome(shot);
        }
        // 换弹进度按 ~15Hz 节流同步给 HUD，避免逐帧触发 React 重渲染。
        if (reloadCompleted) {
          this.reloadHudAccum = 0;
          store.updateHudMetrics({
            ammo: this.weaponSystem.getAmmo(),
            isReloading: false,
            reloadProgress: 0,
          });
        } else if (this.weaponSystem.getIsReloading()) {
          this.reloadHudAccum += dt;
          if (reloadStarted || this.reloadHudAccum >= 0.066) {
            this.reloadHudAccum = 0;
            store.updateHudMetrics({
              ammo: this.weaponSystem.getAmmo(),
              isReloading: true,
              reloadProgress: this.weaponSystem.getReloadProgress(),
            });
          }
        }

        // Update VFX & ambient dust
        this.particles.update(dt);
        this.particles.updateRifts(dt);
        this.sceneManager.update(dt, this.elapsedTotal);

        // Throttled radar & offscreen edge indicator update (~15 Hz)
        this.radarAccum += dt;
        if (this.radarAccum >= 0.066) {
          this.radarAccum = 0;
          // 连杀进度跟随雷达刷新频率，避免为倒计时逐帧重绘 HUD。
          if (this.comboRemaining > 0) useGameStore.setState({ comboRemaining: this.comboRemaining });
          const { blips, indicators } = this.radarSystem.compute(
            this.cameraController.camera,
            this.enemyManager.getEnemies()
          );
          store.updateSpatialAwareness(blips, indicators);
          store.pruneDamageNumbers(now);
        }
      }
    }

    // Throttled debug telemetry (~6 Hz)
    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.16) {
      this.telemetryAccum = 0;
      const deg = this.cameraController.getEulerDegrees();
      store.updateTelemetry({
        fps: this.currentFps,
        enemyCount: this.enemyManager.getAliveCount(),
        yawDeg: deg.yaw,
        pitchDeg: deg.pitch,
        rollDeg: deg.roll,
        quality: this.sceneManager.getQuality(),
        orientation: this.cameraController.orientation.getRawData(),
      });
    }

    // Render 3D overlay scene
    if (phase === 'playing' || phase === 'paused' || phase === 'victory' || phase === 'defeat') {
      this.sceneManager.render(this.cameraController.camera);
    }
  }

  /** 只有中央弹道能拾取，拾取射击不计入对敌命中率。 */
  private collectPickup(target: NonNullable<ShotOutcome['pickup']>): void {
    const item = this.pickups.collect(target);
    this.audio.playPickup();
    this.particles.spawnHitSparks(target.position, parseInt(item.color.slice(1), 16));
    const { barriersAdded, fillPulse } = this.pickups.applyEffect(this.weaponSystem);
    useGameStore.setState(s => ({
      attackBonus: this.weaponSystem.attackBonus,
      pelletsPerShot: this.weaponSystem.pelletsPerShot,
      barriers: s.barriers + barriersAdded,
      pulseCharge: fillPulse ? PULSE_COST : s.pulseCharge,
      maxAmmo: this.weaponSystem.getMaxAmmo(),
      burstSeconds: this.pickups.seconds,
      pickupMessage: this.pickups.message,
    }));
  }

  /** 弹药、后坐力和命中率按开火次数统计，额外弹道不增加射击次数。 */
  private handleShotOutcome(shot: ShotOutcome): void {
    this.audio.playShoot();
    this.cameraController.addRecoil(0.014);
    this.sceneManager.muzzleLight.position.copy(shot.muzzlePos);
    this.sceneManager.muzzleLight.intensity = 4.5;
    if (shot.pickup) this.collectPickup(shot.pickup);
    if (shot.sideMisses) {
      for (const end of shot.sideMisses) this.particles.spawnBeam(shot.muzzlePos, end, false, this.weaponSystem.beamWidthScale);
    }
    if (shot.missPoint) this.particles.spawnBeam(shot.muzzlePos, shot.missPoint, false, this.weaponSystem.beamWidthScale);
    useGameStore.setState(s => ({
      ammo: this.weaponSystem.getAmmo(),
      isReloading: this.weaponSystem.getIsReloading(),
      reloadProgress: this.weaponSystem.getReloadProgress(),
      shotsFired: s.shotsFired + Number(!shot.pickup),
      shotsHit: s.shotsHit + Number(shot.impacts.length > 0),
    }));
    this.resolveImpacts(shot.impacts, false);
  }

  /** 枪械和脉冲共用击杀流程，同一批次的击杀依次累计倍率，最后再判断胜利。 */
  private resolveImpacts(impacts: Impact[], pulse: boolean): void {
    if (!impacts.length) return;
    const store = useGameStore.getState();
    let { kills, score, combo, bestCombo, crits, pulseCharge } = store;
    let victory = false;
    let shieldBroken = false;
    let shieldAbsorbed = false;
    for (const hit of impacts) {
      const { enemy, point, isCrit, shieldHit } = hit;
      const beamColor = shieldHit ? 0xf9a8d4 : isCrit ? 0xfacc15 : 0x22d3ee;
      if (!pulse) this.particles.spawnBeam(hit.origin, point, true, this.weaponSystem.beamWidthScale, beamColor);
      if (isCrit) crits++;
      if (shieldHit === 'break') shieldBroken = true;
      else if (shieldHit === 'absorb') shieldAbsorbed = true;
      // 闪电可能跳至屏外，背后目标不在准星附近投影伤害数字。
      if (hit.visible) {
        store.pushDamageNumber({ value: hit.damage, x: hit.screenX, y: hit.screenY, isCrit, shieldHit });
      }
      this.particles.spawnHitSparks(point, shieldHit ? 0xf9a8d4 : isCrit ? 0xfacc15 : 0x67e8f9);

      if (!hit.isKill) continue;
      kills++;
      if (store.mode !== 'training') {
        discover(enemy.role === 'normal' ? enemy.type : enemy.role);
        this.comboRemaining = COMBO_SECONDS;
        combo++;
        bestCombo = Math.max(bestCombo, combo);
        if (!pulse) pulseCharge = Math.min(PULSE_COST, pulseCharge + 1);
        // 枪械和脉冲每击杀一只固定回复 1 点，技能每层额外回复 5 点。
        const healing = 1 + 5 * store.levels.drain;
        this.health = Math.min(MAX_HEALTH, this.health + healing);
      }
      score += Math.round(enemy.config.scoreValue * comboMultiplier(combo));
      this.particles.spawnDeathExplosion(enemy.root.position, enemy.burstColor);
      this.audio.playEnemyDeath(enemy.root.position);
      if (enemy.role === 'lord') victory = true;
    }

    const killed = kills > store.kills;
    const hasCrit = crits > store.crits;
    let killFallback = false;
    if (killed) {
      killFallback = !vibrate(24);
      if (killFallback && !pulse) store.triggerScreenShake('kill');
    }
    if (shieldBroken) this.audio.playShieldHit(true);
    else if (shieldAbsorbed) this.audio.playShieldHit(false);
    this.audio.playHit(killed, hasCrit, killFallback);
    store.triggerHitMarker(killed, hasCrit);
    useGameStore.setState({
      health: this.health, kills, score, combo, comboRemaining: this.comboRemaining,
      bestCombo, crits, pulseCharge,
    });
    // 六个方位全部清空即可提前完成训练。
    if (victory || (store.mode === 'training' && kills === 6)) this.finishMatch(true);
  }

  private applyPlayerDamage(amount: number): void {
    this.health = Math.max(0, this.health - amount);
    const damageFallback = !vibrate([45, 35, 45]);
    this.audio.playPlayerDamage(damageFallback);
    this.cameraController.addShake(0.085);

    const store = useGameStore.getState();
    if (damageFallback) store.triggerScreenShake('damage');
    store.triggerDamageFlash(damageFallback);
    store.updateHudMetrics({ health: this.health });

    if (this.health <= 0) {
      // 松开扳机，保留最后一击的 HUD 与战场。
      this.weaponSystem.setTriggerHeld(false);
      this.deathElapsed = 0;
      store.setPhase('dying');
      this.audio.playVitalSignsLost();
    }
  }

  private finishMatch(victory: boolean): void {
    this.weaponSystem.setTriggerHeld(false);
    this.audio.playGameEnd(victory);
    const store = useGameStore.getState();
    store.updateHudMetrics({
      health: this.health,
      timeRemaining: this.timeRemaining,
    });
    // 最高分与最长生存时间独立更新。
    useGameStore.setState({
      records: { ...store.records, [store.mode]: Math.max(store.records[store.mode], store.score) },
      longest: store.mode === 'endless' ? Math.max(store.longest, this.timeRemaining) : store.longest,
    });
    store.setPhase(victory ? 'victory' : 'defeat');
  }

  private updateFpsAndQuality(dt: number): void {
    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;

      if (useGameStore.getState().phase === 'playing') {
        if (this.currentFps < 38) {
          this.lowFpsDuration += 0.5;
          if (this.lowFpsDuration >= 2.5) {
            this.stepDownQuality();
            this.lowFpsDuration = 0;
          }
        } else {
          this.lowFpsDuration = 0;
        }
      }
    }
  }

  private stepDownQuality(): void {
    const current = this.sceneManager.getQuality();
    const next: QualityLevel | null =
      current === 'high' ? 'medium' : current === 'medium' ? 'low' : null;
    if (!next) return;
    this.sceneManager.applyQuality(next);
    this.particles.setQuality(next);
  }

  private readonly onResize = (): void => {
    const { aspect } = this.sceneManager.resize();
    this.cameraController.setAspect(aspect);
    this.weaponSystem.updateLayout();
  };

  private readonly onVisibilityChange = (hidden: boolean): void => {
    if (hidden && useGameStore.getState().phase === 'playing') {
      this.pause();
    }
  };
}
