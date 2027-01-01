import type { PickupDefinition } from '../PickupTypes';

/** 独立于普通权重，避免其他道具满级后充能越来越常见。 */
export const PULSE_PICKUP_CHANCE = 0.06;

export const pulsePickup: PickupDefinition = {
  name: '脉冲充能', detail: '立即充满脉冲', color: '#bb83ff', weight: 0, max: Infinity,
  // 闪电不左右对称，使用未镜像的圆盘坐标。
  icon: `
      float bolt = min(lineDist(p, vec2(.13,.37), vec2(-.19,-.02)),
                       lineDist(p, vec2(-.19,-.02), vec2(.18,.04)));
      return min(bolt, lineDist(p, vec2(.18,.04), vec2(-.13,-.37)));`,
  /** 只补满能量，保留玩家手动释放的时机。 */
  apply(effect) {
    effect.fillPulse = true;
  },
};
