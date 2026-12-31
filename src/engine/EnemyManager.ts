import * as THREE from 'three';
import { Lord } from './Lord';
import { waveAt, type Wave } from './Waves';
import type { EnemyType } from '../types/game';
import { disposeSharedEnemyGeometries, Enemy } from './Enemy';

export interface EnemyUpdateEvents {
  // 同帧多次攻击分别记录，一次护盾只抵消第一击。
  attacks: { position: THREE.Vector3; damage: number }[];
  supply?: 'fixed' | 'random';
  spawns: { position: THREE.Vector3; giant: boolean }[];
  clearRifts: boolean;
  bossPhasePos?: THREE.Vector3;
  laserWarningPos?: THREE.Vector3;
}

/**
 * Spawns, updates, and manages all 3D monsters in independent world coordinates
 * across the full 360° sphere around the player.
 */
export class EnemyManager {
  private readonly scene: THREE.Scene;
  private readonly enemies: Enemy[] = [];
  private readonly enemyMap = new Map<string, Enemy>();

  private wave: Wave | null = null;
  public lord: Lord | null = null;
  private spawnTimer = 0.6;
  private spawnedTotal = 0;
  private readonly targets: THREE.Mesh[] = [];
  private debugTargetMode = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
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

  /** 自动射击复用列表，渲染前同步本帧的怪物移动和出场缩放。 */
  public getRaycastTargets(): THREE.Mesh[] {
    this.targets.length = 0;
    for (const enemy of this.enemies) {
      if (!enemy.targetable) continue;
      enemy.hitCollider.updateWorldMatrix(true, false);
      this.targets.push(enemy.hitCollider);
    }
    return this.targets;
  }

  public getEnemyById(id: string): Enemy | undefined {
    return this.enemyMap.get(id);
  }

  public reset(): void {
    this.wave = null;
    this.lord?.dispose();
    this.lord = null;
    this.targets.length = 0;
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

  /** 经典模式按局内秒数推进，生存模式沿用原刷怪曲线。 */
  public update(dt: number, elapsedProgress: number, classicTime: number | null): EnemyUpdateEvents {
    const events: EnemyUpdateEvents = {
      attacks: [],
      spawns: [],
      clearRifts: false,
    };

    let enemyDt = dt;
    const wave = classicTime === null ? null : waveAt(classicTime);
    if (classicTime !== null && wave && wave !== this.wave) {
      // 补给与预警清场，不计击杀分，以保证玩家有完整准备时间。
      if (wave.id === 'supply' || wave.id === 'warning') {
        this.reset();
        events.clearRifts = true;
        events.supply = wave.id === 'supply' ? 'fixed' : 'random';
      }
      this.wave = wave;
      this.spawnTimer = 0;
      if (wave.id === 'warning') {
        // 跨入预警时仅计算波次内的帧时间，双核与决战倒计时同步解锁。
        enemyDt = classicTime - wave.start;
        const lord = new Lord(this.scene);
        this.lord = lord;
        for (const part of [lord.body, ...lord.cores]) {
          this.enemies.push(part);
          this.enemyMap.set(part.id, part);
        }
        events.spawns.push({ position: lord.body.root.position, giant: true });
      }
    }
    if (!this.debugTargetMode && wave?.interval !== 0) {
      this.spawnTimer -= dt;
      const alive = this.getAliveCount();
      // 各画质沿用原始 4～12 只的难度曲线，渲染降档不影响刷怪。
      const targetMax = Math.round(4 + elapsedProgress * 8);

      if (this.spawnTimer <= 0 && alive < targetMax) {
        const pos = this.spawnRandomEnemy(elapsedProgress);
        events.spawns.push({ position: pos, giant: false });

        // Spawn interval tightens from ~2.4s down to ~1.05s
        const baseInterval = THREE.MathUtils.lerp(2.4, 1.05, elapsedProgress);
        this.spawnTimer = wave?.interval ?? baseInterval * (0.8 + Math.random() * 0.4);
      }
    }

    // Update all enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const dmg = enemy.update(enemyDt);
      if (dmg > 0) {
        events.attacks.push({ position: enemy.root.position.clone(), damage: dmg });
      }

      if (enemy.state === 'dead') {
        this.scene.remove(enemy.root);
        enemy.dispose();
        this.enemyMap.delete(enemy.id);
        this.enemies.splice(i, 1);
      }
    }

    if (this.lord) {
      const lordResult = this.lord.update(enemyDt, () => {
        for (const x of [-4,4]) {
          const pos = new THREE.Vector3(x,0,-10);
          this.spawn('bug', pos, 1);
          events.spawns.push({ position: pos, giant: false });
        }
      });
      if (lordResult.phaseChanged) {
        events.bossPhasePos = this.lord.body.root.position;
      }
      if (lordResult.laserWarning) {
        events.laserWarningPos = this.lord.body.root.position;
      }
      if (lordResult.damage) {
        events.attacks.push({ position: this.lord.body.root.position, damage: lordResult.damage });
      }
    }
    return events;
  }

