import type { WeaponSystem } from '../WeaponSystem';

/** 两端各自维护战斗状态，拾取时回传屏障增量和脉冲充满标记。 */
export interface PickupEffect {
  weapon: WeaponSystem;
  level: number;
  barriersAdded: number;
  fillPulse: boolean;
}

/** 注册表只存静态定义，层数、出现记录及剩余时间由每局独立持有。 */
export interface PickupDefinition {
  name: string;
  detail: string;
  color: string;
  icon: string;
  weight: number;
  max: number;
  guaranteedAt?: number;
  currentLevel?(barriers: number): number;
  apply(effect: PickupEffect): void;
  timed?: {
    duration: number;
    expire(weapon: WeaponSystem, debugNoReload: boolean): void;
  };
}
