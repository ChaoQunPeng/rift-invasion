import * as THREE from 'three';
import { MAGAZINE_SIZE, magazines, type Weapon } from '../state/GameState';
import type { Levels } from './Progression';
import type { Enemy } from './Enemy';
import type { EnemyManager } from './EnemyManager';

// 一次开火只扣一发子弹，每个目标单独结算伤害和击杀。
export interface Impact {
  enemy: Enemy;
  isKill: boolean;
  isCrit: boolean;
  damage: number;
  shieldHit?: 'absorb' | 'break';
  origin: THREE.Vector3;
  point: THREE.Vector3;
  visible: boolean;
  screenX: number;
  screenY: number;
}

export interface ShotOutcome {
  muzzlePos: THREE.Vector3;
  impacts: Impact[];
  missPoint?: THREE.Vector3;
}

// 自动开火只认准星直击，辅助模式只修正手动射击的擦边弹。
type FireMode = 'manual' | 'assisted' | 'auto';
const ASSIST_ANGLE = THREE.MathUtils.degToRad(1.5);
const CENTER_NDC = new THREE.Vector2(0, 0);

/**
 * Procedural sci-fi energy weapon attached to the camera,
 * plus center-screen Raycaster shooting, magazine management, recoil, and muzzle flash.
 */
export class WeaponSystem {
  public readonly weaponGroup: THREE.Group;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly muzzleAnchor: THREE.Object3D;
  private readonly muzzleFlashMesh: THREE.Mesh;
  private readonly energyRailMat: THREE.MeshStandardMaterial;

  private shotgun = false;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private ammo = MAGAZINE_SIZE;
  private maxAmmo = MAGAZINE_SIZE;
  private infiniteAmmo = false;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.35;

  private fireCooldown = 0;
  private fireInterval = 0.135;
  private triggerHeld = false;

  // Visual recoil & flash state
  private recoilOffset = 0;
  private flashTimer = 0;
  private idleTime = 0;

  // Reusable vectors
  private readonly muzzleWorld = new THREE.Vector3();
  private readonly targetWorld = new THREE.Vector3();
  private readonly assistPoint = new THREE.Vector3();
  private readonly hits: THREE.Intersection[] = [];
  private readonly projVec = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.weaponGroup = new THREE.Group();
    // Positioned at lower-right foreground of camera view
    this.weaponGroup.position.set(0.24, -0.27, -0.52);

