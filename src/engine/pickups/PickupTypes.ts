import type { WeaponSystem } from '../WeaponSystem';

/** 两端的生命状态各自维护，拾取时只回传本次新增的屏障次数。 */
export interface PickupEffect {
  weapon: WeaponSystem;
  level: number;
  barriersAdded: number;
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
  /** 按生成次数限制，错过光球也不会再次出现。 */
  oncePerRun?: boolean;
  /** 被动道具只记录层数，无需立即结算。 */
  apply?(effect: PickupEffect): void;
  timed?: {
    duration: number;
    expire(weapon: WeaponSystem, debugNoReload: boolean): void;
  };
}
