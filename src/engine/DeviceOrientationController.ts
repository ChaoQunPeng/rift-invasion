import * as THREE from 'three';
import type { OrientationRawData, PermissionStatus } from '../types/game';

interface DeviceOrientationEventiOS extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const ZEE = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const BASE_FORWARD = new THREE.Vector3(0, 0, -1);
// Rotate -PI/2 around X so holding phone upright looks toward -Z in Three.js world space
const SCREEN_TRANSFORM = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));

/**
 * Real 3DoF DeviceOrientation controller.
 * Converts device alpha/beta/gamma + screen orientation into a continuous Three.js Quaternion,
 * supports initial & manual yaw calibration without 0°/360° wraparound jumps,
 * and handles iOS Safari requestPermission.
 */
export class DeviceOrientationController {
  private enabled = false;
  private calibrated = false;
  private hasSignal = false;

  // Reusable math objects (zero per-frame allocations)
  private readonly euler = new THREE.Euler();
  private readonly q0 = new THREE.Quaternion();
  private readonly rawQuat = new THREE.Quaternion();
  private readonly calibQuat = new THREE.Quaternion();
  private readonly targetQuat = new THREE.Quaternion();
  private readonly currentQuat = new THREE.Quaternion();
  private readonly tempForward = new THREE.Vector3();

  private alpha: number | null = null;
  private beta: number | null = null;
  private gamma: number | null = null;
  private absolute = false;
  private screenAngle = 0;

  private permissionStatus: PermissionStatus = 'prompt';

