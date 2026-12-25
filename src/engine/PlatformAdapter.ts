/**
 * 平台适配层：集中隔离浏览器 / 设备特有 API（存储、震动、视口尺寸、生命周期事件）。
 * 未来移植微信 / 抖音小程序时，仅需替换本文件实现，核心引擎与状态层无需改动。
 */

export function getViewportAspect(): number {
  if (typeof window === 'undefined') return 9 / 16;
  return window.innerWidth / Math.max(1, window.innerHeight);
}

export function onViewportResize(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

export function onVisibilityChange(listener: (hidden: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const handler = () => listener(document.hidden);
  document.addEventListener('visibilitychange', handler);
  return () => document.removeEventListener('visibilitychange', handler);
}

export function supportsVibration(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  // 桌面端（如桌面 Chrome）虽暴露 navigator.vibrate 但无物理马达，仅对粗指针移动触控设备启用硬件震动。
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 0;
}

/** 尝试触发设备硬件震动；返回 false 时由调用方降级为画面微震动与强化视听反馈。 */
export function vibrate(pattern: number | number[]): boolean {
  if (!supportsVibration()) return false;
  try {
    return Boolean(navigator.vibrate(pattern));
  } catch {
    // 部分浏览器在未交互或省电策略下会拦截震动，统一返回 false 触发降级反馈
    return false;
  }
}

export function readStorage(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // 隐私模式或存储配额满时降级为仅内存态，避免影响对局
  }
}
