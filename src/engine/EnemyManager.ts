import * as THREE from 'three';
import type { EnemyType, QualityLevel } from '../types/game';
import { disposeSharedEnemyGeometries, Enemy } from './Enemy';

export interface EnemyUpdateEvents {
  playerDamage: number;
  attackPositions: THREE.Vector3[];
  spawnPositions: THREE.Vector3[];
}

/**
 * Spawns, updates, and manages all 3D monsters in independent world coordinates
 * across the full 360° sphere around the player.
 */
export class EnemyManager {
  private readonly scene: THREE.Scene;
  private readonly enemies: Enemy[] = [];
  private readonly enemyMap = new Map<string, Enemy>();

  private spawnTimer = 0.6;
  private spawnedTotal = 0;
  private maxEnemies = 12;
  private debugTargetMode = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public setQuality(quality: QualityLevel): void {
    this.maxEnemies = quality === 'high' ? 12 : quality === 'medium' ? 9 : 7;
  }

  public setDebugTargetMode(enabled: boolean): void {
    this.debugTargetMode = enabled;
  }

  public getEnemies(): readonly Enemy[] {
    return this.enemies;
  }

  public getAliveCount(): number {
    let count = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isAlive()) count++;
    }
    return count;
  }

  public getRaycastTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.isAlive()) {
        targets.push(e.hitCollider);
      }
    }
    return targets;
  }

  public getEnemyById(id: string): Enemy | undefined {
    return this.enemyMap.get(id);
  }

  public reset(): void {
    for (const enemy of this.enemies) {
      this.scene.remove(enemy.root);
      enemy.dispose();
    }
    this.enemies.length = 0;
    this.enemyMap.clear();
    this.spawnTimer = 0.5;
    this.spawnedTotal = 0;
  }

  /**
   * Spawns 6 fixed targets in 360° directions (Front, Back, Left, Right, Up-Left, Up-Right)
   * for Stage-1 AR orientation verification.
   */
  public spawnVerificationTargets(): THREE.Vector3[] {
    this.reset();
    const specs: Array<{ type: EnemyType; pos: [number, number, number] }> = [
      { type: 'eye', pos: [0, 0.3, -10] },
      { type: 'bug', pos: [10, 0.2, 0] },
      { type: 'crystal', pos: [0, 0.5, 11] },
      { type: 'eye', pos: [-10, 0.2, 0] },
      { type: 'bug', pos: [-7, 4.2, -7] },
      { type: 'crystal', pos: [7, 4.2, 7] },
    ];
    const positions: THREE.Vector3[] = [];
    for (const s of specs) {
      const pos = new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]);
      const enemy = new Enemy(s.type, pos, 1, true);
      this.enemies.push(enemy);
      this.enemyMap.set(enemy.id, enemy);
      this.scene.add(enemy.root);
      positions.push(pos);
    }
    return positions;
  }

  /**
   * Updates spawning, movement, attacks, and cleanup.
   * @param elapsedProgress 0..1 progress through the 60s survival match
   */
  public update(dt: number, elapsedProgress: number): EnemyUpdateEvents {
    const events: EnemyUpdateEvents = {
      playerDamage: 0,
      attackPositions: [],
      spawnPositions: [],
    };

    // Spawn logic (disabled when in fixed verification target mode)
    if (!this.debugTargetMode) {
      this.spawnTimer -= dt;
      const alive = this.getAliveCount();
      const targetMax = Math.min(this.maxEnemies, Math.round(4 + elapsedProgress * 8));

      if (this.spawnTimer <= 0 && alive < targetMax) {
        const pos = this.spawnRandomEnemy(elapsedProgress);
        events.spawnPositions.push(pos);

        // Spawn interval tightens from ~2.4s down to ~1.05s
        const baseInterval = THREE.MathUtils.lerp(2.4, 1.05, elapsedProgress);
        this.spawnTimer = baseInterval * (0.8 + Math.random() * 0.4);
      }
    }

    // Update all enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const dmg = enemy.update(dt);
      if (dmg > 0) {
        events.playerDamage += dmg;
        events.attackPositions.push(enemy.root.position.clone());
      }

      if (enemy.state === 'dead') {
        this.scene.remove(enemy.root);
        enemy.dispose();
        this.enemyMap.delete(enemy.id);
        this.enemies.splice(i, 1);
      }
    }

    return events;
  }

  public dispose(): void {
    this.reset();
    disposeSharedEnemyGeometries();
  }

  private spawnRandomEnemy(elapsedProgress: number): THREE.Vector3 {
    const type = this.pickEnemyType(elapsedProgress);
    const radius = 13 + Math.random() * 8;

    // First 2 spawns appear somewhat in front so the player immediately sees action;
    // subsequent spawns cover the entire 360° surroundings (front, back, sides, elevated).
    let azimuth: number;
    if (this.spawnedTotal === 0) {
      azimuth = (Math.random() - 0.5) * 0.8; // Front arc (-Z)
    } else if (this.spawnedTotal === 1) {
      azimuth = (Math.random() > 0.5 ? 1 : -1) * (0.9 + Math.random() * 0.7); // Left or right
    } else {
      azimuth = Math.random() * Math.PI * 2; // Full 360°
    }

    // Elevation: mostly eye-level to upper sky (-8° to +35°)
    const elevation = THREE.MathUtils.degToRad(-8 + Math.random() * 43);
    const horiz = Math.cos(elevation) * radius;
    const x = Math.sin(azimuth) * horiz;
    const y = Math.sin(elevation) * radius;
    const z = -Math.cos(azimuth) * horiz;

    const pos = new THREE.Vector3(x, y, z);
    const speedMult = 1 + elapsedProgress * 0.45;
    const enemy = new Enemy(type, pos, speedMult, false);

    this.enemies.push(enemy);
    this.enemyMap.set(enemy.id, enemy);
    this.scene.add(enemy.root);
    this.spawnedTotal++;

    return pos;
  }

  private pickEnemyType(elapsedProgress: number): EnemyType {
    const r = Math.random();
    if (elapsedProgress < 0.25) {
      return r < 0.65 ? 'eye' : 'bug';
    }
    if (r < 0.42) return 'eye';
    if (r < 0.78) return 'bug';
    return 'crystal';
  }
}
