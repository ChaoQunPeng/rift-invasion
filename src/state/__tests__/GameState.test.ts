import { beforeEach, describe, expect, it } from 'vitest';
import {
  discover,
  endlessWave,
  GAME_DURATION,
  matchDuration,
  parseProfile,
  useGameStore,
} from '../GameState';
import { CLASSIC_DURATION } from '../../engine/Waves';

describe('GameState 纯逻辑与存档兼容', () => {
  describe('endlessWave & matchDuration', () => {
    it('无尽模式每 20 秒进入下一波', () => {
      expect(endlessWave(0)).toBe(1);
      expect(endlessWave(19.9)).toBe(1);
      expect(endlessWave(20)).toBe(2);
      expect(endlessWave(40)).toBe(3);
      expect(endlessWave(105)).toBe(6);
    });

    it('各模式时长配置正确', () => {
      expect(matchDuration({ mode: 'survival' })).toBe(GAME_DURATION);
      expect(matchDuration({ mode: 'classic' })).toBe(CLASSIC_DURATION);
      expect(matchDuration({ mode: 'training' })).toBe(GAME_DURATION);
      expect(matchDuration({ mode: 'endless' })).toBe(0);
    });
  });

  describe('parseProfile 存档容错', () => {
    it('空值、损坏 JSON 或非对象内容安全回退默认值', () => {
      for (const raw of [null, '', '{broken', 'null', '123', '[]']) {
        const profile = parseProfile(raw);
        expect(profile.mode).toBe('survival');
        expect(profile.records).toEqual({ survival: 0, classic: 0, training: 0, endless: 0 });
        expect(profile.discovered).toEqual([]);
      }
    });

    it('兼容旧版残留字段并补齐缺失的 records 子字段', () => {
      const legacy = JSON.stringify({
        weapon: 'shotgun',
        mode: 'classic',
        records: { classic: 1200 },
        longest: 65.5,
        discovered: ['eye', 'unknown_mob', 'lord'],
        gold: true,
        violet: true,
      });
      const profile = parseProfile(legacy);
      expect(profile.mode).toBe('classic');
      expect(profile.records).toEqual({ survival: 0, classic: 1200, training: 0, endless: 0 });
      expect(profile.longest).toBe(65.5);
      expect(profile.discovered).toEqual(['eye', 'lord']);
      expect(profile.gold).toBe(true);
      expect(profile.violet).toBe(true);
    });

    it('过滤非法枚举和负数/NaN 数值', () => {
      const corrupted = JSON.stringify({
        mode: 'hacked',
        controlMode: 'vr',
        records: { survival: -10, classic: 'bad', endless: 300 },
        longest: -5,
      });
      const profile = parseProfile(corrupted);
      expect(profile.mode).toBe('survival');
      expect(profile.controlMode).toBe('ar');
      expect(profile.records).toEqual({ survival: 0, classic: 0, training: 0, endless: 300 });
      expect(profile.longest).toBe(0);
    });
  });

  describe('discover 图鉴与涂装解锁', () => {
    beforeEach(() => {
      useGameStore.setState({ discovered: [], gold: false, violet: false });
    });

    it('首次击杀普通怪解锁金色涂装，击败领主额外解锁紫色涂装，重复击杀不重复记录', () => {
      discover('eye');
      expect(useGameStore.getState().discovered).toEqual(['eye']);
      expect(useGameStore.getState().gold).toBe(true);
      expect(useGameStore.getState().violet).toBe(false);

      discover('eye');
      expect(useGameStore.getState().discovered).toEqual(['eye']);

      discover('lord');
      expect(useGameStore.getState().discovered).toEqual(['eye', 'lord']);
      expect(useGameStore.getState().violet).toBe(true);
    });
  });
});
