import { WARNING_DURATION } from './Waves';
import { bugArmor } from './BugArmor';
import * as THREE from 'three';
import type { EnemyBehaviorState, EnemyType } from '../types/game';

export interface EnemyConfig {
  type: EnemyType;
  name: string;
  maxHealth: number;
  speed: number;
  attackDamage: number;
  attackRange: number;
  attackCooldown: number;
  scoreValue: number;
  hitRadius: number;
}

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
  eye: {
    type: 'eye',
    name: '浮游魔眼',
    maxHealth: 65,
    speed: 1.55,
    attackDamage: 12,
    attackRange: 2.8,
    attackCooldown: 1.9,
    scoreValue: 120,
    hitRadius: 0.95,
  },
  bug: {
    type: 'bug',
    name: '虚空异虫',
    maxHealth: 40,
    speed: 2.75,
    attackDamage: 9,
    attackRange: 2.4,
    attackCooldown: 1.35,
    scoreValue: 150,
    hitRadius: 0.9,
  },
  crystal: {
    type: 'crystal',
    name: '能量聚合体',
    maxHealth: 135,
    speed: 1.15,
    attackDamage: 18,
    attackRange: 3.3,
    attackCooldown: 2.4,
    scoreValue: 260,
    hitRadius: 1.3,
  },
};

/**
 * Shared procedural geometries so we avoid recreating BufferGeometries for every enemy.
 */
class SharedEnemyGeometries {
  public readonly eyeShell = new THREE.IcosahedronGeometry(0.66, 1);
  public readonly eyeBody = new THREE.SphereGeometry(0.46, 18, 16);
  public readonly eyeIris = new THREE.TorusGeometry(0.22, 0.06, 10, 24);
  public readonly eyePupil = new THREE.SphereGeometry(0.14, 12, 12);
  public readonly eyeHalo = new THREE.TorusGeometry(0.82, 0.025, 8, 32);

  public readonly bugTorso = new THREE.OctahedronGeometry(0.44, 0);
  public readonly bugHead = new THREE.ConeGeometry(0.28, 0.56, 6);
  public readonly bugWing = new THREE.ConeGeometry(0.18, 0.85, 4);
  public readonly bugCore = new THREE.SphereGeometry(0.18, 10, 10);

  public readonly crystalCore = new THREE.OctahedronGeometry(0.56, 0);
  public readonly crystalInner = new THREE.IcosahedronGeometry(0.32, 0);
  public readonly crystalShard = new THREE.OctahedronGeometry(0.22, 0);
  public readonly crystalRing = new THREE.TorusGeometry(1.08, 0.03, 8, 36);

  public readonly hitSphere = new THREE.SphereGeometry(1, 10, 10);

  public dispose(): void {
    this.eyeShell.dispose();
    this.eyeBody.dispose();
    this.eyeIris.dispose();
    this.eyePupil.dispose();
    this.eyeHalo.dispose();
    this.bugTorso.dispose();
    this.bugHead.dispose();
    this.bugWing.dispose();
    this.bugCore.dispose();
    this.crystalCore.dispose();
    this.crystalInner.dispose();
    this.crystalShard.dispose();
    this.crystalRing.dispose();
    this.hitSphere.dispose();
  }
}

let sharedGeos: SharedEnemyGeometries | null = null;
function getSharedGeos(): SharedEnemyGeometries {
  if (!sharedGeos) {
    sharedGeos = new SharedEnemyGeometries();
  }
  return sharedGeos;
}

export function disposeSharedEnemyGeometries(): void {
  if (sharedGeos) {
    sharedGeos.dispose();
    sharedGeos = null;
  }
}

let enemySeq = 1;

/**
 * Procedural 3D Enemy with independent world coordinates, behavior state machine,
 * hit flash feedback, and dissolve death animation.
 */
