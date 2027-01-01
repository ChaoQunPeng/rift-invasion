import * as THREE from 'three';
import type { WeaponSystem } from '../WeaponSystem';
import type { PickupEffect } from './PickupTypes';
import { pickupItems, pickupRegistry } from './registry';

/** 每个战斗实例单独创建记录，重开时统一清空。 */
function createPickupSlots() {
  return pickupItems.map((item, mark) => ({
    item, mark, level: 0, pending: 0, remaining: 0, offered: false,
  }));
}

/** 单个圆盘的表现与生命周期，升级层数由同类道具共享。 */
interface PickupBall {
  label: THREE.Object3D;
  slot: ReturnType<typeof createPickupSlots>[number];
  baseY: number;
  life: number;
  opacity: number;
  hint: string;
  caption: string;
}

/** 五个光球共享抽取与升级记录，各自保留位置、类型和寿命。 */
export class PickupManager {
  /** 武器只检测仍在场的圆盘，按生成顺序保留相同距离的命中优先级。 */
  readonly targets: THREE.Object3D[] = [];
  private readonly localPosition = new THREE.Vector3();
  private readonly slots = createPickupSlots();
  protected readonly balls: PickupBall[];
  protected readonly lifetime = 5;

  /** 预分配光球记录，场上物体只在开局时创建一次。 */
  constructor(protected readonly labels: THREE.Object3D[]) {
    this.balls = labels.map(label => {
      label.visible = false;
      return { label, slot: this.slots[0], baseY: 0, life: 0, opacity: 1, hint: '', caption: '' };
    });
  }

  // HUD 每帧读取倒计时，初始化时定位一次，重开时原地清空记录。
  private readonly burstSlot = this.slots.find(slot => slot.item === pickupRegistry.burst)!;
  private readonly killHealSlot = this.slots.find(slot => slot.item === pickupRegistry.killHeal)!;
  private current = this.slots[0];
  private next = 0.5;
  private count = 0;
  private notice = 0;

  /** 新局清除保底记录、临时增益和上局遗留道具。 */
  reset() {
    for (const ball of this.balls) ball.label.visible = false;
    this.targets.length = 0;
    this.count = this.notice = 0;
    this.next = 0.5;
    for (const slot of this.slots) {
      slot.level = slot.pending = slot.remaining = 0;
      slot.offered = false;
    }
    this.current = this.slots[0];
  }

  /** 只在战斗推进时计时，屏障按剩余次数重新进入掉落池。 */
  update(dt: number, camera: THREE.PerspectiveCamera, shields: number, weapon: WeaponSystem, debugNoReload: boolean) {
    for (const slot of this.slots) {
      const { currentLevel, timed } = slot.item;
      if (currentLevel) slot.level = currentLevel(shields);
      if (timed && slot.remaining > 0) {
        slot.remaining = Math.max(0, slot.remaining - dt);
        if (slot.remaining === 0) timed.expire(weapon, debugNoReload);
      }
    }
    this.notice = Math.max(0, this.notice - dt);
    for (const ball of this.balls) {
      if (!ball.label.visible) continue;
      ball.life -= dt;
      if (ball.life <= 0) this.remove(ball);
    }
    this.next -= dt;
    if (this.next <= 0 && this.targets.length < this.balls.length) this.spawn(camera);
    for (const ball of this.balls) {
      if (!ball.label.visible) continue;
      ball.label.quaternion.copy(camera.quaternion);
      ball.label.position.y = ball.baseY + Math.sin(ball.life * 2.4) * 0.12;
      ball.opacity = ball.life < 1 ? 0.72 + 0.28 * Math.cos(ball.life * 12) : 1;
      ball.label.updateMatrixWorld();
    }
  }

  /** 过期或命中时立即退出射线检测，并释放预留的升级次数。 */
  private remove(ball: PickupBall) {
    ball.label.visible = false;
    ball.slot.pending--;
    this.targets.splice(this.targets.indexOf(ball.label), 1);
  }

