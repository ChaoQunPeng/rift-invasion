import { WARNING_DURATION } from './Waves';
import { getShieldPlateGeometry } from './BugArmor';
import {
  buildJellyEye,
  disposeSharedJellyAssets,
  getSharedJellyAssets,
  JELLY_PALETTE,
  jellyPopScale,
} from './JellyVisuals';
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
    name: '果冻小幽灵',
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
    name: '独眼电球',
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
    name: '棱镜盾灵',
    maxHealth: 135,
    speed: 1.15,
    attackDamage: 18,
    attackRange: 3.3,
    attackCooldown: 2.4,
    scoreValue: 260,
    hitRadius: 1.3,
  },
};

export function disposeSharedEnemyGeometries(): void {
  disposeSharedJellyAssets();
}

let enemySeq = 1;

interface ShieldPlateState {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  angleOffset: number;
  // 0 = 环绕护盾, 1 = 碎裂弹飞中, 2 = 已消失
  phase: 0 | 1 | 2;
  timer: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
}

/**
 * 程序化霓虹果冻灵体（Neon Jelly Spirit）：
 * - 共享基础几何体与 Fresnel 果冻着色器，所有呼吸/裙摆/发光动画均在 GPU 着色器中完成。
 * - 内置盯人眨眼大眼睛、受击 Q 弹弹簧挤压与 ~85ms 瞬时闪白。
 * - 棱镜盾灵支持 4 块圆角六边形护盾板逐块碎裂弹飞。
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
  private readonly eyeRig: THREE.Group;
  private readonly eyes: THREE.Group[] = [];
  private readonly jellyMaterials: THREE.ShaderMaterial[] = [];
  private readonly flashBasicMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly originalBasicColors: THREE.Color[] = [];
  private readonly animatedParts: THREE.Object3D[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  // 棱镜盾灵：4 块环绕公转的半透明六边形护盾板状态（零每帧分配）
  private readonly maxShield: number;
  private readonly shieldOrbitGroup = new THREE.Group();
  private readonly shieldPlates: ShieldPlateState[] = [];
  private shieldOrbitAngle = 0;

  // 独眼电球：跳动折线电弧
  private readonly sparkArcs: THREE.Mesh[] = [];
  private sparkJitterTimer = 0;
  private sparkSeed = 1;

  // 内部发光核心
  private coreMesh: THREE.Mesh | null = null;
  private baseCoreScale = 1;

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

  // 果冻 Q 弹弹簧挤压状态（仅作用于 visualGroup，不改变 hitCollider 判定半径）
  private squashPos = 0;
  private squashVel = 0;
  private wobbleExcite = 0;

  // 眨眼计时
  private blinkWait = 1.8 + Math.random() * 2.6;
  private blinkElapsed = -1;
  private readonly blinkDuration = 0.16;

  private strafePhase: number;
  private bobPhase: number;

  // 复用临时数学向量，杜绝 update 主循环中的对象分配
  private readonly toOrigin = new THREE.Vector3();
  private readonly strafeDir = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    type: EnemyType,
    spawnPosition: THREE.Vector3,
    speedMultiplier = 1,
    isStaticTarget = false,
    public readonly role: 'normal' | 'elite' | 'core' | 'lord' = 'normal',
    private readonly openingHold = 0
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
      this.config = { ...base, name: '次元大眼领主', maxHealth: 850 };
    } else if (role === 'core') {
      this.config = { ...base, name: '领主核心', maxHealth: 120 };
    }
    this.maxHealth = this.config.maxHealth;
    this.health = this.maxHealth;
    this.speed = this.config.speed * speedMultiplier;
    this.isStaticTarget = isStaticTarget;
    this.strafePhase = Math.random() * Math.PI * 2;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.sparkSeed = Math.floor(Math.random() * 997) + 1;

    this.root = new THREE.Group();
    this.root.position.copy(spawnPosition);
    this.root.userData.enemyId = this.id;

    this.visualGroup = new THREE.Group();
    this.root.add(this.visualGroup);

    this.eyeRig = new THREE.Group();
    this.visualGroup.add(this.eyeRig);

    const assets = getSharedJellyAssets();

    this.buildProceduralModel();

    // 保留宽松且不可见的球形碰撞体，保证手机端射线瞄准手感
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.ownedMaterials.push(hitMat);
    this.hitCollider = new THREE.Mesh(assets.hitSphere, hitMat);
    this.hitCollider.scale.setScalar(this.config.hitRadius);
    this.hitCollider.userData.enemyId = this.id;
    this.root.add(this.hitCollider);

    // 棱镜盾灵：4 块环绕公转的半透明六边形护盾板（对应 55 护盾值，独立吸收伤害）
    if (type === 'crystal' && !isStaticTarget) {
      this.maxShield = 55;
      this.shield = this.maxShield;
      this.buildShieldPlates();
    } else {
      this.maxShield = 0;
    }

    const marker = new THREE.MeshBasicMaterial({
      color: 0xff5030,
      transparent: true,
      opacity: 0.88,
    });
    this.ownedMaterials.push(marker);
    this.signal = new THREE.Mesh(assets.haloRing, marker);
    this.signal.visible = false;
    this.root.add(this.signal);

    if (role === 'elite') {
      const gold = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.9,
      });
      this.ownedMaterials.push(gold);
      const badge = new THREE.Mesh(assets.eliteRing, gold);
      badge.scale.setScalar(1.08);
      this.root.add(badge);
    }

    // 子模型沿用同一个怪物编号，射线只检测专用碰撞体。
    this.root.traverse((child) => {
      child.userData.enemyId = this.id;
    });

    this.root.scale.setScalar(0.01);
    // 引导怪直接以可命中的正常尺寸登场，普通怪仍从裂隙弹出。
    if (openingHold > 0) {
      this.state = 'approaching';
      this.root.scale.setScalar(this.modelScale);
      this.root.lookAt(0, 0, 0);
    }
  }

  public isAlive(): boolean {
    return this.state === 'spawning' || this.state === 'approaching' || this.state === 'attacking';
  }

  /** 蓄力果冻小幽灵与末阶段领主中心弱点承受额外伤害。 */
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

  /** 独眼电球在较远处停顿蓄势，最后四分之一秒突进。 */
  private get attackDistance() {
    return this.type === 'bug' ? 6 : this.config.attackRange;
  }

  /** 脉冲可提前消灭出生中的小怪，领主与核心仍遵守阶段保护。 */
  get pulseTargetable(): boolean {
    return this.targetable || (this.state === 'spawning' && (this.role === 'normal' || this.role === 'elite'));
  }

  /** 分别结算护盾和本体伤害，并触发 Q 弹弹簧挤压与 ~85ms 瞬时闪白。 */
  public takeDamage(amount: number, hitDirection: THREE.Vector3, pulse = false): boolean {
    if (!(pulse ? this.pulseTargetable : this.targetable)) return false;
    // 脉冲一次命中同时击碎护盾并伤害本体，普通子弹仍由护盾独立吸收。
    if (pulse && this.shield > 0) {
      this.shield = 0;
      this.syncShieldPlates();
    }
    // 护盾和本体共用短促闪白与 Q 弹反馈，护盾承伤时不击退怪物。
    this.hitFlashTimer = 0.085;
    this.setHitFlash(true);
    this.wobbleExcite = 1.0;

    if (this.shield > 0) {
      this.shield = Math.max(0, this.shield - amount);
      this.squashVel += this.role === 'lord' ? 3.5 : 5.2;
      this.syncShieldPlates();
      return false;
    }

    this.health = Math.max(0, this.health - amount);
    // 额外的后仰只作用在可见模型，不旋转碰撞体或改变原本的击退距离。
    this.visualGroup.rotation.x = -0.22;
    // 触发横向拉宽、纵向压扁的果冻 Q 弹弹簧速度冲量
    this.squashVel += this.role === 'lord' ? 4.2 : 8.4;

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
   * 更新怪物行为状态机与果冻程序化动画。
   * 返回本帧对玩家造成的伤害（无攻击时为 0）。
   */
  public update(dt: number): number {
    this.age += dt;
    let damageDealt = 0;
    this.visualGroup.rotation.x *= Math.exp(-16 * dt);

    // 弹簧 Q 弹回弹（阻尼谐振子，零分配）
    const stiffness = this.role === 'lord' ? 140 : 195;
    const damping = this.role === 'lord' ? 12 : 13.5;
    this.squashVel += (-stiffness * this.squashPos - damping * this.squashVel) * dt;
    this.squashPos += this.squashVel * dt;
    const squash = THREE.MathUtils.clamp(this.squashPos, -0.26, 0.34);
    const sx = 1 + squash;
    const sy = Math.max(0.66, 1 - squash * 0.85);
    this.visualGroup.scale.set(sx, sy, sx);

    this.wobbleExcite = Math.max(0, this.wobbleExcite - dt * 2.8);

    // 受击闪白恢复
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.setHitFlash(false);
      }
    }

    // 同步着色器时间、果冻抖动与状态 tint
    const frozenAmt = this.frozenFor > 0 ? 1 : 0;
    const weakAmt = this.weak ? 1 : 0;
    for (let i = 0; i < this.jellyMaterials.length; i++) {
      const u = this.jellyMaterials[i].uniforms;
      if (frozenAmt === 0) u.uTime.value = this.age;
      u.uWobbleAmp.value = 1 + this.wobbleExcite * 2.2 + (this.type === 'bug' ? 0.55 : 0);
      u.uWobbleFreq.value = 6.5 + this.wobbleExcite * 14 + (this.type === 'bug' ? 4 : 0);
      u.uFrozen.value = frozenAmt;
      u.uWeak.value = weakAmt;
    }

    // 碎裂弹飞的护盾板在怪物存活期间继续物理飞行消散
    if (this.shieldPlates.length > 0) {
      this.updateShieldPlates(dt);
    }

    if (this.state === 'spawning') {
      const p = Math.min(1, this.age / this.spawnDuration);
      // 巨型裂隙先预警，再用最后一秒显现模型；普通怪等裂纹展开再果冻弹出。
      const emergeAt = this.role === 'lord' || this.role === 'core'
        ? 1 - 1 / WARNING_DURATION : this.isStaticTarget ? 0 : 0.35;
      const localT = THREE.MathUtils.clamp((p - emergeAt) / Math.max(0.001, 1 - emergeAt), 0, 1);
      // scale: 0 → ~1.15 → 1.0 果冻弹出演出
      const pop = jellyPopScale(localT);
      const emergeZ = THREE.MathUtils.smoothstep(p, emergeAt, 1);
      this.visualGroup.position.z = (emergeZ - 1) * 0.85;
      this.root.visible = localT > 0;
      const stretch = 1 + Math.sin(localT * Math.PI) * 0.14;
      this.root.scale.set(
        pop * this.modelScale * (2 - stretch),
        pop * this.modelScale * stretch,
        pop * this.modelScale * (2 - stretch)
      );
      this.root.lookAt(0, 0, 0);
      if (localT > 0.001) {
        this.eyeRig.lookAt(0, 0, 0);
      }
      if (p >= 1) {
        this.root.scale.setScalar(this.modelScale);
        this.state = 'approaching';
      }
      this.animateModel(dt);
      return 0;
    }

    if (this.state === 'dying') {
      this.deathTimer += dt;
      const p = Math.min(1, this.deathTimer / this.deathDuration);
      // 果冻泡泡爆裂前先短促鼓起至 1.28 倍，再迅速收缩消失
      const puff = p < 0.28
        ? THREE.MathUtils.lerp(1, 1.28, p / 0.28)
        : Math.max(0.001, THREE.MathUtils.lerp(1.28, 0.001, (p - 0.28) / 0.72));
      this.root.scale.set(
        puff * this.modelScale * (1 + p * 0.25),
        puff * this.modelScale * (1 - p * 0.12),
        puff * this.modelScale * (1 + p * 0.25)
      );
      this.visualGroup.rotation.y += dt * 10;
      this.visualGroup.rotation.z += dt * 6;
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
      this.signal.material.color.setHex(JELLY_PALETTE.frozenRim);
      this.signal.position.z = this.config.hitRadius * 0.85;
      this.signal.scale.setScalar(1.08);
      return 0;
    }

    // 面向世界原点处的玩家摄像头
    this.root.lookAt(0, 0, 0);

    // 停留只限制主动移动和攻击，保留眨眼、受击和击杀反馈。
    if (!this.isStaticTarget && this.age >= this.openingHold) {
      const dist = this.root.position.length();

      if (dist > this.attackDistance && !(this.type === 'bug' && this.state === 'attacking')) {
        this.state = 'approaching';
        this.toOrigin.copy(this.root.position).multiplyScalar(-1 / Math.max(dist, 0.001));
        this.root.position.addScaledVector(this.toOrigin, this.speed * dt);

        // 独眼电球高速左右穿插突袭
        if (this.type === 'bug') {
          this.strafeDir.crossVectors(this.toOrigin, this.upAxis).normalize();
          const weave = Math.sin(this.age * 4.6 + this.strafePhase) * 2.1;
          this.root.position.addScaledVector(this.strafeDir, weave * dt);
        }

        // 轻柔悬浮上下起伏
        const bobAmp = this.type === 'crystal' ? 0.26 : 0.46;
        this.root.position.y += Math.sin(this.age * 2.4 + this.bobPhase) * bobAmp * dt;
      } else {
        this.state = 'attacking';
        this.attackTimer -= dt;
        if (this.type === 'bug' && this.attackTimer < 0.25) {
          this.root.position.setLength(Math.max(this.config.attackRange, dist - dt * 16));
        }
        if (this.attackTimer <= 0) {
          // 金环精英分两次攻击，第二次前保留 0.9 秒反击窗口。
          this.followUp = this.role === 'elite' && !this.followUp;
          this.attackTimer = this.followUp ? 0.9 : this.config.attackCooldown;
          damageDealt = this.config.attackDamage;
          // 攻击前扑回弹 + Q 弹挤压
          this.visualGroup.position.z = 0.48;
          this.squashVel -= 4.5;
        }
      }
    }

    // 收紧的珊瑚红环预告攻击，电金色内圈标明可暴击的蓄力弱点。
    this.signal.visible = this.locked || this.weak || (this.state === 'attacking' && this.attackTimer <= 1);
    this.signal.material.color.setHex(
      this.locked ? JELLY_PALETTE.lordAccent : this.weak ? JELLY_PALETTE.weakGold : 0xfb7185
    );
    this.signal.position.z = this.config.hitRadius * 0.85;
    const radius = this.weak ? 0.56 : this.locked ? 1.15 : 0.72 + this.attackTimer;
    this.signal.scale.setScalar(this.followUp ? radius * (1 + 0.12 * Math.sin(this.age * 32)) : radius);

    // 恢复攻击前扑位移
    this.visualGroup.position.z = THREE.MathUtils.lerp(this.visualGroup.position.z, 0, Math.min(1, dt * 8));

    // 大眼睛实时盯住玩家摄像头（抵消受击后仰）
    this.eyeRig.lookAt(0, 0, 0);

    this.animateModel(dt);
    return damageDealt;
  }

  public dispose(): void {
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
    this.jellyMaterials.length = 0;
    this.flashBasicMaterials.length = 0;
    this.originalBasicColors.length = 0;
    this.shieldPlates.length = 0;
    this.sparkArcs.length = 0;
    this.eyes.length = 0;
  }

  private setHitFlash(active: boolean): void {
    const flashVal = active ? 1.0 : 0.0;
    for (let i = 0; i < this.jellyMaterials.length; i++) {
      this.jellyMaterials[i].uniforms.uFlash.value = flashVal;
    }
    for (let i = 0; i < this.flashBasicMaterials.length; i++) {
      const mat = this.flashBasicMaterials[i];
      if (active) {
        mat.color.setHex(JELLY_PALETTE.hitFlash);
      } else {
        mat.color.copy(this.originalBasicColors[i]);
      }
    }
  }

  private registerBasicFlashMat(mat: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
    this.ownedMaterials.push(mat);
    this.flashBasicMaterials.push(mat);
    this.originalBasicColors.push(mat.color.clone());
    return mat;
  }

  private registerJellyMat(mat: THREE.ShaderMaterial): THREE.ShaderMaterial {
    this.ownedMaterials.push(mat);
    this.jellyMaterials.push(mat);
    return mat;
  }

  /** 构建 4 块环绕公转的圆角六边形棱镜护盾板。 */
  private buildShieldPlates(): void {
    const plateGeo = getShieldPlateGeometry();
    const assets = getSharedJellyAssets();
    this.visualGroup.add(this.shieldOrbitGroup);

    for (let i = 0; i < 4; i++) {
      const mat = this.registerJellyMat(
        assets.createJellyMaterial({
          color: JELLY_PALETTE.shieldRim,
          rimColor: 0xffffff,
          accentColor: JELLY_PALETTE.shieldAccent,
          opacity: 0.66,
          skirtWave: 0,
          wobbleAmp: 0.35,
          phase: i * 1.57,
          doubleSided: true,
        })
      );
      const mesh = new THREE.Mesh(plateGeo, mat);
      mesh.scale.setScalar(1.22);
      mesh.renderOrder = 3;
      this.shieldOrbitGroup.add(mesh);

      this.shieldPlates.push({
        mesh,
        angleOffset: (i / 4) * Math.PI * 2 + Math.PI / 4,
        phase: 0,
        timer: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
      });
    }
  }

  /** 依据当前剩余护盾比例逐块触发碎裂弹飞，全部打碎后暴露本体。 */
  private syncShieldPlates(): void {
    if (this.maxShield <= 0 || this.shieldPlates.length === 0) return;
    const intactCount = this.shield <= 0 ? 0 : Math.ceil((this.shield / this.maxShield) * 4);
    for (let i = 0; i < this.shieldPlates.length; i++) {
      const plate = this.shieldPlates[i];
      if (i >= intactCount && plate.phase === 0) {
        plate.phase = 1;
        plate.timer = 0;
        const a = this.shieldOrbitAngle + plate.angleOffset;
        const outX = Math.sin(a);
        const outZ = Math.cos(a);
        plate.vx = outX * (4.2 + (i % 2) * 1.1);
        plate.vy = 2.4 + (i % 3) * 0.65;
        plate.vz = outZ * (4.2 + ((i + 1) % 2) * 1.1);
        plate.rx = 6.5 * (i % 2 === 0 ? 1 : -1);
        plate.ry = 8.2 * (i < 2 ? 1 : -1);
        plate.rz = 4.8;
      }
    }
  }

  private updateShieldPlates(dt: number): void {
    this.shieldOrbitAngle += dt * (this.shield <= this.maxShield * 0.5 ? 1.85 : 1.15);
    const orbitR = 0.98;
    for (let i = 0; i < this.shieldPlates.length; i++) {
      const plate = this.shieldPlates[i];
      if (plate.phase === 2) continue;

      if (plate.phase === 0) {
        const a = this.shieldOrbitAngle + plate.angleOffset;
        plate.mesh.position.set(
          Math.sin(a) * orbitR,
          Math.sin(this.age * 2.6 + plate.angleOffset) * 0.14,
          Math.cos(a) * orbitR
        );
        plate.mesh.rotation.set(
          Math.sin(this.age * 1.8 + plate.angleOffset) * 0.15,
          a,
          0
        );
      } else {
        // 碎裂弹飞物理轨迹 + 重力 + 缩放淡出
        plate.timer += dt;
        const p = Math.min(1, plate.timer / 0.58);
        plate.vy -= 9.5 * dt;
        plate.mesh.position.x += plate.vx * dt;
        plate.mesh.position.y += plate.vy * dt;
        plate.mesh.position.z += plate.vz * dt;
        plate.mesh.rotation.x += plate.rx * dt;
        plate.mesh.rotation.y += plate.ry * dt;
        plate.mesh.rotation.z += plate.rz * dt;
        plate.mesh.scale.setScalar(1.22 * (1 - p * 0.72));
        plate.mesh.material.uniforms.uOpacity.value = 0.72 * (1 - p);
        if (p >= 1) {
          plate.phase = 2;
          plate.mesh.visible = false;
        }
      }
    }
  }

  private buildProceduralModel(): void {
    const assets = getSharedJellyAssets();

    // Boss · 次元大眼领主主体（双环与三枚菱形王冠由 Lord.ts 挂载）
    if (this.role === 'lord') {
      const bodyMat = this.registerJellyMat(
        assets.createJellyMaterial({
          color: JELLY_PALETTE.lordBody,
          rimColor: JELLY_PALETTE.lordRim,
          accentColor: JELLY_PALETTE.lordAccent,
          opacity: 0.82,
          skirtWave: 0.34,
          wobbleAmp: 0.85,
          phase: this.bobPhase,
        })
      );
      const body = new THREE.Mesh(assets.unitSphere, bodyMat);
      body.scale.set(0.64, 0.68, 0.62);
      body.renderOrder = 1;
      this.visualGroup.add(body);

      const coreMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.lordCore })
      );
      this.coreMesh = new THREE.Mesh(assets.coreSphere, coreMat);
      this.baseCoreScale = 1.05;
      this.coreMesh.scale.setScalar(this.baseCoreScale);
      this.coreMesh.renderOrder = 0;
      this.visualGroup.add(this.coreMesh);

      // 三只联动追踪大眼（中央主眼 + 两侧副眼）
      const centerEye = buildJellyEye(1.18);
      centerEye.position.set(0, 0.08, 0.54);
      this.eyeRig.add(centerEye);
      this.eyes.push(centerEye);

      const leftEye = buildJellyEye(0.72);
      leftEye.position.set(-0.34, 0.22, 0.44);
      leftEye.rotation.y = -0.35;
      this.eyeRig.add(leftEye);
      this.eyes.push(leftEye);

      const rightEye = buildJellyEye(0.72);
      rightEye.position.set(0.34, 0.22, 0.44);
      rightEye.rotation.y = 0.35;
      this.eyeRig.add(rightEye);
      this.eyes.push(rightEye);
      return;
    }

    // 普通怪 · 果冻小幽灵（Jelly Wisp）：青蓝/薄荷主体 + 正弦波裙摆 + 发光核心 + 一对大眼
    if (this.type === 'eye') {
      const bodyMat = this.registerJellyMat(
        assets.createJellyMaterial({
          color: JELLY_PALETTE.wispBody,
          rimColor: JELLY_PALETTE.wispRim,
          accentColor: JELLY_PALETTE.wispAccent,
          opacity: 0.78,
          skirtWave: 1.0,
          wobbleAmp: 1.0,
          phase: this.bobPhase,
        })
      );
      const body = new THREE.Mesh(assets.unitSphere, bodyMat);
      body.scale.set(0.58, 0.64, 0.56);
      body.renderOrder = 1;
      this.visualGroup.add(body);

      const coreMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.wispCore })
      );
      this.coreMesh = new THREE.Mesh(assets.coreSphere, coreMat);
      this.baseCoreScale = 0.88;
      this.coreMesh.scale.setScalar(this.baseCoreScale);
      this.coreMesh.position.y = 0.04;
      this.coreMesh.renderOrder = 0;
      this.visualGroup.add(this.coreMesh);

      const leftEye = buildJellyEye(0.92);
      leftEye.position.set(-0.2, 0.12, 0.47);
      leftEye.rotation.y = -0.18;
      this.eyeRig.add(leftEye);
      this.eyes.push(leftEye);

      const rightEye = buildJellyEye(0.92);
      rightEye.position.set(0.2, 0.12, 0.47);
      rightEye.rotation.y = 0.18;
      this.eyeRig.add(rightEye);
      this.eyes.push(rightEye);

      // 轻柔的顶部霓虹小光环，提高在杂乱背景中的纵向识别度
      const haloMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.wispRim,
          transparent: true,
          opacity: 0.52,
        })
      );
      const halo = new THREE.Mesh(assets.haloRing, haloMat);
      halo.scale.setScalar(0.52);
      halo.position.y = 0.72;
      halo.rotation.x = Math.PI * 0.48;
      this.visualGroup.add(halo);
      this.animatedParts.push(halo);
      return;
    }

    // 突袭怪 · 独眼电球（Spark Imp）：高亮橙黄小球 + 大号追踪独眼 + 跳动折线电弧
    if (this.type === 'bug') {
      const bodyMat = this.registerJellyMat(
        assets.createJellyMaterial({
          color: JELLY_PALETTE.sparkBody,
          rimColor: JELLY_PALETTE.sparkRim,
          accentColor: JELLY_PALETTE.sparkAccent,
          opacity: 0.84,
          skirtWave: 0.0,
          wobbleAmp: 1.45,
          wobbleFreq: 10.0,
          phase: this.strafePhase,
        })
      );
      const body = new THREE.Mesh(assets.unitSphere, bodyMat);
      body.scale.setScalar(0.47);
      body.renderOrder = 1;
      this.visualGroup.add(body);

      const coreMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.sparkCore })
      );
      this.coreMesh = new THREE.Mesh(assets.coreSphere, coreMat);
      this.baseCoreScale = 0.78;
      this.coreMesh.scale.setScalar(this.baseCoreScale);
      this.coreMesh.renderOrder = 0;
      this.visualGroup.add(this.coreMesh);

      const cyclopsEye = buildJellyEye(1.36);
      cyclopsEye.position.set(0, 0.03, 0.39);
      this.eyeRig.add(cyclopsEye);
      this.eyes.push(cyclopsEye);

      const irisRingMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.sparkRim,
          transparent: true,
          opacity: 0.9,
        })
      );
      const irisRing = new THREE.Mesh(assets.sparkRing, irisRingMat);
      irisRing.position.set(0, 0.03, 0.43);
      irisRing.renderOrder = 2;
      this.eyeRig.add(irisRing);

      // 4 条环绕跳动的简短折线电弧
      const arcMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.sparkRim,
          transparent: true,
          opacity: 0.92,
        })
      );
      for (let i = 0; i < 4; i++) {
        const arc = new THREE.Mesh(assets.zigzagArc, arcMat);
        const a = (i / 4) * Math.PI * 2;
        arc.position.set(Math.cos(a) * 0.56, Math.sin(a) * 0.48, (i % 2 === 0 ? 1 : -1) * 0.14);
        arc.rotation.set(i * 0.9, i * 1.1, a + Math.PI * 0.5);
        this.visualGroup.add(arc);
        this.sparkArcs.push(arc);
      }
      return;
    }

    // 护甲怪 · 棱镜盾灵（Shield Sprite）& Boss 两侧双核（role === 'core'）
    const isBossCore = this.role === 'core';
    const bodyMat = this.registerJellyMat(
      assets.createJellyMaterial({
        color: isBossCore ? JELLY_PALETTE.lordAccent : JELLY_PALETTE.shieldBody,
        rimColor: isBossCore ? JELLY_PALETTE.lordRim : JELLY_PALETTE.shieldRim,
        accentColor: isBossCore ? JELLY_PALETTE.lordBody : JELLY_PALETTE.shieldAccent,
        opacity: 0.8,
        skirtWave: 0.16,
        wobbleAmp: 0.82,
        phase: this.bobPhase,
      })
    );
    const body = new THREE.Mesh(assets.unitSphere, bodyMat);
    body.scale.set(0.68, 0.66, 0.66);
    body.renderOrder = 1;
    this.visualGroup.add(body);

    const coreMat = this.registerBasicFlashMat(
      new THREE.MeshBasicMaterial({
        color: isBossCore ? 0xe0f2fe : JELLY_PALETTE.shieldCore,
      })
    );
    this.coreMesh = new THREE.Mesh(assets.coreSphere, coreMat);
    this.baseCoreScale = 1.02;
    this.coreMesh.scale.setScalar(this.baseCoreScale);
    this.coreMesh.renderOrder = 0;
    this.visualGroup.add(this.coreMesh);

    if (isBossCore) {
      const coreEye = buildJellyEye(1.1);
      coreEye.position.set(0, 0.04, 0.57);
      this.eyeRig.add(coreEye);
      this.eyes.push(coreEye);

      const coreRingMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.lordRim,
          transparent: true,
          opacity: 0.85,
        })
      );
      const coreRing = new THREE.Mesh(assets.haloRing, coreRingMat);
      coreRing.scale.setScalar(1.08);
      this.visualGroup.add(coreRing);
      this.animatedParts.push(coreRing);
    } else {
      const leftEye = buildJellyEye(0.82);
      leftEye.position.set(-0.22, 0.09, 0.56);
      leftEye.rotation.y = -0.18;
      this.eyeRig.add(leftEye);
      this.eyes.push(leftEye);

      const rightEye = buildJellyEye(0.82);
      rightEye.position.set(0.22, 0.09, 0.56);
      rightEye.rotation.y = 0.18;
      this.eyeRig.add(rightEye);
      this.eyes.push(rightEye);
    }
  }

  /** 定时眨眼缩放动画（scale.y: 1 → 0.08 → 1） */
  private updateEyeBlink(dt: number): void {
    if (this.eyes.length === 0) return;

    let blinkScaleY = 1;
    if (this.blinkElapsed >= 0) {
      this.blinkElapsed += dt;
      const p = this.blinkElapsed / this.blinkDuration;
      if (p >= 1) {
        this.blinkElapsed = -1;
        this.blinkWait = 2.2 + Math.random() * 2.8;
      } else {
        const closeT = Math.sin(p * Math.PI);
        blinkScaleY = 1 - closeT * 0.92;
      }
    } else {
      this.blinkWait -= dt;
      if (this.blinkWait <= 0) {
        this.blinkElapsed = 0;
      }
    }

    // 蓄力弱点时眼睛略微睁大增加压迫感与识别度
    const wide = this.weak ? 1.12 : 1;
    const baseScale = this.role === 'lord' ? 1.18 : this.type === 'bug' ? 1.36 : this.type === 'eye' ? 0.92 : this.role === 'core' ? 1.1 : 0.82;
    for (let i = 0; i < this.eyes.length; i++) {
      const s = this.role === 'lord' && i > 0 ? 0.72 : baseScale;
      this.eyes[i].scale.set(s * wide, s * wide * blinkScaleY, s);
    }
  }

  /** 阵亡慢放只推进模型动作，不触发攻击。 */
  public animateAfterDefeat(dt: number): void {
    this.age += dt;
    this.animateModel(dt);
  }

  private animateModel(dt: number): void {
    this.updateEyeBlink(dt);

    // 内部发光核心呼吸脉动
    if (this.coreMesh) {
      const pulseSpeed = this.type === 'bug' ? 9.5 : this.weak ? 11.0 : 3.6;
      const pulse = 1 + Math.sin(this.age * pulseSpeed + this.bobPhase) * 0.12;
      this.coreMesh.scale.setScalar(this.baseCoreScale * pulse);
    }

    if (this.type === 'eye' && this.role !== 'lord') {
      const halo = this.animatedParts[0];
      if (halo) {
        halo.rotation.z += dt * 1.4;
        halo.position.y = 0.72 + Math.sin(this.age * 3.2 + this.bobPhase) * 0.06;
      }
      return;
    }

    if (this.type === 'bug') {
      // 折线电弧高频跳跃与随机闪烁（纯整数哈希，零 GC）
      this.sparkJitterTimer -= dt;
      if (this.sparkJitterTimer <= 0) {
        const charging = this.state === 'attacking' && this.attackTimer < 0.6;
        this.sparkJitterTimer = charging ? 0.045 : 0.075;
        this.sparkSeed = (this.sparkSeed * 1664525 + 1013904223) | 0;
        for (let i = 0; i < this.sparkArcs.length; i++) {
          const arc = this.sparkArcs[i];
          const h = ((this.sparkSeed >>> (i * 5)) & 31) / 31;
          arc.visible = charging ? true : h > 0.2;
          const a = (i / this.sparkArcs.length) * Math.PI * 2 + h * 1.8 + this.age * 3.5;
          const r = 0.56 + h * 0.14;
          arc.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.9, (h - 0.5) * 0.36);
          arc.rotation.set(h * 3.1, a, h * 6.2);
          arc.scale.setScalar(0.8 + h * 0.45);
        }
      }
      const optionalShell = this.animatedParts[0];
      if (optionalShell) {
        optionalShell.rotation.y += dt * 3.2;
        optionalShell.rotation.x += dt * 2.1;
      }
      this.visualGroup.rotation.z = Math.cos(this.age * 5.2 + this.strafePhase) * 0.16;
      return;
    }

    // crystal / core 轻柔旋转光环
    const ring = this.animatedParts[0];
    if (ring) {
      ring.rotation.z -= dt * (this.health < this.maxHealth * 0.5 ? 2.4 : 1.35);
      ring.rotation.x = Math.sin(this.age * 1.4) * 0.22;
    }
  }
}
