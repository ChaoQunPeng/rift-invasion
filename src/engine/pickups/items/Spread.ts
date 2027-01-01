import type { PickupDefinition } from '../PickupTypes';

export const spreadPickup: PickupDefinition = {
  name: '多重射击', detail: '弹道 +2', color: '#d298ff', weight: 20, max: 2,
  icon: `
      return min(lineDist(q, vec2(0.,-.25), vec2(0.,.36)),
                 lineDist(q, vec2(.14,-.25), vec2(.35,.21)));`,
  // 前两次未出现时第三次保底，错过也计为出现。
  guaranteedAt: 3,
  /** 每层增加左右各一条弹道。 */
  apply({ weapon, level }) {
    weapon.setSpread(level);
  },
};
