import type { PickupDefinition } from '../PickupTypes';

export const powerPickup: PickupDefinition = {
  name: '攻击强化', detail: '攻击 +20%', color: '#ff7586', weight: 20, max: 10,
  icon: `
      return min(lineDist(q, vec2(0.,.36), vec2(.3,.1)),
                 lineDist(q, vec2(0.,.04), vec2(.3,-.22)));`,
  /** 每层按基础伤害增加 20%，各层相加。 */
  apply({ weapon, level }) {
    weapon.setPowerBonus(level * 0.2);
  },
};
