import * as THREE from 'three';
import type { EdgeIndicator, RadarBlip } from '../types/game';
import type { Enemy } from './Enemy';

const RADAR_MAX_RANGE = 22;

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
    const indicators: EdgeIndicator[] = [];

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

      const pos = enemy.root.position;
      const dist = pos.length();
      const danger = THREE.MathUtils.clamp(1 - (dist - 3) / 14, 0.15, 1);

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
        type: enemy.type,
        x: rx,
        y: ry,
        distance: dist,
        danger,
      });

      // 2. Screen-edge danger indicator for enemies outside camera FOV
      this.localPos.copy(pos).applyQuaternion(this.invCamQuat);
      this.projected.copy(pos).project(camera);

      const isBehind = this.localPos.z > 0;
      const isOffscreen =
        isBehind || Math.abs(this.projected.x) > 0.92 || Math.abs(this.projected.y) > 0.92;

      if (isOffscreen) {
        // Angle around screen center: 0 = top, +PI/2 = right, PI = bottom, -PI/2 = left
        const angle = Math.atan2(this.localPos.x, this.localPos.y);
        indicators.push({
          id: enemy.id,
          angle,
          intensity: danger,
          distance: dist,
        });
      }
    }

    // Sort indicators by intensity descending and cap to 6 clearest threats
    if (indicators.length > 6) {
      indicators.sort((a, b) => b.intensity - a.intensity);
      indicators.length = 6;
    }

    return { blips, indicators };
  }
}
