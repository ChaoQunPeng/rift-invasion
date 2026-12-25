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
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // 忽略部分浏览器在未交互或省电策略下的震动限制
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
