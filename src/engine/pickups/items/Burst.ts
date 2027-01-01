import type { PickupDefinition } from '../PickupTypes';

export const burstPickup: PickupDefinition = {
  name: '无限火力', detail: '持续 10 秒', color: '#ffac55', weight: 20, max: Infinity,
  icon: `
      return abs(length(q - vec2(.2,0.)) - .19);`,
  /** 拾取和刷新都补满弹匣，并点亮枪身。 */
  apply({ weapon }) {
    weapon.burstActive = true;
    weapon.setInfiniteAmmo(true);
  },
  timed: {
    duration: 10,
    /** 结束时恢复当前调试设置，兴趣卡始终传入 false。 */
    expire(weapon, debugNoReload) {
      weapon.burstActive = false;
      weapon.setInfiniteAmmo(debugNoReload);
    },
  },
};
