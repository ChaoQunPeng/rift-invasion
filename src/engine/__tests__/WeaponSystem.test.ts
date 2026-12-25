import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WeaponSystem } from '../WeaponSystem';

function projectLocalPoint(
  camera: THREE.PerspectiveCamera,
  group: THREE.Group,
  x: number,
  y: number,
  z: number
): { screenX: number; screenY: number } {
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld).project(camera);
  return {
    screenX: (v.x * 0.5 + 0.5) * 100,
    screenY: (-v.y * 0.5 + 0.5) * 100,
  };
}

describe('WeaponSystem 视口自适应挂点', () => {
  it('竖屏手机比例下枪口、枪身与光环完整落在右下视野内且位于底部操作栏上方', () => {
    for (const aspect of [0.46, 0.54, 0.68, 0.75]) {
      const camera = new THREE.PerspectiveCamera(65, aspect, 0.05, 120);
      const weapon = new WeaponSystem(camera);

      const muzzle = projectLocalPoint(camera, weapon.weaponGroup, 0, 0.01, -0.25);
      const ringLeft = projectLocalPoint(camera, weapon.weaponGroup, -0.057, 0.01, -0.22);
      const ringRight = projectLocalPoint(camera, weapon.weaponGroup, 0.057, 0.01, -0.22);
      const center = projectLocalPoint(camera, weapon.weaponGroup, 0, 0, 0);

      expect(ringLeft.screenX).toBeGreaterThan(52);
      expect(ringRight.screenX).toBeLessThan(85);
      expect(muzzle.screenX).toBeGreaterThan(58);
      expect(muzzle.screenX).toBeLessThan(75);
      expect(muzzle.screenY).toBeGreaterThan(60);
      expect(muzzle.screenY).toBeLessThan(74);
      expect(center.screenX).toBeGreaterThan(70);
      expect(center.screenX).toBeLessThan(86);
      expect(center.screenY).toBeLessThan(82);

      weapon.dispose();
    }
  });

  it('横屏桌面比例保持原有右下角布局且响应横竖屏切换', () => {
    const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.05, 120);
    const weapon = new WeaponSystem(camera);

    expect(weapon.weaponGroup.position.x).toBeCloseTo(0.24, 5);
    expect(weapon.weaponGroup.position.y).toBeCloseTo(-0.27, 5);
    expect(weapon.weaponGroup.position.z).toBeCloseTo(-0.52, 5);
    expect(weapon.weaponGroup.scale.x).toBeCloseTo(1, 5);

    // 切到竖屏并更新布局
    camera.aspect = 0.54;
    camera.updateProjectionMatrix();
    weapon.updateLayout();

    const center = projectLocalPoint(camera, weapon.weaponGroup, 0, 0, 0);
    expect(center.screenX).toBeLessThan(86);
    expect(center.screenY).toBeLessThan(80);
    expect(weapon.weaponGroup.scale.x).toBeLessThan(0.8);

    weapon.dispose();
  });
});
