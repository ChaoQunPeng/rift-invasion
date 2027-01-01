import type { PickupDefinition } from '../PickupTypes';

// 提示与实际伤害共用每次拾取的固定增量。
const POWER_STEP = 5;

export const powerPickup: PickupDefinition = {
  name: '攻击强化', detail: `攻击 +${POWER_STEP}`, color: '#ff7586', weight: 20, max: Infinity,
  icon: `
      return min(lineDist(q, vec2(0.,.36), vec2(.3,.1)),
                 lineDist(q, vec2(0.,.04), vec2(.3,-.22)));`,
  /** 按本局累计拾取次数计算固定加成，无层数上限。 */
  apply({ weapon, level }) {
    weapon.setPowerBonus(level * POWER_STEP);
  },
};