    // Build procedural futuristic pulse emitter
    const bodyMat = this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.35,
      metalness: 0.85,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.7,
    });
    this.energyRailMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });

    // Main receiver chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.38), bodyMat);
    this.weaponGroup.add(chassis);

    // Top holographic shroud
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, 0.28), accentMat);
    shroud.position.set(0, 0.055, -0.02);
    this.weaponGroup.add(shroud);

    // Left & right plasma rails
    const railGeo = new THREE.BoxGeometry(0.016, 0.022, 0.36);
    const leftRail = new THREE.Mesh(railGeo, this.energyRailMat);
    leftRail.position.set(-0.058, 0.015, -0.06);
    this.weaponGroup.add(leftRail);

    const rightRail = new THREE.Mesh(railGeo, this.energyRailMat);
    rightRail.position.set(0.058, 0.015, -0.06);
    this.weaponGroup.add(rightRail);

    // Barrel emitter ring
    const barrelRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.008, 8, 20),
      this.energyRailMat
    );
    barrelRing.position.set(0, 0.01, -0.22);
    this.weaponGroup.add(barrelRing);

    // Muzzle anchor
    this.muzzleAnchor = new THREE.Object3D();
    this.muzzleAnchor.position.set(0, 0.01, -0.25);
    this.weaponGroup.add(this.muzzleAnchor);

    // Muzzle flash star
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), flashMat);
    this.muzzleFlashMesh.position.set(0, 0.01, -0.26);
    this.weaponGroup.add(this.muzzleFlashMesh);

    this.camera.add(this.weaponGroup);
  }

  public getAmmo(): number {
    return this.ammo;
  }

  public getMaxAmmo(): number {
    return this.maxAmmo;
  }

  public getIsReloading(): boolean {
    return this.isReloading;
  }

  public getReloadProgress(): number {
    return this.isReloading ? Math.min(1, 1 - this.reloadTimer / this.reloadDuration) : 0;
  }

  public setInfiniteAmmo(enabled: boolean): void {
    this.infiniteAmmo = enabled;
    if (enabled) {
      this.isReloading = false;
      this.reloadTimer = 0;
      this.ammo = this.maxAmmo;
    }
  }

  public setTriggerHeld(held: boolean): void {
    this.triggerHeld = held;
  }

  public startReload(): boolean {
    if (this.infiniteAmmo || this.isReloading || this.ammo >= this.maxAmmo) return false;
    this.isReloading = true;
    this.reloadTimer = this.reloadDuration;
    return true;
  }

  /** 开局装备选定武器和已解锁涂装，局内强化独立计算。 */
  public reset(weapon: Weapon, color: number): void {
    this.shotgun = weapon === 'shotgun';
    this.maxAmmo = magazines[weapon];
    this.reloadDuration = this.shotgun ? 1.9 : 1.35;
    this.fireInterval = this.shotgun ? 0.65 : 0.135;
    this.weaponGroup.scale.set(this.shotgun ? 1.35 : 1, 1, this.shotgun ? 0.82 : 1);
    this.bodyMat.color.setHex(color);
    this.ammo = this.maxAmmo;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.triggerHeld = false;
    this.recoilOffset = 0;
    this.flashTimer = 0;
  }

  public update(
    dt: number,
    enemyManager: EnemyManager,
    settings: { aimAssist: boolean; autoFire: boolean; levels: Levels }
  ): { shot: ShotOutcome | null; reloadStarted: boolean; reloadCompleted: boolean } {
    this.idleTime += dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    let reloadStarted = false;
    let reloadCompleted = false;

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.reloadTimer = 0;
        this.ammo = this.maxAmmo;
        reloadCompleted = true;
      }
    }

    // 手动输入优先，所有开火方式共用弹匣、换弹和射速限制。
    let shot: ShotOutcome | null = null;
    if (this.triggerHeld || settings.autoFire) {
      const mode = this.triggerHeld ? (settings.aimAssist ? 'assisted' : 'manual') : 'auto';
      ({ shot, reloadStarted } = this.tryFireOnce(enemyManager, mode, settings.levels));
    }

    // Update weapon animation (sway, recoil kickback, reload tilt)
    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, dt * 16));
    const swayX = Math.sin(this.idleTime * 1.8) * 0.005;
    const swayY = Math.cos(this.idleTime * 3.6) * 0.004;

    const reloadTilt = this.isReloading
      ? Math.sin(this.getReloadProgress() * Math.PI) * 0.45
      : 0;

    this.weaponGroup.position.set(
      0.24 + swayX,
      -0.27 + swayY - reloadTilt * 0.12,
      -0.52 + this.recoilOffset
    );
    this.weaponGroup.rotation.set(
      this.recoilOffset * 1.4 - reloadTilt * 0.8,
      0,
      reloadTilt * 0.35
    );

    // Muzzle flash fade
    const flashMat = this.muzzleFlashMesh.material as THREE.MeshBasicMaterial;
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const p = Math.max(0, this.flashTimer / 0.06);
      flashMat.opacity = p * 0.95;
      this.muzzleFlashMesh.scale.setScalar(0.7 + p * 0.9);
      this.muzzleFlashMesh.rotation.z += dt * 35;
    } else {
      flashMat.opacity = 0;
    }

    // Pulse weapon rail color when reloading or low ammo
    if (this.isReloading) {
      this.energyRailMat.emissive.setHex(0xa855f7);
      this.energyRailMat.emissiveIntensity = 1.2 + Math.sin(this.idleTime * 16) * 0.8;
    } else if (this.ammo <= this.maxAmmo * 0.2) {
      this.energyRailMat.emissive.setHex(0xf43f5e);
      this.energyRailMat.emissiveIntensity = 1.5;
    } else {
      this.energyRailMat.emissive.setHex(0x06b6d4);
      this.energyRailMat.emissiveIntensity = 1.8;
    }

    return { shot, reloadStarted, reloadCompleted };
  }

  /** 点射、长按和自动射击共用的单次开火入口。 */
  public tryFireOnce(enemyManager: EnemyManager, mode: FireMode, levels: Levels): {
    shot: ShotOutcome | null;
    reloadStarted: boolean;
  } {
    if (this.isReloading || this.fireCooldown > 0) {
      return { shot: null, reloadStarted: false };
    }
    if (!this.infiniteAmmo && this.ammo <= 0) {
      const reloadStarted = this.startReload();
      return { shot: null, reloadStarted };
    }

    const shot = this.executeShot(enemyManager, mode, levels);
    let reloadStarted = false;
    if (!this.infiniteAmmo && this.ammo === 0) {
      reloadStarted = this.startReload();
    }
    return { shot, reloadStarted };
  }

  public dispose(): void {
    this.camera.remove(this.weaponGroup);
    this.weaponGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }

  /** 找到与准星角距最小的目标边缘，只向内修正少许，保持摄像头朝向不变。 */
  private assistRay(targets: THREE.Mesh[]): void {
    const ray = this.raycaster.ray;
    let bestGap = ASSIST_ANGLE;
    let selected = false;
    for (const target of targets) {
      const center = this.projVec.setFromMatrixPosition(target.matrixWorld);
      const offset = this.targetWorld.subVectors(center, ray.origin);
      const depth = offset.dot(ray.direction);
      if (depth <= 0) continue;

      // 单位球的世界半径已包含出场缩放。以轮廓为基准，远近目标都有相同的角度容差。
      const radius = target.matrixWorld.getMaxScaleOnAxis();
      const gap = offset.angleTo(ray.direction) - Math.asin(radius / offset.length());
      if (gap >= bestGap) continue;
      bestGap = gap;
      selected = true;
      ray.at(depth, this.assistPoint).sub(center).setLength(radius * 0.88).add(center);
    }
    if (!selected) return;

    // 按修正后的方向重新检测所有目标，避免穿透前方怪物。
    ray.lookAt(this.assistPoint);
    this.raycaster.intersectObjects(targets, false, this.hits);
  }

  /** 确认目标后再扣弹，自动瞄准落空时不产生后坐力或开火冷却。 */
  private executeShot(enemyManager: EnemyManager, mode: FireMode, levels: Levels): ShotOutcome | null {
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(CENTER_NDC, this.camera);
    const targets = enemyManager.getRaycastTargets();
    this.hits.length = 0;
    this.raycaster.intersectObjects(targets, false, this.hits);
    if (mode === 'auto' && !this.hits.length) return null;
    const assisted = mode === 'assisted' && !this.hits.length;
    if (assisted) this.assistRay(targets);

    if (!this.infiniteAmmo) this.ammo--;
    this.fireCooldown = this.fireInterval / (1 + levels.haste * 0.25);
    this.recoilOffset = 0.065;
    this.flashTimer = 0.06;
    this.muzzleAnchor.getWorldPosition(this.muzzleWorld);

    const muzzlePos = this.muzzleWorld.clone();
    const impacts: Impact[] = [];
    // 中心弹沿用辅助修正，外围六弹按相机局部方向均匀散布。整枪只扣一次弹。
    const ray = this.raycaster.ray;
    const forward = ray.direction.clone();
    const grouped = new Map<Enemy, { point: THREE.Vector3; count: number; crit: boolean }>();
    for (let i = 0; i < (this.shotgun ? 7 : 1); i++) {
      if (i > 0) {
        const angle = (i - 1) * Math.PI / 3;
        ray.direction.set(Math.cos(angle), Math.sin(angle), 0)
          .applyQuaternion(this.camera.quaternion).multiplyScalar(Math.tan(THREE.MathUtils.degToRad(4)))
          .add(forward).normalize();
        this.hits.length = 0;
        this.raycaster.intersectObjects(targets, false, this.hits);
      }
      // 穿透按每条射线独立计数，只有中心直击可暴击。
      const seen = new Set<Enemy>();
      for (const hit of this.hits) {
        const enemy = enemyManager.getEnemyById(hit.object.userData.enemyId);
        if (!enemy || seen.has(enemy)) continue;
        const collider = hit.object.matrixWorld;
        const crit = i === 0 && !assisted && !seen.size &&
          ray.distanceToPoint(this.projVec.setFromMatrixPosition(collider)) < collider.getMaxScaleOnAxis() * 0.45;
        const group = grouped.get(enemy);
        if (group) group.count++;
        else grouped.set(enemy, { point: hit.point, count: 1, crit });
        seen.add(enemy);
        if (seen.size >= 1 + levels.pierce) break;
      }
    }
    ray.direction.copy(forward);
    const firstHit = grouped.values().next().value;
    if (!firstHit) return { muzzlePos, impacts, missPoint: ray.at(32, new THREE.Vector3()) };

    // 同目标合并伤害后再破盾、冰冻与计分，分裂和闪电每枪只触发一次。
    const base = 24 * (1 + 0.3 * levels.power);
    const struck = new Set(grouped.keys());
    for (const [enemy, { point, count, crit }] of grouped) {
      const multiplier = crit ? (enemy.weak ? 2.5 : 1.45) : 1;
      const damage = Math.round(base * (this.shotgun ? 0.65 : 1) * (count - 1 + multiplier) + Math.random() * 4 - 2);
      impacts.push(this.hit(enemy, muzzlePos, point, damage, crit, levels.frost > 0));
    }

    // 分裂弹先寻找准星周围 25° 内的目标，闪电再从主命中点逐跳寻找最近目标。
    // 同一发的所有分支共享命中记录，避免破盾后同一发再次伤害本体。
    if (levels.split || levels.chain) {
      const candidates = enemyManager.getEnemies().filter(e => e.targetable && !struck.has(e));
      if (levels.split) {
        const angle = (e: Enemy) => e.root.position.angleTo(this.raycaster.ray.direction);
        const nearby = candidates.filter(e => angle(e) <= THREE.MathUtils.degToRad(25));
        nearby.sort((a, b) => angle(a) - angle(b));
        for (const enemy of nearby.slice(0, 2)) {
          const point = enemy.root.position.clone();
          impacts.push(this.hit(enemy, muzzlePos, point, Math.round(base / 2), false, levels.frost > 0));
          struck.add(enemy);
        }
      }
      if (levels.chain) {
        let from = firstHit.point;
        for (let jump = 0; jump < 2; jump++) {
          let nearest: Enemy | undefined;
          let range = 10;
          for (const enemy of candidates) {
            if (struck.has(enemy)) continue;
            const distance = enemy.root.position.distanceTo(from);
            if (distance > range) continue;
            nearest = enemy;
            range = distance;
          }
          if (!nearest) break;
          const point = nearest.root.position.clone();
          impacts.push(this.hit(nearest, from, point, 18));
          struck.add(nearest);
          from = point;
        }
      }
    }
    return { muzzlePos, impacts };
  }

  /** 脉冲覆盖当前画面内的目标中心，排除背后、出场中及尚未解锁的领主主体。 */
  public pulse(enemies: readonly Enemy[]): Impact[] {
    this.camera.updateMatrixWorld(true);
    const impacts: Impact[] = [];
    for (const enemy of enemies) {
      if (!enemy.targetable) continue;
      const point = enemy.root.position.clone();
      const ndc = this.projVec.copy(point).project(this.camera);
      if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || Math.abs(ndc.z) > 1) continue;
      impacts.push(this.hit(enemy, this.camera.position, point, 80));
    }
    return impacts;
  }

  /** 所有伤害遵守护盾吸收规则，飘字使用击退前的世界坐标。 */
  private hit(
    enemy: Enemy, origin: THREE.Vector3, point: THREE.Vector3,
    amount: number, isCrit = false, frost = false
  ): Impact {
    const shield = enemy.shield;
    const damage = shield > 0 ? Math.min(shield, amount) : amount;
    // 主弹和穿透沿实际射线击退，分裂弹及脉冲沿玩家到目标的方向推开。
    const direction = this.targetWorld.copy(point).normalize();
    const isKill = enemy.takeDamage(damage, direction);
    if (frost && !isKill) enemy.frozenFor = 0.6;
    const screen = this.projVec.copy(point).project(this.camera);
    return {
      enemy, origin, point, isCrit, isKill, damage,
      shieldHit: shield > 0 ? (enemy.shield > 0 ? 'absorb' : 'break') : undefined,
      visible: Math.abs(screen.z) <= 1 && Math.abs(screen.x) <= 1 && Math.abs(screen.y) <= 1,
      screenX: (screen.x * 0.5 + 0.5) * 100,
      screenY: (-screen.y * 0.5 + 0.5) * 100,
    };
  }
}
