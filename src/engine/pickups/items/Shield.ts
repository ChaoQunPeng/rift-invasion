import type { PickupDefinition } from '../PickupTypes';

export const shieldPickup: PickupDefinition = {
  name: '能量屏障', detail: '抵挡 1 次', color: '#ffe375', weight: 20, max: 5,
  icon: `
      float rim = min(lineDist(q, vec2(0.,.37), vec2(.32,.25)),
                      lineDist(q, vec2(.32,.25), vec2(.28,-.14)));
      return min(rim, lineDist(q, vec2(.28,-.14), vec2(0.,-.39)));`,
  /** 受击会消耗屏障，抽取前以当前剩余次数为准。 */
  currentLevel(barriers) { return barriers; },
  /** 同帧可能先受击再拾取，只给最新的生命状态追加一次。 */
  apply(effect) {
    effect.barriersAdded = 1;
  },
};
