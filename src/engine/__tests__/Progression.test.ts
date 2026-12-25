import { describe, expect, it } from 'vitest';
import {
  comboMultiplier,
  emptyLevels,
  offerUpgrades,
  rateMatch,
  upgrades,
  type Levels,
  type Upgrade,
} from '../Progression';

describe('Progression 纯逻辑', () => {
  describe('comboMultiplier', () => {
    it('0 或 1 连杀保持 1 倍，2～5 连杀递增 0.25 倍，5 连杀封顶 2 倍', () => {
      expect(comboMultiplier(0)).toBe(1);
      expect(comboMultiplier(1)).toBe(1);
      expect(comboMultiplier(2)).toBe(1.25);
      expect(comboMultiplier(3)).toBe(1.5);
      expect(comboMultiplier(4)).toBe(1.75);
      expect(comboMultiplier(5)).toBe(2);
      expect(comboMultiplier(12)).toBe(2);
    });
  });

  describe('rateMatch', () => {
    it('按达成条件数量依次评定 C / B / A / S', () => {
      expect(rateMatch(false, 49, 4).grade).toBe('C');
      expect(rateMatch(true, 49, 4).grade).toBe('B');
      expect(rateMatch(true, 50, 4).grade).toBe('A');
      expect(rateMatch(true, 50, 5).grade).toBe('S');
    });

    it('逐项返回条件达成状态', () => {
      const res = rateMatch(false, 60, 6);
      expect(res.grade).toBe('A');
      expect(res.goals.map((g) => g.met)).toEqual([false, true, true]);
    });
  });

  describe('offerUpgrades', () => {
    it('固定补给始终返回射速、伤害和一次护盾', () => {
      expect(offerUpgrades(emptyLevels, true)).toEqual(['haste', 'power', 'shield']);
    });

    it('随机补给返回 3 个互不重复且未满级的选项', () => {
      const choices = offerUpgrades(emptyLevels, false);
      expect(choices).toHaveLength(3);
      expect(new Set(choices).size).toBe(3);
    });

    it('已满级的强化不会再进入候选池', () => {
      const maxed: Levels = {
        ...emptyLevels,
        haste: upgrades.haste.max,
        power: upgrades.power.max,
        shield: upgrades.shield.max,
        pierce: upgrades.pierce.max,
        split: upgrades.split.max,
      };
      const choices = offerUpgrades(maxed, false);
      expect(choices).toHaveLength(3);
      expect(choices.sort()).toEqual(['chain', 'drain', 'frost']);
    });

    it('剩余可选强化不足 3 个时安全返回全部剩余项，不死循环', () => {
      const allMax = Object.fromEntries(
        (Object.keys(upgrades) as Upgrade[]).map((k) => [k, upgrades[k].max])
      ) as Levels;

      expect(offerUpgrades(allMax, false)).toEqual([]);

      const twoLeft: Levels = { ...allMax, frost: 0, drain: 1 };
      expect(offerUpgrades(twoLeft, false).sort()).toEqual(['drain', 'frost']);
    });
  });
});
