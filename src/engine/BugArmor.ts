import * as THREE from 'three';

let sharedShieldPlateGeo: THREE.BufferGeometry | null = null;

/**
 * 构建圆角六边形棱镜护盾板共享几何体，供护甲怪「棱镜盾灵」环绕护盾与碎裂弹飞复用。
 */
export function getShieldPlateGeometry(): THREE.BufferGeometry {
  if (sharedShieldPlateGeo) return sharedShieldPlateGeo;

  const shape = new THREE.Shape();
  const radius = 0.34;
  const corner = 0.075;
  const sides = 6;
  const pts: THREE.Vector2[] = [];

  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / 6;
    pts.push(new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius));
  }

  for (let i = 0; i < sides; i++) {
    const prev = pts[(i + sides - 1) % sides];
    const curr = pts[i];
    const next = pts[(i + 1) % sides];

    const dirToPrev = prev.clone().sub(curr).normalize();
    const dirToNext = next.clone().sub(curr).normalize();
    const p1 = curr.clone().addScaledVector(dirToPrev, corner);
    const p2 = curr.clone().addScaledVector(dirToNext, corner);

    if (i === 0) {
      shape.moveTo(p1.x, p1.y);
    } else {
      shape.lineTo(p1.x, p1.y);
    }
    shape.quadraticCurveTo(curr.x, curr.y, p2.x, p2.y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.center();
  sharedShieldPlateGeo = geo;
  return geo;
}

/** 引擎销毁时统一释放共享护盾板几何体，同一局中的敌人死亡不影响其他实例。 */
export function disposeBugArmor(): void {
  sharedShieldPlateGeo?.dispose();
  sharedShieldPlateGeo = null;
}
