import * as THREE from 'three';
import type { EdgeIndicator, RadarBlip } from '../types/game';
import type { Enemy } from './Enemy';

const RADAR_MAX_RANGE = 22;
// 提前一秒显示红色警报，相距不足 20° 的箭头只保留最紧急的一支。
const WARNING_SECONDS = 1;
const MIN_SEPARATION = THREE.MathUtils.degToRad(20);

/**
 * Computes 360° top-down radar blips (yaw-stabilized) and screen-edge red danger indicators
 * for off-screen enemies. Uses reusable vectors to avoid GC pressure.
 */
export class RadarSystem {
  private readonly camForward = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly invCamQuat = new THREE.Quaternion();
  private readonly localPos = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();

  public compute(
    camera: THREE.PerspectiveCamera,
    enemies: readonly Enemy[]
  ): { blips: RadarBlip[]; indicators: EdgeIndicator[] } {
    const blips: RadarBlip[] = [];
    const candidates: EdgeIndicator[] = [];

    // Horizontal forward vector (projected onto XZ plane so tilting phone doesn't flip radar)
    this.camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.camForward.y = 0;
    if (this.camForward.lengthSq() < 1e-4) {
      this.camForward.set(0, 0, -1);
    } else {
      this.camForward.normalize();
    }
    // Right vector in XZ plane: forward x UP(0,1,0) = (-fz, 0, fx)
    this.camRight.set(-this.camForward.z, 0, this.camForward.x);

    this.invCamQuat.copy(camera.quaternion).invert();

    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.isAlive()) continue;
      // 巨型裂隙预警只显示主体方向，出场完成后再分别标出双核。
      if (enemy.role === 'core' && enemy.state === 'spawning') continue;

      const pos = enemy.root.position;
      const dist = pos.length();
      const secondsToAttack = enemy.secondsToAttack(dist);
      const urgent = secondsToAttack <= WARNING_SECONDS;

      // 1. Radar blip (yaw-stabilized top-down)
      const relRight = pos.x * this.camRight.x + pos.z * this.camRight.z;
      const relForward = pos.x * this.camForward.x + pos.z * this.camForward.z;

      let rx = relRight / RADAR_MAX_RANGE;
      let ry = -relForward / RADAR_MAX_RANGE; // -1 is top (front of player)
      const mag = Math.hypot(rx, ry);
      if (mag > 0.94) {
        rx = (rx / mag) * 0.94;
        ry = (ry / mag) * 0.94;
      }

      blips.push({
        id: enemy.id,
        type: enemy.role === 'normal' ? enemy.skin : enemy.role,
        x: rx,
        y: ry,
        distance: dist,
        urgent,
      });

      // 2. Screen-edge danger indicator for enemies outside camera FOV
      this.localPos.copy(pos).applyQuaternion(this.invCamQuat);
      this.projected.copy(pos).project(camera);

      const isBehind = this.localPos.z >= 0;
      const isOffscreen =
        isBehind || Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1;

      if (isOffscreen) {
        // 身后目标指向下方或左右后方，避免把正后方稍高的怪物误报为正上方。
        const angle = Math.atan2(this.localPos.x, isBehind ? -this.localPos.z : this.localPos.y);
        candidates.push({
          id: enemy.id,
          angle,
          urgent,
          secondsToAttack,
          intensity: THREE.MathUtils.clamp(1 - (secondsToAttack - WARNING_SECONDS) / 6, 0.4, 1),
          distance: dist,
        });
      }
    }

    // 用余弦比较方向，跨越 -π / π 时也能合并背后的相邻箭头。
    candidates.sort((a, b) => a.secondsToAttack - b.secondsToAttack || a.distance - b.distance);
    const indicators: EdgeIndicator[] = [];
    for (const candidate of candidates) {
      const overlaps = indicators.some(
        (other) => Math.cos(candidate.angle - other.angle) > Math.cos(MIN_SEPARATION)
      );
      if (!overlaps) indicators.push(candidate);
      if (indicators.length === 6) break;
    }

    return { blips, indicators };
  }
}
