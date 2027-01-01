import { pulsePickup } from './items/Pulse';
import { ammoPickup } from './items/Ammo';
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
  pulse: pulsePickup,
};

// 多重射击的密集光束遮挡准星，暂时从生成列表排除，第三次保底也随之停用。
export const pickupItems = Object.values(pickupRegistry).filter(item => item !== pickupRegistry.spread);