  public dispose(): void {
    this.reset();
    disposeSharedEnemyGeometries();
  }

  /** 首道裂隙固定在眼平线前方，后续按波次选择敌人和方位。 */
  private spawnRandomEnemy(elapsedProgress: number): THREE.Vector3 {
    if (this.wave?.id === 'intro' && this.spawnedTotal === 0) {
      const front = new THREE.Vector3(0, 0, -14);
      this.spawn('eye', front, 1);
      return front;
    }
    const type = this.wave?.id === 'intro' ? 'eye' : this.wave?.id === 'invasion' ?
      (this.spawnedTotal % 2 ? 'bug' : 'crystal') : this.pickEnemyType(elapsedProgress);
    const radius = 13 + Math.random() * 8;

    // Horizontal azimuth: strongly favor the player's front view so combat stays
    // comfortable without constant 180° turns:
    // ~75% core front cone (-50°..+50°), ~18% front flanks (±50°..±90°), ~7% rare rear ambush.
    let azimuth: number;
    if (this.wave?.id === 'intro') {
      azimuth = (Math.random() - 0.5) * 0.32;
    } else if (this.wave?.id === 'flanks') {
      azimuth = (this.spawnedTotal % 2 ? 1 : -1) * 0.95;
    } else if (this.spawnedTotal === 0) {
      azimuth = THREE.MathUtils.degToRad((Math.random() - 0.5) * 40); // Dead-ahead (-20°..+20°)
    } else if (this.spawnedTotal === 1) {
      const side = Math.random() > 0.5 ? 1 : -1;
      azimuth = THREE.MathUtils.degToRad(side * (25 + Math.random() * 30)); // Front-left or front-right
    } else {
      const r = Math.random();
      if (r < 0.75) {
        azimuth = THREE.MathUtils.degToRad((Math.random() - 0.5) * 100); // Core front (-50°..+50°)
      } else if (r < 0.93) {
        const side = Math.random() > 0.5 ? 1 : -1;
        azimuth = THREE.MathUtils.degToRad(side * (50 + Math.random() * 40)); // Side flanks (±50°..±90°)
      } else {
        azimuth = Math.PI * 0.5 + Math.random() * Math.PI; // Occasional rear (+90°..+270°)
      }
    }

    // Vertical elevation: keep enemies in a comfortable eye-level frontal band (-10° to +12°),
    // weighted toward horizontal (~0°) so the player never has to raise the phone overhead.
    const centeredRand = (Math.random() + Math.random()) * 0.5; // 0..1 peaked at 0.5
    const elevation = THREE.MathUtils.degToRad(-10 + centeredRand * 22);
    const horiz = Math.cos(elevation) * radius;
    const x = Math.sin(azimuth) * horiz;
    const y = Math.sin(elevation) * radius;
    const z = -Math.cos(azimuth) * horiz;

    const pos = new THREE.Vector3(x, y, z);
    const speedMult = 1 + elapsedProgress * 0.45;
    this.spawn(type, pos, speedMult);
    return pos;
  }

  /** 普通刷怪和领主召唤共用出场效果。 */
  private spawn(type: EnemyType, pos: THREE.Vector3, speedMult: number) {
    const elite = this.wave?.id === 'elite' && this.spawnedTotal % 3 === 0;
    // 首只固定蓝色，之后仅在普通怪名额内抽取外观，不改变怪物种类概率。
    const eyeSkin = type === 'eye' && this.spawnedTotal > 0 && !elite
      ? (['sky', 'flame', 'sprout'] as const)[Math.floor(Math.random() * 3)] : 'sky';
    const enemy = new Enemy(type, pos, speedMult, false, elite ? 'elite' : 'normal', 0, eyeSkin);

    this.enemies.push(enemy);
    this.enemyMap.set(enemy.id, enemy);
    this.scene.add(enemy.root);
    this.spawnedTotal++;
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
