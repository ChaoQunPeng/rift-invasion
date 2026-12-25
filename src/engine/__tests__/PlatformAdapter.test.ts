import { afterEach, describe, expect, it, vi } from 'vitest';
import { supportsVibration, vibrate } from '../PlatformAdapter';

describe('PlatformAdapter 震动能力与降级判定', () => {
  const originalNavigator = globalThis.navigator;
  const originalWindow = globalThis.window;

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
    });
  });

  it('缺少 navigator.vibrate 时（如 iOS Safari）不支持震动且返回 false', () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { maxTouchPoints: 5 },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: { matchMedia: () => ({ matches: true }) },
      configurable: true,
    });

    expect(supportsVibration()).toBe(false);
    expect(vibrate(24)).toBe(false);
  });

  it('桌面端（细指针）即使存在 navigator.vibrate 也按无震动设备降级', () => {
    const mockVibrate = vi.fn(() => true);
    Object.defineProperty(globalThis, 'navigator', {
      value: { vibrate: mockVibrate, maxTouchPoints: 0 },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: { matchMedia: () => ({ matches: false }) },
      configurable: true,
    });

    expect(supportsVibration()).toBe(false);
    expect(vibrate([45, 35, 45])).toBe(false);
    expect(mockVibrate).not.toHaveBeenCalled();
  });

  it('支持震动的移动触控设备调用 navigator.vibrate 并透传返回值', () => {
    const mockVibrate = vi.fn(() => true);
    Object.defineProperty(globalThis, 'navigator', {
      value: { vibrate: mockVibrate, maxTouchPoints: 5 },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: { matchMedia: () => ({ matches: true }) },
      configurable: true,
    });

    expect(supportsVibration()).toBe(true);
    expect(vibrate(24)).toBe(true);
    expect(mockVibrate).toHaveBeenCalledWith(24);
  });

  it('浏览器策略拦截（返回 false 或抛错）时返回 false 以触发降级反馈', () => {
    const blockedVibrate = vi.fn(() => false);
    Object.defineProperty(globalThis, 'navigator', {
      value: { vibrate: blockedVibrate, maxTouchPoints: 5 },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: { matchMedia: () => ({ matches: true }) },
      configurable: true,
    });

    expect(vibrate([45, 35, 45])).toBe(false);

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        vibrate: () => {
          throw new Error('blocked');
        },
        maxTouchPoints: 5,
      },
      configurable: true,
    });

    expect(vibrate(24)).toBe(false);
  });
});