export class Enemy {
  public readonly id: string;
  public readonly type: EnemyType;
  public readonly config: EnemyConfig;
  public readonly root: THREE.Group;
  public readonly hitCollider: THREE.Mesh;

  public state: EnemyBehaviorState = 'spawning';
  public health: number;
  public readonly maxHealth: number;
  public readonly speed: number;
  public readonly isStaticTarget: boolean;

  private readonly visualGroup: THREE.Group;
  private readonly flashMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly originalEmissives: THREE.Color[] = [];
  private readonly originalIntensities: number[] = [];
  private readonly animatedParts: THREE.Object3D[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private age = 0;
  private spawnDuration = 1.15;
  private attackTimer = 1.2;
  public frozenFor = 0;
  public shield = 0;
  private followUp = false;
  private readonly modelScale: number;
  private readonly signal: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  public lordAttackIn = Infinity;
  public locked = false;
  public exposed = false;
  private deathTimer = 0;
  private deathDuration = 0.42;
  private hitFlashTimer = 0;

  private strafePhase: number;
  private bobPhase: number;

  // Reusable math vectors
  private readonly toOrigin = new THREE.Vector3();
  private readonly strafeDir = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    type: EnemyType,
    spawnPosition: THREE.Vector3,
    speedMultiplier = 1,
    isStaticTarget = false,
    public readonly role: 'normal' | 'elite' | 'core' | 'lord' = 'normal'
  ) {
    this.id = `enemy-${enemySeq++}`;
    this.type = type;
    const base = ENEMY_CONFIGS[type];
    this.config = base;
    this.modelScale = role === 'lord' ? 2.25 : 1;
    // 巨型裂隙与两侧核心共享同一段预警时间。
    if (role === 'lord' || role === 'core') this.spawnDuration = WARNING_DURATION;
    else if (isStaticTarget) this.spawnDuration = 0.55;

    if (role === 'elite') {
      this.config = { ...base, maxHealth: base.maxHealth * 2, scoreValue: base.scoreValue * 2 };
    } else if (role === 'lord') {
      this.config = { ...base, name: '裂隙领主', maxHealth: 850 };
    } else if (role === 'core') {
      this.config = { ...base, name: '领主核心', maxHealth: 120 };
    }
    this.maxHealth = this.config.maxHealth;
    this.health = this.maxHealth;
    this.speed = this.config.speed * speedMultiplier;
    this.isStaticTarget = isStaticTarget;
    this.strafePhase = Math.random() * Math.PI * 2;
    this.bobPhase = Math.random() * Math.PI * 2;

    this.root = new THREE.Group();
    this.root.position.copy(spawnPosition);
    this.root.userData.enemyId = this.id;

    this.visualGroup = new THREE.Group();
    this.root.add(this.visualGroup);

    this.buildProceduralModel();

    // Generous invisible hit collider for crisp mobile raycasting
    const hitMat = new THREE.MeshBasicMaterial({
      visible: false,
    });
    this.ownedMaterials.push(hitMat);
    this.hitCollider = new THREE.Mesh(getSharedGeos().hitSphere, hitMat);
    this.hitCollider.scale.setScalar(this.config.hitRadius);
    this.hitCollider.userData.enemyId = this.id;
    this.root.add(this.hitCollider);

    // 蓝色球壳独立吸收伤害，破盾一击不会穿透至核心。
    if (type === 'crystal' && !isStaticTarget) {
      this.shield = 55;
      const armor = new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: .46, wireframe: true });
      this.ownedMaterials.push(armor);
      const shell = new THREE.Mesh(getSharedGeos().hitSphere, armor);
      shell.scale.setScalar(this.config.hitRadius);
      shell.name = 'shield';
      this.visualGroup.add(shell);
    }
    const marker = new THREE.MeshBasicMaterial({color: 0xff5030});
    this.ownedMaterials.push(marker);
    this.signal = new THREE.Mesh(getSharedGeos().eyeHalo, marker);
    this.signal.visible = false;
    this.root.add(this.signal);
    if (role === 'elite') {
      const gold = new THREE.MeshBasicMaterial({color: 0xffcb42});
      this.ownedMaterials.push(gold);
      const badge = new THREE.Mesh(getSharedGeos().crystalRing, gold);
      badge.scale.setScalar(1.3);
      this.root.add(badge);
    }
    // 子模型沿用同一个怪物编号，射线只检测专用碰撞体。
    this.root.traverse((child) => {
      child.userData.enemyId = this.id;
    });

    this.root.scale.setScalar(0.01);
  }

  public isAlive(): boolean {
    return this.state === 'spawning' || this.state === 'approaching' || this.state === 'attacking';
  }

  /** 蓄力魔眼与末阶段领主中心弱点承受额外伤害。 */
  get weak(): boolean {
    return this.exposed || (this.type === 'eye' && this.state === 'attacking' && this.attackTimer <= 1);
  }

  /** 出场中的目标仅参与雷达提示。 */
  get targetable(): boolean {
    return this.isAlive() && this.state !== 'spawning' && !this.locked;
  }

  /** 估算接近和攻击冷却的剩余时间，供屏外预警排序。固定靶不会攻击。 */
  public secondsToAttack(distance: number): number {
    if (this.role === 'lord') return this.frozenFor + this.lordAttackIn;
    if (this.isStaticTarget) return Infinity;
    const approach = this.state === 'attacking' && this.type === 'bug'
      ? 0 : Math.max(0, distance - this.attackDistance) / this.speed;
    return this.frozenFor + Math.max(0, this.spawnDuration - this.age) + approach + this.attackTimer;
  }

  /** 异虫在较远处停顿蓄势，最后四分之一秒突进。 */
  private get attackDistance() {
    return this.type === 'bug' ? 6 : this.config.attackRange;
  }

  /** 分别结算护盾和本体伤害。 */
  public takeDamage(amount: number, hitDirection: THREE.Vector3): boolean {
    if (!this.targetable) return false;
    // 护盾和本体共用短促闪白，护盾承伤时不击退怪物。
    this.hitFlashTimer = 0.085;
    this.setHitFlash(true);
    if (this.shield > 0) {
      this.shield = Math.max(0, this.shield - amount);
      this.visualGroup.getObjectByName('shield')!.visible = this.shield > 0;
      return false;
    }

    this.health = Math.max(0, this.health - amount);
    // 额外的后仰只作用在可见模型，不旋转碰撞体或改变原本的击退距离。
    this.visualGroup.rotation.x = -0.22;

    // Slight knockback impulse away from shot
    if (!this.isStaticTarget) {
      this.root.position.addScaledVector(hitDirection, 0.25);
    }

    if (this.health <= 0) {
      this.state = 'dying';
      this.deathTimer = 0;
      return true;
    }
    return false;
  }

  /**
   * Updates enemy behavior & procedural animation.
   * Returns damage dealt to player this frame (0 if no attack occurred).
   */
  public update(dt: number): number {
    this.age += dt;
    let damageDealt = 0;
    this.visualGroup.rotation.x *= Math.exp(-18 * dt);

    // Hit flash recovery
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.setHitFlash(false);
      }
    }

    if (this.state === 'spawning') {
      const p = Math.min(1, this.age / this.spawnDuration);
      // 巨型裂隙先预警，再用最后一秒显现模型。普通怪等裂纹展开再出门。
      const emergeAt = this.role === 'lord' || this.role === 'core'
        ? 1 - 1 / WARNING_DURATION : this.isStaticTarget ? 0 : 0.35;
      const eased = THREE.MathUtils.smoothstep(p, emergeAt, 1);
      this.visualGroup.position.z = (eased - 1) * .8;
      this.root.visible = eased > 0;
      this.root.scale.setScalar(eased * this.modelScale);
      this.root.lookAt(0, 0, 0);
      if (p >= 1) {
        this.state = 'approaching';
      }
      this.animateModel(dt);
      return 0;
    }

    if (this.state === 'dying') {
      this.deathTimer += dt;
      const p = Math.min(1, this.deathTimer / this.deathDuration);
      const scale = Math.max(0.001, 1 - p);
      this.root.scale.set(scale * (1 + p * 0.4), scale, scale * (1 + p * 0.4));
      this.visualGroup.rotation.y += dt * 14;
      this.visualGroup.rotation.z += dt * 9;
      if (p >= 1) {
        this.state = 'dead';
      }
      return 0;
    }

    if (this.state === 'dead') return 0;

    // 冰冻暂停移动和攻击，仍可受击、破盾和死亡。冰蓝色圆环标记冻结状态。
    if (this.frozenFor > 0) {
      this.frozenFor = Math.max(0, this.frozenFor - dt);
      this.signal.visible = true;
      this.signal.material.color.setHex(0x9ceaff);
      this.signal.position.z = this.config.hitRadius * 0.85;
      this.signal.scale.setScalar(1.1);
      return 0;
    }

    // Face player at world origin (0, 0, 0)
    this.root.lookAt(0, 0, 0);

    if (!this.isStaticTarget) {
      const dist = this.root.position.length();

      if (dist > this.attackDistance && !(this.type === 'bug' && this.state === 'attacking')) {
        this.state = 'approaching';
        this.toOrigin.copy(this.root.position).multiplyScalar(-1 / Math.max(dist, 0.001));
        this.root.position.addScaledVector(this.toOrigin, this.speed * dt);

        // Void Bug weaves side-to-side aggressively
        if (this.type === 'bug') {
          this.strafeDir.crossVectors(this.toOrigin, this.upAxis).normalize();
          const weave = Math.sin(this.age * 4.6 + this.strafePhase) * 2.1;
          this.root.position.addScaledVector(this.strafeDir, weave * dt);
        }

        // Gentle vertical hover
        const bobAmp = this.type === 'crystal' ? 0.25 : 0.45;
        this.root.position.y += Math.sin(this.age * 2.4 + this.bobPhase) * bobAmp * dt;
      } else {
        this.state = 'attacking';
        this.attackTimer -= dt;
        if (this.type === 'bug' && this.attackTimer < .25) {
          this.root.position.setLength(Math.max(this.config.attackRange, dist - dt * 16));
        }
        if (this.attackTimer <= 0) {
          // 金环精英分两次攻击，第二次前保留 0.9 秒反击窗口。
          this.followUp = this.role === 'elite' && !this.followUp;
          this.attackTimer = this.followUp ? 0.9 : this.config.attackCooldown;
          damageDealt = this.config.attackDamage;
          // Lunge slightly on attack
          this.visualGroup.position.z = 0.45;
        }
      }
    }

    // 收紧的红环预告攻击，黄色内圈标明可暴击的蓄力弱点。
    this.signal.visible = this.locked || this.weak || (this.state === 'attacking' && this.attackTimer <= 1);
    this.signal.material.color.setHex(this.locked ? 0x38e8ff : this.weak ? 0xffcf43 : 0xff3820);
    this.signal.position.z = this.config.hitRadius * .85;
    const radius = this.weak ? 0.5 : this.locked ? 1.15 : 0.75 + this.attackTimer;
    this.signal.scale.setScalar(this.followUp ? radius * (1 + 0.12 * Math.sin(this.age * 32)) : radius);

    // Recover attack lunge
    this.visualGroup.position.z = THREE.MathUtils.lerp(this.visualGroup.position.z, 0, dt * 8);

    this.animateModel(dt);
    return damageDealt;
  }

  public dispose(): void {
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
    this.flashMaterials.length = 0;
    this.originalEmissives.length = 0;
    this.originalIntensities.length = 0;
  }

  private setHitFlash(active: boolean): void {
    for (let i = 0; i < this.flashMaterials.length; i++) {
      const mat = this.flashMaterials[i];
      if (active) {
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 2.4;
      } else {
        mat.emissive.copy(this.originalEmissives[i]);
        mat.emissiveIntensity = this.originalIntensities[i];
      }
    }
  }

  private registerStandardMat(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    this.ownedMaterials.push(mat);
    this.flashMaterials.push(mat);
    this.originalEmissives.push(mat.emissive.clone());
    this.originalIntensities.push(mat.emissiveIntensity);
    return mat;
  }

  private buildProceduralModel(): void {
    const geos = getSharedGeos();

    if (this.type === 'eye') {
      // 浮游魔眼: glowing shell + eyeball + iris + crimson pupil + rotating halo
      const bodyMat = this.registerStandardMat(
        new THREE.MeshStandardMaterial({
          color: 0x261242,
          emissive: 0x581c87,
          emissiveIntensity: 0.9,
          roughness: 0.25,
          metalness: 0.5,
        })
      );
      const body = new THREE.Mesh(geos.eyeBody, bodyMat);
      this.visualGroup.add(body);

      const irisMat = this.registerStandardMat(
        new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          emissive: 0xe11d48,
          emissiveIntensity: 1.5,
          roughness: 0.2,
          metalness: 0.3,
        })
      );
      const iris = new THREE.Mesh(geos.eyeIris, irisMat);
      iris.position.z = 0.38;
      this.visualGroup.add(iris);

      const pupilMat = this.registerStandardMat(
        new THREE.MeshStandardMaterial({
          color: 0xffedd5,
          emissive: 0xff4d6d,
          emissiveIntensity: 2.0,
          roughness: 0.1,
        })
      );
      const pupil = new THREE.Mesh(geos.eyePupil, pupilMat);
      pupil.position.z = 0.42;
      this.visualGroup.add(pupil);

      const shellMat = new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      });
      this.ownedMaterials.push(shellMat);
      const shell = new THREE.Mesh(geos.eyeShell, shellMat);
      this.visualGroup.add(shell);
      this.animatedParts.push(shell);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.65,
      });
      this.ownedMaterials.push(haloMat);
      const halo = new THREE.Mesh(geos.eyeHalo, haloMat);
      halo.rotation.x = Math.PI * 0.35;
      this.visualGroup.add(halo);
      this.animatedParts.push(halo);
      return;
    }

    if (this.type === 'bug') {
      // 虚空异虫: sharp segmented carapace + glowing core + flapping energy wings
      const torsoMat = this.registerStandardMat(
        new THREE.MeshStandardMaterial({
          color: 0x1e1038,
          emissive: 0x7e22ce,
          emissiveIntensity: 1.0,
          roughness: 0.3,
          metalness: 0.65,
          flatShading: true,
        })
      );
      const torso = new THREE.Mesh(bugArmor ?? geos.bugTorso, torsoMat);
      if (!bugArmor) torso.scale.set(0.85, 0.65, 1.55);
      this.visualGroup.add(torso);

      const head = new THREE.Mesh(geos.bugHead, torsoMat);
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.72;
      this.visualGroup.add(head);

      const coreMat = this.registerStandardMat(
        new THREE.MeshStandardMaterial({
          color: 0xff3b5c,
          emissive: 0xff1e42,
          emissiveIntensity: 1.9,
          roughness: 0.15,
        })
      );
      const core = new THREE.Mesh(geos.bugCore, coreMat);
      core.position.set(0, 0.16, 0.1);
      this.visualGroup.add(core);

      const wingMat = new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      });
      this.ownedMaterials.push(wingMat);

      const wingConfigs = [
        { x: 0.42, z: 0.15, rz: -1.1 },
        { x: -0.42, z: 0.15, rz: 1.1 },
        { x: 0.36, z: -0.25, rz: -1.35 },
        { x: -0.36, z: -0.25, rz: 1.35 },
      ];
      for (const wc of wingConfigs) {
        const wing = new THREE.Mesh(geos.bugWing, wingMat);
        wing.position.set(wc.x, 0.1, wc.z);
        wing.rotation.z = wc.rz;
        wing.rotation.x = 0.25;
        this.visualGroup.add(wing);
        this.animatedParts.push(wing);
      }
      return;
    }

    // 能量聚合体 (crystal): large glowing core + 6 orbiting crystal shards + rotating energy ring
    const coreMat = this.registerStandardMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b0764,
        emissive: 0x9333ea,
        emissiveIntensity: 1.35,
        roughness: 0.15,
        metalness: 0.75,
        flatShading: true,
      })
    );
    const core = new THREE.Mesh(geos.crystalCore, coreMat);
    this.visualGroup.add(core);
    this.animatedParts.push(core);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      wireframe: true,
      transparent: true,
      opacity: 0.75,
    });
    this.ownedMaterials.push(innerMat);
    const inner = new THREE.Mesh(geos.crystalInner, innerMat);
    inner.scale.setScalar(2.2);
    this.visualGroup.add(inner);
    this.animatedParts.push(inner);

    const shardOrbit = new THREE.Group();
    const shardMat = this.registerStandardMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.1,
        roughness: 0.2,
        metalness: 0.8,
        flatShading: true,
      })
    );
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const shard = new THREE.Mesh(geos.crystalShard, shardMat);
      shard.position.set(
        Math.cos(angle) * 0.98,
        Math.sin(angle * 2) * 0.35,
        Math.sin(angle) * 0.98
      );
      shard.scale.set(0.65, 1.5, 0.65);
      shard.rotation.set(angle, angle * 0.5, 0.4);
      shardOrbit.add(shard);
    }
    this.visualGroup.add(shardOrbit);
    this.animatedParts.push(shardOrbit);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.6,
    });
    this.ownedMaterials.push(ringMat);
    const ring = new THREE.Mesh(geos.crystalRing, ringMat);
    ring.rotation.x = Math.PI * 0.42;
    this.visualGroup.add(ring);
    this.animatedParts.push(ring);
  }

  private animateModel(dt: number): void {
    if (this.type === 'eye') {
      const shell = this.animatedParts[0];
      const halo = this.animatedParts[1];
      if (shell) {
        shell.rotation.y += dt * 0.9;
        shell.rotation.x += dt * 0.5;
        const pulse = 1 + Math.sin(this.age * 3.8 + this.bobPhase) * 0.09;
        shell.scale.setScalar(pulse);
      }
      if (halo) {
        halo.rotation.z += dt * 1.8;
        halo.rotation.y += dt * 0.6;
      }
      return;
    }

    if (this.type === 'bug') {
      const flap = Math.sin(this.age * 24 + this.strafePhase) * 0.35;
      for (let i = 0; i < this.animatedParts.length; i++) {
        const wing = this.animatedParts[i];
        const side = i % 2 === 0 ? -1 : 1;
        wing.rotation.z = side * (1.15 + flap);
      }
      this.visualGroup.rotation.z = Math.cos(this.age * 4.6 + this.strafePhase) * 0.22;
      return;
    }

    // crystal
    const [core, inner, shardOrbit, ring] = this.animatedParts;
    const speedBoost = this.health < this.maxHealth * 0.5 ? 1.8 : 1;
    if (core) {
      core.rotation.y += dt * 1.1 * speedBoost;
      core.rotation.x += dt * 0.6 * speedBoost;
    }
    if (inner) {
      inner.rotation.y -= dt * 1.6 * speedBoost;
    }
    if (shardOrbit) {
      shardOrbit.rotation.y += dt * 1.45 * speedBoost;
      shardOrbit.rotation.z = Math.sin(this.age * 1.5) * 0.25;
    }
    if (ring) {
      ring.rotation.z -= dt * 2.1 * speedBoost;
    }
  }
}
