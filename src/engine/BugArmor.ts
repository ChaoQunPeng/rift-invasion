import type * as THREE from 'three';

let cached: THREE.BufferGeometry | null = null;
export let bugArmor: THREE.BufferGeometry | null = null;

/** 试点只替换异虫躯干，沿用原有振翅、核心、材质闪白及球形碰撞范围。 */
export async function prepareBug(enabled: boolean): Promise<string> {
  bugArmor = null;
  if (!enabled) return '程序化躯干';
  if (!cached) {
    const start = performance.now();
    try {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const asset = await new GLTFLoader().loadAsync(new URL('./bug.glb', import.meta.url).href);
      const shell = asset.scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      cached = shell.geometry;
      cached.computeVertexNormals();
      shell.material.dispose();
      bugArmor = cached;
      return `精细躯干 · 首次加载 ${Math.round(performance.now() - start)} ms`;
    } catch (error) {
      // 移动网络未能下载试点模型时保留原有程序化躯干，避免阻塞开局。
      console.warn('异虫模型加载失败', error);
      return '下载失败，沿用程序化躯干';
    }
  }
  bugArmor = cached;
  return '精细躯干 · 已缓存';
}

/** 引擎销毁时统一释放共享几何体，同一局中的异虫死亡不影响其他实例。 */
export function disposeBugArmor(): void {
  cached?.dispose();
  cached = null;
  bugArmor = null;
}
