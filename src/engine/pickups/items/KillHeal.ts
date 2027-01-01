import type { PickupDefinition } from '../PickupTypes';

/** 拾取后由击杀结算读取层数，每层回复 1 点生命。 */
export const killHealPickup: PickupDefinition = {
  name: '击杀回血', detail: '本局每击杀一只回复 1 点生命', color: '#6ff58c',
  weight: 40, max: 1, oncePerRun: true,
  // 左右镜像的圆弧和斜线组成心形。
  icon: `
      float arc = abs(length(q - vec2(.18,.12)) - .2);
      return min(max(arc, -.02 - q.y), lineDist(q, vec2(.32,-.02), vec2(0.,-.35)));`,
};
