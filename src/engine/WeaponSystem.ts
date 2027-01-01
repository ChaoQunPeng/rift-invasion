import { spreadRings } from './pickups/items/Spread';
import * as THREE from 'three';
import { MAGAZINE_SIZE } from '../state/GameState';
import type { Levels } from './Progression';
import type { Enemy } from './Enemy';
import type { EnemyManager } from './EnemyManager';

/** 激光目标端的初始外半径，渲染与擦边判定共用世界单位。 */
export const BEAM_TIP_RADIUS = 0.018;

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
  pickup?: THREE.Object3D;
  sideMisses?: THREE.Vector3[];
}

export interface WeaponLayout {
  x: number;
  y: number;
  z: number;
  scale: number;
}

/**
 * 根据相机视口宽高比计算武器挂点。
 * PerspectiveCamera 固定垂直 FOV，竖屏时水平视锥收窄，
 * 需要将枪模按视锥宽度回拉、适度缩放并抬升高度，避免右侧裁切或被底部弹药栏遮挡。
 */
export function computeWeaponLayout(aspect: number, fovDeg: number, out: WeaponLayout): WeaponLayout {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const halfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const portrait = THREE.MathUtils.clamp((1.25 - safeAspect) / (1.25 - 0.5), 0, 1);
  const t = portrait * portrait * (3 - 2 * portrait);

  const z = THREE.MathUtils.lerp(-0.52, -0.56, t);
  const halfW = -z * halfTan * Math.max(safeAspect, 0.35);

  out.x = Math.min(0.24, halfW * THREE.MathUtils.lerp(0.64, 0.6, t));
  out.y = THREE.MathUtils.lerp(-0.27, -0.178, t);
  out.z = z;
  out.scale = THREE.MathUtils.lerp(1, 0.72, t);
  return out;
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

  private readonly bodyMat: THREE.MeshStandardMaterial;
  private ammo = MAGAZINE_SIZE;
  private maxAmmo = MAGAZINE_SIZE;
  private infiniteAmmo = false;
  private isReloading = false;
  private reloadTimer = 0;
  private readonly reloadDuration = 1.35;

  private fireCooldown = 0;
  private readonly fireInterval = 0.135;
  private triggerHeld = false;

  // Visual recoil & flash state
  private recoilOffset = 0;
  private flashTimer = 0;
  private idleTime = 0;
  private readonly layout: WeaponLayout = { x: 0.24, y: -0.27, z: -0.52, scale: 1 };
  private lastAspect = -1;
  private lastFov = -1;

  // Reusable vectors
  private readonly muzzleWorld = new THREE.Vector3();
  private readonly targetWorld = new THREE.Vector3();
  private readonly assistPoint = new THREE.Vector3();
  private readonly missPoint = new THREE.Vector3();
  private readonly hits: THREE.Intersection[] = [];
  private readonly projVec = new THREE.Vector3();

  // 满级齐射可能全部落空，每条光束需要独立的终点。
  private readonly sideEnds = Array.from({
    length: spreadRings[spreadRings.length - 1].reduce((total, count) => total + count, 0),
  }, () => new THREE.Vector3());
  private readonly offsets = this.sideEnds.map(() => new THREE.Vector2());
  private readonly sideAim = new THREE.Vector2();
  private readonly pickupHits: THREE.Intersection[] = [];
  private powerBonus = 0;
  private readonly colliderMatrix = new THREE.Matrix4();
  private readonly colliderScale = new THREE.Vector3();

  /** 攻击加成前 100 点每点增粗 1%，之后减半，+300 时达到三倍。 */
  public get beamWidthScale() {
    const bonus = this.powerBonus;
    return 1 + Math.min(bonus, 100) / 100 + Math.min(200, Math.max(0, bonus - 100)) / 200;
  }
  private sideCount = 0;
  public burstActive = false;

  /** 两端界面和命中检测共用总发数，包含始终保留的中心主弹。 */
  public get pelletsPerShot() {
    return 1 + this.sideCount;
  }

  /** 两端直接展示已生效的固定加成。 */
  public get attackBonus() {
    return this.powerBonus;
  }

  /** 接收本局累计的攻击点数。 */
  public setPowerBonus(bonus: number) {
    this.powerBonus = bonus;
  }

  /** 只在升级或重开时计算各圈偏移，相邻圈错开半格。 */
  public setSpread(spread: number) {
    this.sideCount = 0;
    spreadRings[spread].forEach((count, ring) => {
      const radius = Math.tan(THREE.MathUtils.degToRad(4 * (ring + 1)));
      for (let i = 0; i < count; i++) {
        const angle = (i + (ring % 2) * 0.5) * Math.PI * 2 / count;
        this.offsets[this.sideCount++].set(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
    });
  }

  /** 扩容同时补满，取消最后一发触发的自动换弹。 */
  public expandMagazine(amount: number) {
    this.maxAmmo += amount;
    this.refillMagazine();
  }

  /** 补满当前弹匣，并取消最后一发可能触发的自动换弹。 */
  public refillMagazine() {
    this.ammo = this.maxAmmo;
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  constructor(camera: THREE.PerspectiveCamera, private readonly pickupTargets: THREE.Object3D[] = []) {
    this.camera = camera;
    this.weaponGroup = new THREE.Group();
    // Positioned at lower-right foreground of camera view
    this.weaponGroup.position.set(0.24, -0.27, -0.52);

    // Build procedural sleek neon jelly pulse emitter
    const bodyMat = this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      roughness: 0.22,
      metalness: 0.45,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x312e81,
      roughness: 0.28,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    this.energyRailMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.9,
      roughness: 0.15,
    });

    // Rounded capsule receiver chassis (friendlier neon toy-blaster silhouette)
    const chassis = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.26, 6, 12), bodyMat);
    chassis.rotation.x = Math.PI / 2;
    this.weaponGroup.add(chassis);

    // Top translucent glowing jelly core window
    const shroud = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.16, 4, 10), accentMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.048, -0.02);
    this.weaponGroup.add(shroud);

    // Left & right rounded neon plasma rails
    const railGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.31, 8);
    const leftRail = new THREE.Mesh(railGeo, this.energyRailMat);
    leftRail.rotation.x = Math.PI / 2;
    leftRail.position.set(-0.056, 0.01, -0.05);
    this.weaponGroup.add(leftRail);

    const rightRail = new THREE.Mesh(railGeo, this.energyRailMat);
    rightRail.rotation.x = Math.PI / 2;
    rightRail.position.set(0.056, 0.01, -0.05);
    this.weaponGroup.add(rightRail);

    // Glowing jelly barrel emitter ring
    const barrelRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.011, 10, 24),
      this.energyRailMat
    );
    barrelRing.position.set(0, 0.01, -0.22);
    this.weaponGroup.add(barrelRing);

    // Muzzle anchor
    this.muzzleAnchor = new THREE.Object3D();
    this.muzzleAnchor.position.set(0, 0.01, -0.25);
    this.weaponGroup.add(this.muzzleAnchor);

    // Muzzle flash glowing bubble star
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), flashMat);
    this.muzzleFlashMesh.position.set(0, 0.01, -0.26);
    this.weaponGroup.add(this.muzzleFlashMesh);

    this.camera.add(this.weaponGroup);
    this.updateLayout();
  }

  /** 视口比例变化时同步武器挂点，保证竖屏与横屏都能完整展示枪身。 */
  public updateLayout(): void {
    const aspect = this.camera.aspect;
    const fov = this.camera.fov;
    if (aspect === this.lastAspect && fov === this.lastFov) return;
    this.lastAspect = aspect;
    this.lastFov = fov;
    computeWeaponLayout(aspect, fov, this.layout);
    this.applyWeaponPose(0, 0, 0);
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
    if (enabled) this.refillMagazine();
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

  /** 开局装备脉冲步枪和已解锁涂装，局内强化独立计算。 */
  public reset(color: number): void {
    this.setPowerBonus(0);
    this.setSpread(0);
    this.burstActive = false;
    this.maxAmmo = MAGAZINE_SIZE;
    this.bodyMat.color.setHex(color);
    this.ammo = this.maxAmmo;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.triggerHeld = false;
    this.recoilOffset = 0;
    this.flashTimer = 0;
    this.applyWeaponPose(0, 0, 0);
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
    this.updateLayout();
    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, dt * 16));
    const swayX = Math.sin(this.idleTime * 1.8) * 0.005;
    const swayY = Math.cos(this.idleTime * 3.6) * 0.004;

    const reloadTilt = this.isReloading
      ? Math.sin(this.getReloadProgress() * Math.PI) * 0.45
      : 0;

    this.applyWeaponPose(swayX, swayY, reloadTilt);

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

    // 无限火力期间枪身显示橙色能量。
    if (this.burstActive) {
      this.energyRailMat.emissive.setHex(0xff8800);
      this.energyRailMat.emissiveIntensity = 2;
    } else if (this.isReloading) {
      this.energyRailMat.emissive.setHex(0xc084fc);
      this.energyRailMat.emissiveIntensity = 1.3 + Math.sin(this.idleTime * 16) * 0.7;
    } else if (this.ammo <= this.maxAmmo * 0.2) {
      this.energyRailMat.emissive.setHex(0xf472b6);
      this.energyRailMat.emissiveIntensity = 1.65;
    } else {
      this.energyRailMat.emissive.setHex(0x22d3ee);
      this.energyRailMat.emissiveIntensity = 1.9;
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

  /** 让枪管轴线投影穿过准星，视觉姿态不参与命中射线计算。 */
  private applyWeaponPose(swayX: number, swayY: number, reloadTilt: number): void {
    const { x, y, z, scale } = this.layout;
    const group = this.weaponGroup;
    const axisHeight = this.muzzleAnchor.position.y * scale;
    const axisX = x + swayX * scale;
    const axisY = y + swayY * scale + axisHeight;

    // 以相机前方 2.6 个单位为视觉汇聚点，保持右下角持枪透视，避免随目标距离跳动。
    const depth = 2.6 + z;
    const yaw = Math.atan2(axisX, depth);
    const pitch = Math.atan2(-axisY, Math.hypot(axisX, depth));
    group.rotation.set(pitch - reloadTilt * 0.8, yaw, reloadTilt * 0.35, 'YXZ');
    group.scale.setScalar(scale);

    // 枪管中心略高于模型原点。绕枪管中心摆动，并沿局部 Z 轴后坐，避免开火时枪口上挑。
    group.position.set(axisX, axisY - reloadTilt * 0.12 * scale, z);
    group.translateY(-axisHeight);
    group.translateZ(this.recoilOffset * scale);
  }

  /** 只在本次射线检测中扩展怪物碰撞球，随后恢复原尺寸供暴击判定使用。 */
  private intersectEnemies(targets: THREE.Mesh[]): void {
    const extra = BEAM_TIP_RADIUS * (this.beamWidthScale - 1);
    if (!extra) {
      this.raycaster.intersectObjects(targets, false, this.hits);
      return;
    }
    for (const target of targets) {
      const world = target.matrixWorld;
      this.colliderMatrix.copy(world);
      // 按世界半径增加相同的擦边宽度，避免大型怪物获得额外倍率。
      world.scale(this.colliderScale.setScalar(1 + extra / world.getMaxScaleOnAxis()));
      target.raycast(this.raycaster, this.hits);
      world.copy(this.colliderMatrix);
    }
    // 逐个检测后恢复从近到远的顺序，保证前排遮挡和穿透顺序不变。
    this.hits.sort((a, b) => a.distance - b.distance);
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
    this.intersectEnemies(targets);
  }

  /** 确认目标后再扣弹，自动瞄准落空时不产生后坐力或开火冷却。 */
  private executeShot(enemyManager: EnemyManager, mode: FireMode, levels: Levels): ShotOutcome | null {
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(CENTER_NDC, this.camera);
    const targets = enemyManager.getRaycastTargets();
    this.hits.length = 0;
    this.intersectEnemies(targets);
    // 道具光球绘制在最前层，准星直接命中时优先拾取，辅助瞄准不吸附道具。
    this.pickupHits.length = 0;
    // 仅中央射线检测在场光球，按交点距离只拾取最近的一个。
    if (this.pickupTargets.length) this.raycaster.intersectObjects(this.pickupTargets, false, this.pickupHits);
    const pickup = this.pickupHits[0];
    if (mode === 'auto' && !this.hits.length && !pickup) return null;
    const assisted = mode === 'assisted' && !this.hits.length;
    if (assisted) this.assistRay(targets);

    if (!this.infiniteAmmo) this.ammo--;
    this.fireCooldown = this.fireInterval / (1 + levels.haste * 0.25);
    this.recoilOffset = 0.065;
    this.flashTimer = 0.06;
    this.muzzleAnchor.getWorldPosition(this.muzzleWorld);

    const muzzlePos = this.muzzleWorld.clone();
    if (pickup) return { muzzlePos, impacts: [], pickup: pickup.object, missPoint: pickup.point };
    const impacts: Impact[] = [];
    const ray = this.raycaster.ray;
    const base = 24 * (1 + 0.3 * levels.power) + this.powerBonus;
    const struck = new Set<Enemy>();
    let firstHitPoint: THREE.Vector3 | null = null;

    // 只有首个直击目标可触发暴击；穿透开启时可继续命中后方目标。
    for (const hit of this.hits) {
      const enemy = enemyManager.getEnemyById(hit.object.userData.enemyId);
      if (!enemy || struck.has(enemy)) continue;
      const collider = hit.object.matrixWorld;
      const crit = !assisted && !struck.size &&
        ray.distanceToPoint(this.projVec.setFromMatrixPosition(collider)) < collider.getMaxScaleOnAxis() * 0.45;
      const multiplier = crit ? (enemy.weak ? 2.5 : 1.45) : 1;
      const damage = Math.round(base * multiplier + Math.random() * 4 - 2);
      impacts.push(this.hit(enemy, muzzlePos, hit.point, damage, crit, levels.frost > 0));
      if (!firstHitPoint) firstHitPoint = hit.point;
      struck.add(enemy);
      if (struck.size >= 1 + levels.pierce) break;
    }

    // 外围弹道独立结算半伤。主弹落空时仍保留侧弹命中。
    if (this.sideCount) {
      const missPoint = firstHitPoint ? undefined : ray.at(32, this.missPoint);
      const sideMisses: THREE.Vector3[] = [];
      // 每枪整体随机旋转一次，按当前视场和宽高比投影到准星周围。
      const rotation = Math.random() * Math.PI * 2;
      const scale = 1 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const cos = Math.cos(rotation) * scale;
      const sin = Math.sin(rotation) * scale;
      for (let i = 0; i < this.sideCount; i++) {
        const { x, y } = this.offsets[i];
        this.sideAim.set((x * cos - y * sin) / this.camera.aspect, x * sin + y * cos);
        this.raycaster.setFromCamera(this.sideAim, this.camera);
        this.hits.length = 0;
        this.intersectEnemies(targets);
        const hit = this.hits[0];
        const enemy = hit && enemyManager.getEnemyById(hit.object.userData.enemyId);
        // 同轮前一颗子弹可能已经击杀该目标。
        if (enemy?.targetable) {
          impacts.push(this.hit(enemy, muzzlePos, hit.point, Math.round(base / 2)));
        } else sideMisses.push(ray.at(32, this.sideEnds[sideMisses.length]));
      }
      return { muzzlePos, impacts, missPoint, sideMisses };
    }

    if (!firstHitPoint) return { muzzlePos, impacts, missPoint: ray.at(32, this.missPoint) };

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
        let from = firstHitPoint;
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

  /** 出生秒杀优先于精英减伤，盾灵破盾后承受原有的 80 点本体伤害。 */
  private pulseDamage(enemy: Enemy): number {
    if (enemy.state === 'spawning') return enemy.health;
    if (enemy.role === 'lord') return enemy.maxHealth * 0.3;
    if (enemy.role === 'elite') return enemy.maxHealth * 0.5;
    if (enemy.role === 'core' || enemy.shield > 0) return 80;
    return enemy.health;
  }

  /** 360° 脉冲命中所有可攻击目标，镜头视野只影响伤害数字的显示。 */
  public pulse(enemies: readonly Enemy[]): Impact[] {
    this.camera.updateMatrixWorld(true);
    const impacts: Impact[] = [];
    for (const enemy of enemies) {
      if (!enemy.pulseTargetable) continue;
      const point = enemy.root.position.clone();
      impacts.push(this.hit(enemy, this.camera.position, point, this.pulseDamage(enemy), false, false, true));
    }
    return impacts;
  }

  /** 仅普通武器伤害受护盾吸收上限限制，飘字使用击退前的世界坐标。 */
  private hit(
    enemy: Enemy, origin: THREE.Vector3, point: THREE.Vector3,
    amount: number, isCrit = false, frost = false, pulse = false
  ): Impact {
    const shield = enemy.shield;
    const damage = !pulse && shield > 0 ? Math.min(shield, amount) : amount;
    // 主弹和穿透沿实际射线击退，分裂弹及脉冲沿玩家到目标的方向推开。
    const direction = this.targetWorld.copy(point).normalize();
    const isKill = enemy.takeDamage(damage, direction, pulse);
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