  constructor() {
    this.screenAngle = this.readScreenAngle();
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      this.permissionStatus = 'unsupported';
    }
  }

  public static requiresPermissionPrompt(): boolean {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return false;
    }
    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationEventiOS;
    return typeof ctor.requestPermission === 'function';
  }

  public getPermissionStatus(): PermissionStatus {
    return this.permissionStatus;
  }

  public isSignalActive(): boolean {
    return this.hasSignal;
  }

  public getRawData(): OrientationRawData {
    return {
      alpha: this.alpha,
      beta: this.beta,
      gamma: this.gamma,
      absolute: this.absolute,
      screenAngle: this.screenAngle,
      hasSignal: this.hasSignal,
    };
  }

  /**
   * Must be called inside a user gesture handler (click/tap) for iOS Safari.
   */
  public async requestPermission(): Promise<{ status: PermissionStatus; error?: string }> {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      this.permissionStatus = 'unsupported';
      return { status: 'unsupported', error: '当前浏览器不支持方向传感器（DeviceOrientation API）。' };
    }

    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationEventiOS;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res === 'granted') {
          this.permissionStatus = 'granted';
          return { status: 'granted' };
        }
        this.permissionStatus = 'denied';
        return {
          status: 'denied',
          error: '未授予动作与方向传感器权限，请在浏览器设置中允许后重试。',
        };
      } catch (err) {
        this.permissionStatus = 'error';
        const msg = err instanceof Error ? err.message : '请求方向传感器权限失败';
        return {
          status: 'error',
          error: `方向传感器权限请求失败（需 HTTPS 安全上下文）：${msg}`,
        };
      }
    }

    // Android Chrome & non-iOS browsers do not require explicit requestPermission()
    this.permissionStatus = 'granted';
    return { status: 'granted' };
  }

  public start(): void {
    if (this.enabled || typeof window === 'undefined') return;
    this.enabled = true;
    this.screenAngle = this.readScreenAngle();
    window.addEventListener('deviceorientation', this.onDeviceOrientation, false);
    window.addEventListener('orientationchange', this.onScreenOrientationChange, false);
    if (window.screen?.orientation) {
      window.screen.orientation.addEventListener('change', this.onScreenOrientationChange);
    }
  }

  public stop(): void {
    if (!this.enabled || typeof window === 'undefined') return;
    this.enabled = false;
    // 再次进入 AR 时，以新收到的第一帧姿态为准，不能沿用离开前的朝向。
    this.hasSignal = false;
    this.calibrated = false;
    window.removeEventListener('deviceorientation', this.onDeviceOrientation, false);
    window.removeEventListener('orientationchange', this.onScreenOrientationChange, false);
    if (window.screen?.orientation) {
      window.screen.orientation.removeEventListener('change', this.onScreenOrientationChange);
    }
  }

  /**
   * Recalibrates horizontal yaw so the phone's current facing direction becomes world forward (-Z).
   * Preserves pitch & roll so horizon stays aligned with gravity.
   */
  public recalibrate(): void {
    if (!this.hasSignal) {
      this.calibrated = false;
      return;
    }
    this.computeCalibrationFromRaw(this.rawQuat);
    this.calibrated = true;
    this.targetQuat.copy(this.calibQuat).multiply(this.rawQuat);
    this.currentQuat.copy(this.targetQuat);
  }

  /**
   * Applies smoothed orientation to the target quaternion.
   * Returns true if valid sensor data was applied.
   */
  public update(dt: number, outQuaternion: THREE.Quaternion): boolean {
    if (!this.enabled || !this.hasSignal) {
      return false;
    }

    this.targetQuat.copy(this.calibQuat).multiply(this.rawQuat);

    // 小于 0.5° 时抑制手抖，偏差达到 5° 时快速跟随。四元数夹角跨越北向仍连续。
    const errorDeg = THREE.MathUtils.radToDeg(this.currentQuat.angleTo(this.targetQuat));
    const followSpeed = THREE.MathUtils.lerp(14, 56, THREE.MathUtils.smoothstep(errorDeg, 0.5, 5));
    const t = 1 - Math.exp(-followSpeed * Math.min(dt, 0.1));
    this.currentQuat.slerp(this.targetQuat, t);
    outQuaternion.copy(this.currentQuat);
    return true;
  }

  public dispose(): void {
    this.stop();
  }

  private readScreenAngle(): number {
    if (typeof window === 'undefined') return 0;
    if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    const legacy = (window as unknown as { orientation?: number }).orientation;
    return typeof legacy === 'number' ? legacy : 0;
  }

  private readonly onScreenOrientationChange = (): void => {
    // 横竖屏切换只更新屏幕补偿，不把 90° 的布局变化当作玩家转身。
    const angle = this.readScreenAngle();
    const delta = THREE.MathUtils.degToRad(this.screenAngle - angle);
    this.screenAngle = angle;
    this.q0.setFromAxisAngle(ZEE, delta);
    this.rawQuat.multiply(this.q0);
    this.currentQuat.multiply(this.q0);
  };

  private readonly onDeviceOrientation = (event: DeviceOrientationEvent): void => {
    if (event.alpha === null || event.beta === null || event.gamma === null) {
      return;
    }

    this.alpha = event.alpha;
    this.beta = event.beta;
    this.gamma = event.gamma;
    this.absolute = Boolean(event.absolute);

    const alphaRad = THREE.MathUtils.degToRad(event.alpha); // Z
    const betaRad = THREE.MathUtils.degToRad(event.beta); // X'
    const gammaRad = THREE.MathUtils.degToRad(event.gamma); // Y''
    const orientRad = THREE.MathUtils.degToRad(this.screenAngle);

    // Standard W3C DeviceOrientation -> Three.js camera quaternion
    this.euler.set(betaRad, alphaRad, -gammaRad, 'YXZ');
    this.rawQuat.setFromEuler(this.euler);
    this.rawQuat.multiply(SCREEN_TRANSFORM);
    this.rawQuat.multiply(this.q0.setFromAxisAngle(ZEE, -orientRad));

    if (!this.hasSignal) {
      this.hasSignal = true;
      this.computeCalibrationFromRaw(this.rawQuat);
      this.calibrated = true;
      this.targetQuat.copy(this.calibQuat).multiply(this.rawQuat);
      this.currentQuat.copy(this.targetQuat);
    } else if (!this.calibrated) {
      this.computeCalibrationFromRaw(this.rawQuat);
      this.calibrated = true;
    }
  };

  private computeCalibrationFromRaw(raw: THREE.Quaternion): void {
    this.tempForward.copy(BASE_FORWARD).applyQuaternion(raw);
    const horizontalLenSq =
      this.tempForward.x * this.tempForward.x + this.tempForward.z * this.tempForward.z;
    if (horizontalLenSq > 1e-4) {
      // Yaw angle around +Y that maps current horizontal forward onto (0, 0, -1)
      const yawOffset = Math.atan2(this.tempForward.x, -this.tempForward.z);
      this.calibQuat.setFromAxisAngle(UP, yawOffset);
    } else {
      this.calibQuat.identity();
    }
  }
}
