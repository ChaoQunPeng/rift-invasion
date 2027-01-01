import * as THREE from 'three';
import type { WeaponSystem } from '../WeaponSystem';
import { PickupManager } from './PickupManager';
import { pickupItems } from './registry';

// 各道具提供自己的图标距离函数体，所有图标仍共用一个着色器。
const badgeIcons = pickupItems.map(({ icon }, index) =>
  index === pickupItems.length - 1 ? icon : `if (mark < ${index + 0.5}) {${icon}
    }`
).join('\n    ');
const badgeFragment = `
  varying vec2 p;
  uniform vec3 tint;
  uniform float mark, clockTime, alpha, focus;

  // 胶囊线段用于绘制箭头、弹药和盾牌。
  float lineDist(vec2 q, vec2 a, vec2 b) {
    vec2 v = b - a;
    return length(q - a - v * clamp(dot(q - a, v) / dot(v,v), 0., 1.));
  }
  float symbolDist(vec2 q) {
    q.x = abs(q.x);
    ${badgeIcons}
  }
  void main() {
    float r = length(p);
    float a = atan(p.y, p.x) + clockTime * .95;
    float pulse = .5 + .5 * sin(clockTime * 4.);
    float edge = .62 + .035 * focus;
    float ring = 1. - smoothstep(.018,.05,abs(r-edge));
    float arc = (1. - smoothstep(.022,.052,abs(r-.83))) * smoothstep(-.3,.1,cos(3.*a));
    float glow = exp(-7.*abs(r-edge));
    float symbol = 1. - smoothstep(.053,.083,symbolDist(p));
    vec3 glass = vec3(.025,.05,.12) + tint * (.2 + .4 * glow + .14 * p.y);
    float shine = 1. - smoothstep(.02,.32,length(p-vec2(-.24,.36)));
    vec3 c = mix(glass,tint,smoothstep(edge-.02,edge,r)) + shine*.25;
    c += ring * .62 + arc * (.28 + focus) + focus * .16;
    c = mix(c,vec3(1.),symbol);
    float opacity = max(1.-smoothstep(edge,edge+.04,r),max(arc,glow*(.55+.3*pulse)));
    gl_FragColor = vec4(c,alpha*opacity*(1.-smoothstep(.91,1.,r)));
  }
`;

/** 两端都在战斗画布绘制圆形徽章，碰撞、发光和移动共用同一变换。 */
export class PickupRenderer extends PickupManager {
  private readonly disk: THREE.RingGeometry;
  private readonly materials: THREE.ShaderMaterial[];
  private readonly local = new THREE.Vector3();
  private prompt = '';

  /** 五个圆盘复用几何体和着色器程序，各自维护颜色、闪烁和高亮。 */
  constructor(scene: THREE.Scene) {
    const disk = new THREE.RingGeometry(0, .5, 40);
    const materials = Array.from({ length: 5 }, () => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: {
        tint: { value: new THREE.Color() }, mark: { value: 0 },
        clockTime: { value: 0 }, alpha: { value: 1 }, focus: { value: 0 },
      },
      vertexShader: `
        varying vec2 p;
        void main() {
          p = position.xy * 2.;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }
      `,
      fragmentShader: badgeFragment,
    }));
    const labels = materials.map(material => {
      const badge = new THREE.Mesh(disk, material);
      badge.renderOrder = 1000;
      scene.add(badge);
      return badge;
    });
    super(labels);
    this.disk = disk;
    this.materials = materials;
  }

  /** 重开时清除上局的瞄准提示。 */
  override reset() {
    super.reset();
    this.prompt = '';
  }

  /** 准星重叠时优先高亮最近的圆盘，未瞄准时提示最靠近准星的可见光球。 */
  override update(dt: number, camera: THREE.PerspectiveCamera, shields: number, weapon: WeaponSystem, debugNoReload: boolean, pulseFull: boolean) {
    super.update(dt, camera, shields, weapon, debugNoReload, pulseFull);
    this.prompt = '';
    let focused = -1;
    let depth = Infinity;
    let nearest = Infinity;
    for (const label of this.targets) {
      const index = this.labels.indexOf(label);
      const ball = this.balls[index];
      const v = this.local.copy(label.position).applyMatrix4(camera.matrixWorldInverse);
      if (v.z >= 0) continue;
      const radius = label.scale.x * .5;
      if (v.x * v.x + v.y * v.y <= radius * radius && -v.z < depth) {
        focused = index;
        depth = -v.z;
      }
      const x = v.x * camera.projectionMatrix.elements[0] / -v.z;
      const y = v.y * camera.projectionMatrix.elements[5] / -v.z;
      const distance = x * x + y * y;
      if (Math.abs(x) < 1 && Math.abs(y) < 1 && distance < nearest) {
        nearest = distance;
        this.prompt = ball.hint;
      }
    }
    if (focused >= 0) this.prompt = this.balls[focused].caption;
    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i];
      if (!ball.label.visible) continue;
      const u = this.materials[i].uniforms;
      if (ball.life === this.lifetime) {
        u.tint.value.set(ball.slot.item.color);
        u.mark.value = ball.slot.mark;
        u.focus.value = 0;
      }
      u.clockTime.value += dt;
      u.alpha.value = ball.opacity;
      u.focus.value += (Number(i === focused) - u.focus.value) * Math.min(1, dt * 18);
    }
  }

  /** 命中反馈优先，结束后恢复当前瞄准提示。 */
  override get message() {
    return super.message || this.prompt;
  }

  /** 移除所有碰撞圆盘，共用几何体只释放一次。 */
  dispose() {
    for (const ball of this.balls) ball.label.removeFromParent();
    for (const material of this.materials) material.dispose();
    this.disk.dispose();
  }
}