  /** 从左右两列、每列上中下三个候选点中选净空最大的一个，把已有光球投影到同一深度后比较。 */
  private place(label: THREE.Object3D, camera: THREE.PerspectiveCamera) {
    const halfHeight = 8 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const unit = halfHeight * Math.min(camera.aspect, 1);
    label.scale.set(unit * 0.42, unit * 0.42, 1);
    const start = Math.floor(Math.random() * 6);
    let best = -Infinity;
    for (let i = 0; i < 6; i++) {
      const corner = (start + i) % 6;
      const x = (corner % 2 ? 1 : -1) * unit * 0.46;
      const y = (1 - Math.floor(corner / 2)) * halfHeight * 0.5;
      let clearance = Infinity;
      for (const other of this.targets) {
        const v = this.localPosition.copy(other.position).applyMatrix4(camera.matrixWorldInverse);
        if (v.z >= 0) continue;
        const scale = -8 / v.z;
        const gap = Math.hypot(x - v.x * scale, y - v.y * scale) - other.scale.x * scale * 0.5;
        clearance = Math.min(clearance, gap);
      }
      if (clearance > best) {
        best = clearance;
        label.position.set(x, y, -8);
      }
    }
    camera.localToWorld(label.position);
  }

  /** 在场同类光球预留层数，避免多个光球同时拾取后超过上限。 */
  private spawn(camera: THREE.PerspectiveCamera) {
    const pool = this.slots.filter(slot =>
      !(slot.item.oncePerRun && slot.offered) && slot.level + slot.pending < slot.item.max
    );
    let roll = Math.random() * pool.reduce((sum, slot) => sum + slot.item.weight, 0);
    this.count++;
    const guaranteed = pool.find(slot => !slot.offered && slot.item.guaranteedAt === this.count);
    const slot = guaranteed ?? pool.find(slot => (roll -= slot.item.weight) < 0)!;
    slot.offered = true;
    slot.pending++;
    const ball = this.balls.find(entry => !entry.label.visible)!;
    ball.slot = slot;
    ball.life = this.lifetime;
    ball.hint = slot.item.name + ' · 瞄准光球射击';
    ball.caption = slot.item.name + ' · ' + slot.item.detail + ' · 射击拾取';
    this.place(ball.label, camera);
    ball.baseY = ball.label.position.y;
    ball.label.visible = true;
    this.targets.push(ball.label);
    // 满场时等待空位，实际生成后再开始下一轮计时。
    this.next = 1.5 + Math.random() * 0.5;
  }

  /** 只结算中央射线命中的光球，其他光球继续计时。 */
  collect(target: THREE.Object3D) {
    const ball = this.balls[this.labels.indexOf(target)];
    this.remove(ball);
    this.current = ball.slot;
    this.notice = 1.6;
    const slot = this.current;
    if (slot.item.timed) slot.remaining = slot.item.timed.duration;
    else slot.level++;
    return slot.item;
  }

  /** 在各端原有的音效、粒子与状态同步之间结算本次效果。 */
  applyEffect(weapon: WeaponSystem) {
    const effect: PickupEffect = { weapon, level: this.current.level, barriersAdded: 0 };
    this.current.item.apply?.(effect);
    return effect.barriersAdded;
  }

  /** 两端 HUD 按各自的格式展示同一份层数和倒计时。 */
  get levels() {
    return {
      power: this.slots.find(slot => slot.item === pickupRegistry.power)!.level,
      spread: this.slots.find(slot => slot.item === pickupRegistry.spread)!.level,
    };
  }

  /** 生成时只标记出现，实际拾取后才开始回血。 */
  get healthPerKill() {
    return this.killHealSlot.level;
  }

  get seconds() {
    return Math.ceil(this.burstSlot.remaining);
  }

  get message() {
    const { name, detail } = this.current.item;
    return this.notice > 0 ? name + ' · ' + detail : '';
  }
}
