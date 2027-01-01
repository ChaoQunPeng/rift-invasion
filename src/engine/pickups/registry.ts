import { ammoPickup } from './items/Ammo';
import { killHealPickup } from './items/KillHeal';
import { powerPickup } from './items/Power';
import { spreadPickup } from './items/Spread';
import { magPickup } from './items/Magazine';
import { shieldPickup } from './items/Shield';
import { burstPickup } from './items/Burst';

/** 按原抽取顺序注册，同时决定共享着色器中的图标编号。 */
export const pickupRegistry = {
  power: powerPickup,
  spread: spreadPickup,
  mag: magPickup,
  shield: shieldPickup,
  burst: burstPickup,
  ammo: ammoPickup,
  killHeal: killHealPickup,
};

export const pickupItems = Object.values(pickupRegistry);
