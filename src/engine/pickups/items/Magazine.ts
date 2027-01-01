import type { PickupDefinition } from '../PickupTypes';

export const magPickup: PickupDefinition = {
  name: '弹匣扩容', detail: '容量 +10', color: '#65ceff', weight: 20, max: 7,
  icon: `
      float ammo = min(lineDist(q, vec2(.11,-.18), vec2(.11,.27)),
                       lineDist(q, vec2(.33,-.18), vec2(.33,.19)));
      return min(ammo, lineDist(q, vec2(0.,-.33), vec2(.34,-.33)));`,
  /** 扩容后立即补满并取消自动换弹。 */
  apply({ weapon }) {
    weapon.expandMagazine(10);
  },
};
