import { GAME_DURATION, MAX_HEALTH, useGameStore } from '../state/GameState';
import type { ControlMode, QualityLevel } from '../types/game';
import { AudioManager } from './AudioManager';
import { CameraBackground } from './CameraBackground';
import { CameraController } from './CameraController';
import { EnemyManager } from './EnemyManager';
import { ParticleSystem } from './ParticleSystem';
import { RadarSystem } from './RadarSystem';
import { SceneManager } from './SceneManager';
import { type ShotOutcome, WeaponSystem } from './WeaponSystem';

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
  private health = MAX_HEALTH;
  private timeRemaining = GAME_DURATION;
  private score = 0;
  private kills = 0;
  private shotsFired = 0;
  private shotsHit = 0;

  // Throttlers & adaptive FPS monitor
  private radarAccum = 0;
  private telemetryAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private lowFpsDuration = 0;

  constructor() {
    this.sceneManager = new SceneManager();
    this.cameraController = new CameraController(window.innerWidth / Math.max(1, window.innerHeight));
    this.sceneManager.scene.add(this.cameraController.camera);

    this.cameraBg = new CameraBackground();
    this.enemyManager = new EnemyManager(this.sceneManager.scene);
    this.weaponSystem = new WeaponSystem(this.cameraController.camera);
    this.particles = new ParticleSystem(this.sceneManager.scene);
    this.radarSystem = new RadarSystem();
    this.audio = new AudioManager();

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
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

  public setDebugTargetMode(enabled: boolean): void {
    useGameStore.getState().setDebugTargetMode(enabled);
    this.enemyManager.setDebugTargetMode(enabled);
    if (enabled && useGameStore.getState().phase === 'playing') {
      const positions = this.enemyManager.spawnVerificationTargets();
      positions.forEach((p) => this.particles.spawnRift(p));
    }
  }

  public startNewMatch(): void {
    const store = useGameStore.getState();
    store.resetMatch();

    this.health = MAX_HEALTH;
    this.timeRemaining = GAME_DURATION;
    this.score = 0;
    this.kills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;

    this.enemyManager.reset();
    this.weaponSystem.reset();
    this.particles.clear();
    this.cameraController.recalibrate();

    const isTargetMode = store.debugTargetMode;
    this.enemyManager.setDebugTargetMode(isTargetMode);
    if (isTargetMode) {
      const positions = this.enemyManager.spawnVerificationTargets();
      positions.forEach((p) => this.particles.spawnRift(p));
    }

    store.setPhase('playing');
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
    this.audio.unlock();
    this.weaponSystem.setTriggerHeld(held);
  }

  public fireOnceFromDesktopClick(): void {
    if (useGameStore.getState().phase !== 'playing') return;
    if (this.cameraController.wasRecentDrag()) return;
    this.audio.unlock();
    const { shot, reloadStarted } = this.weaponSystem.tryFireOnce(this.enemyManager);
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
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    this.cameraBg.dispose();
    this.cameraController.dispose();
    this.enemyManager.dispose();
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
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.elapsedTotal += dt;

      this.step(dt, now);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private step(dt: number, now: number): void {
    const store = useGameStore.getState();
    const phase = store.phase;

    // Track FPS & adaptive mobile quality
    this.updateFpsAndQuality(dt);

    // Always update camera orientation when in game view so looking around feels responsive
    if (phase === 'playing' || phase === 'paused') {
      this.cameraController.update(dt);
      this.audio.updateListener(this.cameraController.camera);
    }

    if (phase === 'playing') {
      // Countdown timer (paused in verification target mode if desired? Keep normal timer or let user play)
      const prevSec = Math.ceil(this.timeRemaining);
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      const nextSec = Math.ceil(this.timeRemaining);
      if (nextSec !== prevSec) {
        store.updateHudMetrics({ timeRemaining: this.timeRemaining });
      }

      if (this.timeRemaining <= 0 && !store.debugTargetMode) {
        this.finishMatch(true);
      } else {
        const progress = 1 - this.timeRemaining / GAME_DURATION;

        // Update enemies
        const enemyEvents = this.enemyManager.update(dt, progress);
        for (const sp of enemyEvents.spawnPositions) {
          this.particles.spawnRift(sp);
          this.audio.playEnemySpawn(sp);
        }
        for (const ap of enemyEvents.attackPositions) {
          this.audio.playEnemyAttack(ap);
        }
        if (enemyEvents.playerDamage > 0) {
          this.applyPlayerDamage(enemyEvents.playerDamage);
        }

        // Update weapon
        const { shot, reloadStarted, reloadCompleted } = this.weaponSystem.update(
          dt,
          this.enemyManager
        );
        if (reloadStarted) {
          this.audio.playReload();
        }
        if (shot) {
          this.handleShotOutcome(shot);
        }
        if (reloadCompleted || this.weaponSystem.getIsReloading()) {
          store.updateHudMetrics({
            ammo: this.weaponSystem.getAmmo(),
            isReloading: this.weaponSystem.getIsReloading(),
            reloadProgress: this.weaponSystem.getReloadProgress(),
          });
        }

        // Update VFX & ambient dust
        this.particles.update(dt);
        this.sceneManager.update(dt, this.elapsedTotal);

        // Throttled radar & offscreen edge indicator update (~15 Hz)
        this.radarAccum += dt;
        if (this.radarAccum >= 0.066) {
          this.radarAccum = 0;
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

  private handleShotOutcome(shot: ShotOutcome): void {
    const store = useGameStore.getState();

    if (shot.emptyClick) {
      this.audio.playEmpty();
      return;
    }
    if (!shot.fired) return;

    this.shotsFired++;
    this.audio.playShoot();
    this.cameraController.addRecoil(0.014);
    this.sceneManager.muzzleLight.intensity = 4.5;
    this.particles.spawnBeam(shot.muzzlePos, shot.targetPos, shot.hit);

    if (shot.hit && shot.enemy) {
      this.shotsHit++;
      this.audio.playHit(shot.isKill);
      store.triggerHitMarker(shot.isKill);
      store.pushDamageNumber({
        value: shot.damage,
        x: shot.screenX,
        y: shot.screenY,
        isCrit: shot.isCrit,
      });

      const sparkColor = shot.isCrit ? 0xfbbf24 : 0x38e8ff;
      this.particles.spawnHitSparks(shot.targetPos, sparkColor);

      if (shot.isKill) {
        this.kills++;
        this.score += shot.enemy.config.scoreValue;
        const deathColor =
          shot.enemy.type === 'eye'
            ? 0xf43f5e
            : shot.enemy.type === 'bug'
              ? 0xc084fc
              : 0x38e8ff;
        this.particles.spawnDeathExplosion(shot.enemy.root.position, deathColor);
        this.audio.playEnemyDeath(shot.enemy.root.position);
      }
    }

    store.updateHudMetrics({
      ammo: this.weaponSystem.getAmmo(),
      isReloading: this.weaponSystem.getIsReloading(),
      reloadProgress: this.weaponSystem.getReloadProgress(),
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      kills: this.kills,
      score: this.score,
    });
  }

  private applyPlayerDamage(amount: number): void {
    this.health = Math.max(0, this.health - amount);
    this.audio.playPlayerDamage();
    this.cameraController.addShake(0.085);

    const store = useGameStore.getState();
    store.triggerDamageFlash();
    store.updateHudMetrics({ health: this.health });

    if (this.health <= 0) {
      this.finishMatch(false);
    }
  }

  private finishMatch(victory: boolean): void {
    this.weaponSystem.setTriggerHeld(false);
    this.audio.playGameEnd(victory);
    const store = useGameStore.getState();
    store.updateHudMetrics({
      health: this.health,
      timeRemaining: this.timeRemaining,
      score: this.score,
      kills: this.kills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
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
    this.enemyManager.setQuality(next);
    this.particles.setQuality(next);
  }

  private readonly onResize = (): void => {
    const { aspect } = this.sceneManager.resize();
    this.cameraController.setAspect(aspect);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden && useGameStore.getState().phase === 'playing') {
      this.pause();
    }
  };
}
