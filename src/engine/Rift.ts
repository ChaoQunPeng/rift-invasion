import * as THREE from 'three';
import { WARNING_DURATION } from './Waves';

/** 世界坐标固定的裂隙。五个阶段由局内时钟控制，低画质只保留发光轮廓与底色。 */
export class Rift {
  private age = 0;
  private readonly duration: number;
  private readonly material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      opening: { value: 0 },
      closing: { value: 0 },
      low: { value: false },
      feed: { value: null },
      distort: { value: false },
      crop: { value: new THREE.Vector2() },
    },
    vertexShader: `
      varying vec2 p;
      varying vec4 clipPos;
      void main() {
        p = uv * 2.0 - 1.0;
        clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = clipPos;
      }
    `,
    fragmentShader: `
      varying vec2 p;
      varying vec4 clipPos;
      uniform float time, opening, closing;
      uniform bool low, distort;
      uniform sampler2D feed;
      uniform vec2 crop;

      void main() {
        // 先沿纵向撕开裂纹，再向两侧展开。怪物完全显现后才开始收缩。
        float aperture = smoothstep(.28, 1., opening) * (1. - smoothstep(0., .68, closing));
        float height = .06 + .65 * smoothstep(0., .32, opening);
        float jagged = .025 * sin(23. * p.y + time * 2.) + .012 * sin(51. * p.y);
        vec2 q = vec2(p.x + jagged, p.y) / vec2(.024 + .64 * aperture, height);
        float a = atan(q.y, q.x);
        float r = length(q);
        float d = r - 1. + .045 * sin(9. * a + time * 5.) + .035 * sin(15. * a - time * 4.);
        if (d > .28) discard;

        // 紫色星云与青白色边缘分别着色，折射只混入外侧光晕。
        float rim = exp(-abs(d) * 15.);
        float cloud = low ? .25 : .5 + .5 * sin(4. * a + 10. * r - time * 5. + sin(13. * p.y + time));
        vec3 color = mix(vec3(.035,.01,.14), vec3(.48,.09,.92), cloud * r);
        float alpha = 1. - smoothstep(-.02, .25, d);
        if (distort && d > -.15) {
          // 按屏幕坐标反推居中 cover 视频纹理坐标，避免像素比引起的偏移。
          vec2 st = clipPos.xy / clipPos.w * .5;
          vec3 bg = texture2D(feed, .5 + crop * (st + p * .02 * rim)).rgb;
          color = mix(color, bg, smoothstep(-.15, .16, d));
          alpha = 1. - smoothstep(.16, .28, d);
        }
        color += vec3(.35, 1., 1.) * rim;
        gl_FragColor = vec4(color, alpha * (1. - smoothstep(.68, 1., closing)));
      }
    `,
  });
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);

  /** 将门放在出生点后方，怪物前移和击退不改变门的方位。 */
  constructor(pos: THREE.Vector3, giant: boolean) {
    const size = giant ? 15 : 4.8;
    this.duration = giant ? WARNING_DURATION + 1 : 1.7;
    this.mesh.position.copy(pos).multiplyScalar(1.06);
    this.mesh.lookAt(0, 0, 0);
    this.mesh.scale.set(size, size * 1.2, 1);
    this.mesh.renderOrder = -1;
  }

  /** 最后约三成时间用于收缩和消散，巨型门要覆盖完整的领主预警。 */
  update(dt: number, low: boolean, texture: THREE.VideoTexture | null): boolean {
    this.age += dt;
    const u = this.material.uniforms;
    u.time.value = this.age;
    u.opening.value = this.age / (this.duration * .4);
    u.closing.value = 1 - (this.duration - this.age) / Math.min(1, this.duration * .3);
    u.low.value = low;
    u.distort.value = !!texture;
    u.feed.value = texture;
    if (texture) {
      const video = texture.image as HTMLVideoElement;
      const ratio = (video.clientWidth / video.clientHeight) / (video.videoWidth / video.videoHeight);
      u.crop.value.set(Math.min(1, ratio), Math.min(1, 1 / ratio));
    }
    return this.age >= this.duration;
  }

  /** 重开和自然消散共享资源释放路径，视频纹理由摄像头管理器释放。 */
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
