import * as THREE from 'three';
import { Enemy } from './Enemy';
import { JELLY_PALETTE } from './JellyVisuals';
import type { BossStatus } from './Waves';

const phases = ['能量弹', '电球召唤', '激光扫射', '瞄准金色弱点'];
const attackPeriod = 2.4;

export interface LordTickResult {
  damage: number;
  phaseChanged: boolean;
  laserWarning: boolean;
}

/**
 * 次元大眼领主（Rift Lord）：
 * - 主体与双核复用 Enemy 的果冻灵体伤害、闪白、Q 弹与死亡流程。
 * - 外观由双层交叉旋转霓虹圆环（TorusGeometry）+ 顶部悬浮三枚菱形王冠碎片组成。
 * - 装饰结构不参与射线检测，保证碰撞边界清晰可控。
 */
export class Lord {
  readonly body = new Enemy('eye', new THREE.Vector3(0, 0, -12), 1, true, 'lord');
  readonly cores = [-3, 3].map((x) => new Enemy('crystal', new THREE.Vector3(x, 0, -12), 1, true, 'core'));
  private phase = 0;
  private timer = 0;
  private elapsed = 0;

  // 双层交叉旋转霓虹圆环（霓虹青 + 荧光粉紫）
  private readonly outerRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private readonly innerRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  // 顶部悬浮三枚菱形王冠碎片
  private readonly crownGroup = new THREE.Group();
  private readonly crownGems: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly gemGeo = new THREE.OctahedronGeometry(0.16, 0);

