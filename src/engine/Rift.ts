import * as THREE from 'three';
import { WARNING_DURATION } from './Waves';

/**
 * 异界漩涡裂缝（Neon Vortex Rift）：
 * - 双面 PlaneGeometry + 极坐标漩涡扭曲自定义片元着色器。
 * - 霓虹青/粉紫流光边缘 + 深邃暗色漩涡中心，在杂乱 AR 实景中鲜明抢眼。
 * - 保留完整五阶段时序与低画质降级路径。
 */
export class Rift {
  private age = 0;
  private readonly duration: number;
  private readonly material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      opening: { value: 0 },
      closing: { value: 0 },
      low: { value: false },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float time, opening, closing;
      uniform bool low;

      void main() {
        // 先以果冻弹性张开成圆形漩涡，刷怪完毕后再向中心平滑收缩消散
        float openRaw = clamp(opening, 0.0, 1.0);
        float openPop = smoothstep(0.0, 0.72, openRaw) + sin(openRaw * 3.14159) * 0.12 * openRaw;
        float closeAmt = smoothstep(0.0, 1.0, clamp(closing, 0.0, 1.0));
        float aperture = openPop * (1.0 - closeAmt * 0.96);

        if (aperture <= 0.01) discard;

        // 略微椭圆形漩涡轮廓，贴合竖屏视野与灵体出场方向
        vec2 q = vec2(vUv.x * 1.15, vUv.y * 0.98) / max(0.08, aperture * 0.78);
        float r = length(q);
        float a = atan(q.y, q.x);

        // 极坐标漩涡扭曲与柔和花瓣波动边缘
        float edgeRipple = 0.055 * sin(a * 5.0 - time * 4.2) + 0.028 * sin(a * 9.0 + time * 5.8);
        float d = r - 1.0 + edgeRipple;
        if (d > 0.34) discard;

        float swirl = a + 4.2 * (1.0 - smoothstep(0.0, 1.15, r)) - time * 3.4;

        // 霓虹青 / 粉紫 / 电紫流光渐变
        vec3 cyan = vec3(0.13, 0.83, 0.93);
        vec3 magenta = vec3(0.91, 0.47, 0.98);
        vec3 violet = vec3(0.66, 0.33, 0.97);
        vec3 abyss = vec3(0.03, 0.01, 0.11);

        float colorWave = 0.5 + 0.5 * sin(a * 2.0 - time * 3.0 + r * 3.0);
        vec3 neonRim = mix(cyan, magenta, colorWave);

        vec3 color;
        if (low) {
          float simpleBand = smoothstep(0.35, 0.95, r);
          color = mix(abyss, neonRim * 0.85, simpleBand);
        } else {
          float armA = 0.5 + 0.5 * sin(swirl * 3.0 + sin(r * 8.0 - time * 3.5));
          float armB = 0.5 + 0.5 * sin(swirl * 5.0 - r * 7.5 + time * 2.6);
          float arms = smoothstep(0.22, 0.92, armA * 0.65 + armB * 0.35);

          // 中心保持深邃暗紫黑色，外圈由螺旋能量丝带过渡到高饱和流光边缘
          float depthMask = smoothstep(0.16, 0.88, r);
          vec3 swirlCol = mix(violet, neonRim, arms);
          color = mix(abyss, swirlCol, depthMask * (0.35 + arms * 0.65));

          // 漩涡内部细微星光高亮
          float innerGlow = exp(-abs(r - 0.58) * 7.5) * arms * 0.38;
          color += mix(cyan, magenta, armB) * innerGlow;
        }

        // 外缘霓虹流光亮环与柔和光晕
        float rim = exp(-abs(d) * 14.0);
        float outerHalo = exp(-max(d, 0.0) * 7.5) * smoothstep(-0.18, 0.02, d);
        float alpha = (1.0 - smoothstep(-0.02, 0.22, d));

        color += mix(neonRim, vec3(1.0), 0.28) * (rim * 1.15 + outerHalo * 0.32);
        float finalAlpha = clamp(max(alpha, outerHalo * 0.55), 0.0, 1.0) * (1.0 - smoothstep(0.66, 1.0, closing));
        gl_FragColor = vec4(color, finalAlpha);
      }
    `,
  });
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);

  /** 将漩涡放在出生点后方，怪物前移和击退不改变门的方位。 */
  constructor(pos: THREE.Vector3, giant: boolean) {
    const size = giant ? 15.5 : 5.2;
    this.duration = giant ? WARNING_DURATION + 1 : 1.7;
    this.mesh.position.copy(pos).multiplyScalar(1.06);
    this.mesh.lookAt(0, 0, 0);
    this.mesh.scale.set(size, size * 1.06, 1);
    this.mesh.renderOrder = -1;
  }

  /** 最后约三成时间用于收缩和消散，巨型门要覆盖完整的领主预警。 */
  update(dt: number, low: boolean): boolean {
    this.age += dt;
    const u = this.material.uniforms;
    u.time.value = this.age;
    u.opening.value = this.age / (this.duration * 0.4);
    u.closing.value = 1 - (this.duration - this.age) / Math.min(1, this.duration * 0.3);
    u.low.value = low;
    return this.age >= this.duration;
  }

  /** 重开和自然消散共享资源释放路径。 */
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
