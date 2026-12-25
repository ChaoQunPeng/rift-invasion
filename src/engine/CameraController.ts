import * as THREE from 'three';
import type { ControlMode } from '../types/game';
import { DeviceOrientationController } from './DeviceOrientationController';

const PITCH_LIMIT = Math.PI * 0.47;

/**
 * Controls the Three.js PerspectiveCamera fixed at world origin (0, 0, 0).
 * Supports real 3DoF mobile orientation tracking and desktop mouse-drag look.
 * Also applies subtle camera shake for damage and weapon recoil.
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly orientation: DeviceOrientationController;

  private mode: ControlMode = 'ar';

  // Desktop drag-look state
  private targetYaw = 0;
  private targetPitch = 0;
  private currentYaw = 0;
  private currentPitch = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragDistance = 0;
  private domElement: HTMLElement | null = null;

  // Shake & recoil
  private shakeIntensity = 0;
  private recoilPitch = 0;

  // Reusable math objects
  private readonly baseQuat = new THREE.Quaternion();
  private readonly desktopEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly shakeEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly shakeQuat = new THREE.Quaternion();
  private readonly readEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(65, aspect, 0.05, 120);
    this.camera.position.set(0, 0, 0);
    this.orientation = new DeviceOrientationController();
  }

  public setMode(mode: ControlMode): void {
    this.mode = mode;
    if (mode === 'ar') {
      this.orientation.start();
    }
  }

  public getMode(): ControlMode {
    return this.mode;
  }

  public attachInput(element: HTMLElement): void {
    this.detachInput();
    this.domElement = element;
    element.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  public detachInput(): void {
    if (this.domElement) {
      this.domElement.removeEventListener('pointerdown', this.onPointerDown);
      this.domElement = null;
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.isDragging = false;
  }

  public wasRecentDrag(): boolean {
    return this.dragDistance > 8;
  }

  public recalibrate(): void {
    // 校准时清除上一发射击或受击留下的镜头偏移。
    this.shakeIntensity = 0;
    this.recoilPitch = 0;
    if (this.mode === 'ar' && this.orientation.isSignalActive()) {
      this.orientation.recalibrate();
    } else {
      this.targetYaw = 0;
      this.targetPitch = 0;
      this.currentYaw = 0;
      this.currentPitch = 0;
    }
  }

  public addShake(amount: number): void {
    // 真实体感下固定摄像头背景无法同步抖动，使用 HUD 红晕传达受击。
    if (this.mode === 'ar' && this.orientation.isSignalActive()) return;
    this.shakeIntensity = Math.min(0.14, this.shakeIntensity + amount);
  }

  public addRecoil(amount: number): void {
    // 体感瞄准仅保留枪模后坐，避免虚拟目标相对实景跳动。
    if (this.mode === 'ar' && this.orientation.isSignalActive()) return;
    this.recoilPitch = Math.min(0.06, this.recoilPitch + amount);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.1);

    // 1. Update base orientation from real sensor (AR) or desktop drag
    if (this.mode === 'ar' && this.orientation.isSignalActive()) {
      this.orientation.update(safeDt, this.baseQuat);
    } else {
      const smooth = 1 - Math.exp(-18 * safeDt);
      this.currentYaw += (this.targetYaw - this.currentYaw) * smooth;
      this.currentPitch += (this.targetPitch - this.currentPitch) * smooth;
      this.desktopEuler.set(this.currentPitch, this.currentYaw, 0, 'YXZ');
      this.baseQuat.setFromEuler(this.desktopEuler);
    }

    // 2. Apply recoil & damage shake on top of base orientation
    this.recoilPitch = Math.max(0, this.recoilPitch - safeDt * 0.35);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - safeDt * 0.45);

    if (this.recoilPitch > 1e-4 || this.shakeIntensity > 1e-4) {
      const sx = (Math.random() - 0.5) * 2 * this.shakeIntensity + this.recoilPitch;
      const sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      const sz = (Math.random() - 0.5) * 1.4 * this.shakeIntensity;
      this.shakeEuler.set(sx, sy, sz, 'YXZ');
      this.shakeQuat.setFromEuler(this.shakeEuler);
      this.camera.quaternion.copy(this.baseQuat).multiply(this.shakeQuat);
    } else {
      this.camera.quaternion.copy(this.baseQuat);
    }
  }

  public getEulerDegrees(): { yaw: number; pitch: number; roll: number } {
    this.readEuler.setFromQuaternion(this.baseQuat, 'YXZ');
    return {
      yaw: Math.round(THREE.MathUtils.radToDeg(this.readEuler.y)),
      pitch: Math.round(THREE.MathUtils.radToDeg(this.readEuler.x)),
      roll: Math.round(THREE.MathUtils.radToDeg(this.readEuler.z)),
    };
  }

  public dispose(): void {
    this.detachInput();
    this.orientation.dispose();
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    // Only drag-look in desktop mode, or as fallback when AR sensor has no signal
    if (this.mode === 'ar' && this.orientation.isSignalActive()) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.dragDistance = 0;
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.dragDistance += Math.abs(dx) + Math.abs(dy);

    const sensitivity = 0.0042;
    this.targetYaw -= dx * sensitivity;
    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch - dy * sensitivity,
      -PITCH_LIMIT,
      PITCH_LIMIT
    );
  };

  private readonly onPointerUp = (): void => {
    this.isDragging = false;
  };
}
