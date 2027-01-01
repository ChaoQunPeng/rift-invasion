import type { PickupDefinition } from '../PickupTypes';

/** 按等级列出 4°、8°、12° 三圈的发数，中心主弹另计。 */
export const spreadRings = [
  [], [3], [0, 5], [3, 4], [3, 6], [4, 7],
  [3, 4, 6], [3, 5, 7], [4, 5, 8], [4, 6, 9], [4, 7, 10],
];

export const spreadPickup: PickupDefinition = {
  name: '多重射击', detail: '旋转散射 · 最高 22 发', color: '#d298ff', weight: 20, max: spreadRings.length - 1,
  icon: `
      return min(lineDist(q, vec2(0.,-.25), vec2(0.,.36)),
                 lineDist(q, vec2(.14,-.25), vec2(.35,.21)));`,
  // 前两次未出现时第三次保底，错过也计为出现。
  guaranteedAt: 3,
  /** 保留主弹，按当前等级重新排列外围弹道。 */
  apply({ weapon, level }) {
    weapon.setSpread(level);
  },
};
