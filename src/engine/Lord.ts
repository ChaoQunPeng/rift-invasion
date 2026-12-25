import * as THREE from 'three';
import { Enemy } from './Enemy';
import type { BossStatus } from './Waves';

const phases = ['能量弹', '异虫召唤', '激光扫射', '瞄准金色弱点'];
const attackPeriod = 2.4;

export interface LordTickResult {
  damage: number;
  phaseChanged: boolean;
  laserWarning: boolean;
}

/** 三个受击区域复用怪物的伤害与死亡流程。外圈甲片只作装饰，不拦截子弹。 */
export class Lord {
  readonly body = new Enemy('eye', new THREE.Vector3(0, 0, -12), 1, true, 'lord');
  readonly cores = [-3, 3].map(x => new Enemy('crystal', new THREE.Vector3(x, 0, -12), 1, true, 'core'));
  private phase = 0;
  private timer = 0;
  private readonly crown = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshStandardMaterial({ color: 0x30114e, emissive: 0x9d3cdd, metalness: 0.6 }),
    12
  );
  private readonly bolt = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.18, 1),
    new THREE.MeshBasicMaterial({ color: 0xff843d, transparent: true, depthWrite: false })
  );
  private readonly laser = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 5, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xff2656 })
  );

  /** 交错长短的甲片围绕主体旋转，双核破碎后打开外甲。 */
  constructor(scene: THREE.Scene) {
    this.body.locked = true;
    const plate = new THREE.Object3D();
    for (let i = 0; i < this.crown.count; i++) {
      const angle = i * Math.PI / 6;
      plate.position.set(-Math.sin(angle) * 0.79, Math.cos(angle) * 0.79, -0.16);
      plate.rotation.set(0.35, 0, angle);
      plate.scale.set(0.18, i % 2 ? 0.24 : 0.38, 0.18);
      plate.updateMatrix();
      this.crown.setMatrixAt(i, plate.matrix);
    }
    this.body.root.add(this.crown, this.bolt, this.laser);
    this.bolt.visible = this.laser.visible = false;
    scene.add(this.body.root, ...this.cores.map(core => core.root));
  }

  /** 先击破两侧核心。主体每损失四分之一生命切换一次，召唤只在进入阶段时发生。 */
  update(dt: number, summon: () => void): LordTickResult {
    const body = this.body;
    if (body.state === 'spawning') {
      return { damage: 0, phaseChanged: false, laserWarning: false };
    }
    body.locked = this.cores.some(core => core.isAlive());
    // 冰冻延缓领主攻击计时，血量阶段仍按实际伤害切换。
    if (body.frozenFor > 0) dt = 0;
    const ratio = body.health / body.maxHealth;
    let phaseChanged = false;
    if (this.phase < 3 && ratio <= 1 - (this.phase + 1) * 0.25) {
      this.phase++;
      this.timer = 0;
      phaseChanged = true;
      if (this.phase === 1) summon();
      body.exposed = this.phase === 3;
    }
    this.crown.rotation.z += dt * (body.locked ? 0.35 : 0.85);
    this.crown.scale.setScalar(THREE.MathUtils.damp(this.crown.scale.x, body.locked ? 1 : 1.2, 5, dt));
    this.crown.material.emissive.setHex(body.locked ? 0x08749d : body.exposed ? 0xd56b0d : 0x84235d);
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
      this.bolt.position.set(0, Math.sin(t * Math.PI) * 0.8, 0.8 + t * 4.35);
      this.bolt.material.opacity = 1 - THREE.MathUtils.smoothstep(t, 0.72, 1);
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

  /** 释放领主独占的甲片实例、几何体和材质。 */
  dispose(): void {
    this.crown.dispose();
    for (const mesh of [this.crown, this.bolt, this.laser]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
