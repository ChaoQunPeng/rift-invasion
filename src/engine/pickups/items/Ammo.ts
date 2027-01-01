import type { PickupDefinition } from '../PickupTypes';

export const ammoPickup: PickupDefinition = {
  name: '弹药补给', detail: '立即补满弹匣', color: '#49e6da', weight: 20, max: Infinity,
  // 弹药箱中间绘制补给十字，区别于扩容的双弹图标。
  icon: `
      float boxEdge = abs(max(q.x - .36, abs(q.y) - .29));
      return min(boxEdge, min(lineDist(q, vec2(0.), vec2(.15,0.)),
                              lineDist(q, vec2(0.,-.14), vec2(0.,.14))));`,
  /** 按当前扩容后的上限补给，不改变容量。 */
  apply({ weapon }) {
    weapon.refillMagazine();
  },
};