  // 能量弹（外发光球 + 亮白核心）
  private readonly bolt = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 14, 12),
    new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.lordRim, transparent: true, opacity: 0.9, depthWrite: false })
  );
  private readonly boltCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false })
  );

  // 扫射激光（外层粉紫光带 + 中心白亮核心）
  private readonly laser = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 5.4, 0.06),
    new THREE.MeshBasicMaterial({
      color: JELLY_PALETTE.lordRim,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  private readonly laserCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 5.4, 0.045),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );

  constructor(scene: THREE.Scene) {
    this.body.locked = true;

    this.outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.036, 10, 48),
      new THREE.MeshBasicMaterial({
        color: JELLY_PALETTE.lordAccent,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.outerRing.rotation.set(0.45, 0.25, 0);

    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.028, 8, 40),
      new THREE.MeshBasicMaterial({
        color: JELLY_PALETTE.lordRim,
        transparent: true,
        opacity: 0.82,
      })
    );
    this.innerRing.rotation.set(-0.62, 0.55, 0.3);

    // 顶部三枚悬浮菱形王冠碎片（中央高、两侧微倾）
    const crownSpecs = [
      { x: -0.36, y: 0.96, s: 0.92, rz: 0.24 },
      { x: 0, y: 1.14, s: 1.25, rz: 0 },
      { x: 0.36, y: 0.96, s: 0.92, rz: -0.24 },
    ];
    for (let i = 0; i < crownSpecs.length; i++) {
      const spec = crownSpecs[i];
      const mat = new THREE.MeshBasicMaterial({
        color: i === 1 ? JELLY_PALETTE.lordAccent : JELLY_PALETTE.lordRim,
        transparent: true,
        opacity: 0.95,
      });
      const gem = new THREE.Mesh(this.gemGeo, mat);
      gem.position.set(spec.x, spec.y, 0.06);
      gem.scale.set(spec.s * 0.72, spec.s * 1.48, spec.s * 0.52);
      gem.rotation.z = spec.rz;
      this.crownGems.push(gem);
      this.crownGroup.add(gem);
    }

    this.bolt.add(this.boltCore);
    this.laser.add(this.laserCore);
    this.body.root.add(this.outerRing, this.innerRing, this.crownGroup, this.bolt, this.laser);
    this.bolt.visible = this.laser.visible = false;
    scene.add(this.body.root, ...this.cores.map((core) => core.root));
  }

  /** 先击破两侧核心。主体每损失四分之一生命切换一次，召唤只在进入阶段时发生。 */
  update(dt: number, summon: () => void): LordTickResult {
    const body = this.body;
    if (body.state === 'spawning') {
      return { damage: 0, phaseChanged: false, laserWarning: false };
    }
    body.locked = this.cores.some((core) => core.isAlive());
    // 冰冻延缓领主攻击计时，血量阶段仍按实际伤害切换。
    if (body.frozenFor > 0) dt = 0;
    this.elapsed += dt;

    const ratio = body.health / body.maxHealth;
    let phaseChanged = false;
    if (this.phase < 3 && ratio <= 1 - (this.phase + 1) * 0.25) {
      this.phase++;
      this.timer = 0;
      phaseChanged = true;
      if (this.phase === 1) summon();
      body.exposed = this.phase === 3;
    }

    // 双层交叉圆环动态旋转与状态变色
    const speedMult = body.locked ? 0.55 : body.exposed ? 1.85 : 1.05;
    this.outerRing.rotation.z += dt * 0.85 * speedMult;
    this.outerRing.rotation.y += dt * 0.42 * speedMult;
    this.innerRing.rotation.z -= dt * 1.15 * speedMult;
    this.innerRing.rotation.x += dt * 0.55 * speedMult;

    const targetRingScale = body.locked ? 1.0 : body.exposed ? 1.18 : 1.08;
    const smoothScale = THREE.MathUtils.damp(this.outerRing.scale.x, targetRingScale, 5, dt);
    this.outerRing.scale.setScalar(smoothScale);
    this.innerRing.scale.setScalar(smoothScale);

    this.outerRing.material.color.setHex(
      body.exposed ? JELLY_PALETTE.weakGold : JELLY_PALETTE.lordAccent
    );
    this.innerRing.material.color.setHex(
      body.locked ? JELLY_PALETTE.shieldRim : body.exposed ? 0xfb923c : JELLY_PALETTE.lordRim
    );

    // 三枚菱形王冠碎片轻盈浮动
    for (let i = 0; i < this.crownGems.length; i++) {
      const gem = this.crownGems[i];
      const baseY = i === 1 ? 1.14 : 0.96;
      gem.position.y = baseY + Math.sin(this.elapsed * 3.1 + i * 1.2) * 0.065;
      gem.rotation.y += dt * 1.8;
      gem.material.color.setHex(
        body.exposed ? JELLY_PALETTE.weakGold : i === 1 ? JELLY_PALETTE.lordAccent : JELLY_PALETTE.lordRim
      );
    }

    this.bolt.visible = this.phase === 0;
    this.laser.visible = this.phase === 2;
    body.lordAttackIn = Infinity;

    const previous = this.timer;
    this.timer = (previous + dt) % attackPeriod;
    let damage = 0;
    let laserWarning = false;
    if (this.phase === 0) {
      // 能量弹沿弧线飞向玩家，临近镜头时淡出，避免遮挡瞄准。
      const t = this.timer / attackPeriod;
      const alpha = 1 - THREE.MathUtils.smoothstep(t, 0.72, 1);
      this.bolt.position.set(0, Math.sin(t * Math.PI) * 0.8, 0.8 + t * 4.35);
      this.bolt.scale.setScalar(0.85 + Math.sin(this.elapsed * 16) * 0.14);
      this.bolt.material.opacity = 0.88 * alpha;
      this.boltCore.material.opacity = 0.95 * alpha;
      body.lordAttackIn = attackPeriod - this.timer;
      if (this.timer < previous) damage = 8;
    } else if (this.phase === 2) {
      // 光束从左向右扫过视野中心，越过中心前 0.7 秒发出警示，每次越过中心只结算一次。
      const middle = attackPeriod / 2;
      const warnAt = middle - 0.7;
      this.laser.position.set((this.timer - middle) * 2, 0, 1.4);
      body.lordAttackIn = (middle - this.timer + attackPeriod) % attackPeriod;
      if (previous < warnAt && this.timer >= warnAt) laserWarning = true;
      if (previous < middle && this.timer >= middle) damage = 12;
    }
    return { damage, phaseChanged, laserWarning };
  }

  /** 双核数值独立显示，破坏一侧后明确指向另一侧。 */
  status(): BossStatus {
    const left = this.cores[0].health;
    const right = this.cores[1].health;
    let hint = phases[this.phase];
    if (left && right) hint = '先击破双核';
    else if (left || right) hint = left ? '击破左核' : '击破右核';
    return { hp: this.body.health, max: this.body.maxHealth, left, right, hint };
  }

  /** 释放领主独占的圆环、王冠碎片、能量弹与激光资源。 */
  dispose(): void {
    this.gemGeo.dispose();
    for (const gem of this.crownGems) {
      gem.material.dispose();
    }
    this.crownGems.length = 0;

    for (const mesh of [
      this.outerRing,
      this.innerRing,
      this.bolt,
      this.boltCore,
      this.laser,
      this.laserCore,
    ]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
